import { readOptional } from "#scripts/read-optional.mts";
import { catalogTemp, catalogLocal, catalogData } from "../paths.mts";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { releaseGaps } from "../update.mts";
import { validateCatalog } from "../validate.mts";
import { categories } from "../types.mts";
import { parseShopListingSources, type Review } from "./schema.mts";
export type { Review } from "./schema.mts";
import { checkTags, organizeTags, sortCatalogTags } from "../tags.mts";
import { organizeCatalog } from "../order.mts";
import { captureInputs, digest } from "../inputs.mts";
import { buildShopListings, captureShopListingOutput, planShopListingPublication } from "../shop-listings.mts";
import { publishReview, reviewFingerprint } from "./publication.mts";

export function reviewPath(root: string) {
  return join(catalogTemp(root), "reports/kdm-update-review.json");
}

export function reviewShopListingsPath(root: string, revision: string) {
  return join(catalogTemp(root), "reports/shop-listings", `${revision}.json`);
}

export async function applyReview(review: Review, root: string, newsPath: string, options: { signal?: AbortSignal } = {}) {
  options.signal?.throwIfAborted();
  if (review.unresolved.length) throw new Error("Resolve the unmatched or ambiguous products in the review before applying it");
  const reviewHash = reviewFingerprint(review);
  return publishReview(
    root,
    review.newsHash ? newsPath : undefined,
    reviewHash,
    () => preparePublication(review, root, newsPath, reviewHash),
    options.signal,
  );
}

async function preparePublication(review: Review, root: string, newsPath: string, reviewHash: string) {
  const { catalog, mappings, master, sources, baselines } = await captureInputs(root);
  const { path, text: original } = sources.catalog;
  if (sources.catalog.hash !== review.baselineHash) throw new Error("Catalog changed after this review was created; regenerate the review");
  if (sources.schema.hash !== review.schemaHash) throw new Error("Schema changed after this review was created");
  const newsText = review.newsHash ? await readFile(newsPath, "utf8") : undefined;
  if (newsText !== undefined && digest(newsText) !== review.newsHash) throw new Error("News export changed after this review was created");
  if (digest(master.text) !== review.tagsHash) throw new Error("Master tags changed after this review was created; regenerate the review");
  if (digest(master.schemaText) !== review.tagSchemaHash) throw new Error("Tag schema changed after this review was created");
  for (const change of review.changes) catalog[change.category][change.itemId] = change.after;
  if (sources.mappings.hash !== review.mappingsHash)
    throw new Error("Mappings changed after this review was created; regenerate the review");
  checkTags(catalog, master.tags, mappings);
  const monthly = review.monthly;
  const availability = monthly?.availability;
  if (monthly) catalog.shopUpdated = monthly.checkedAt.slice(0, 10);
  const listingOutput = await captureShopListingOutput(root, monthly?.shopDescriptions?.baselineHash);
  let observed: ReturnType<typeof buildShopListings> | undefined;
  if (monthly?.shopListingsRevision) {
    const listingPath = reviewShopListingsPath(root, monthly.shopListingsRevision);
    const listingText = await readOptional(listingPath);
    if (listingText === undefined) throw new Error("Prepared shop listings are missing; rerun catalog:update.");
    observed = buildShopListings(parseShopListingSources(listingText), monthly.checkedAt);
    if (observed.revision !== monthly.shopListingsRevision) {
      throw new Error("Prepared shop listings changed after this review was created; rerun catalog:update.");
    }
    baselines.push({ path: listingPath, text: listingText, message: "Prepared shop listings changed; rerun catalog:update." });
  }
  const descriptions = await planShopListingPublication(root, catalog, mappings, listingOutput.published, observed);
  if (monthly?.shopDescriptions?.publicationRevision && monthly.shopDescriptions.publicationRevision !== descriptions.revision) {
    throw new Error("Recovered shop descriptions changed after this review was created; regenerate the review.");
  }
  const { files: listingFiles } = descriptions;
  baselines.push(listingOutput.baseline, ...descriptions.baselines);
  sortCatalogTags(catalog);
  organizeCatalog(catalog);
  const validation = await validateCatalog(catalog, sources.schema.path);
  const orderedTags = { $schema: "./tags.schema.json", ...organizeTags(catalog, master.tags) };
  if (review.newsHash)
    baselines.push({ path: newsPath, text: newsText, message: "News export changed during review application; regenerate the review." });
  const tagFiles =
    master.reviewed && JSON.stringify(JSON.parse(master.text)) !== JSON.stringify(orderedTags)
      ? [{ path: sources.tags.path, json: orderedTags }]
      : [];
  // A review can change only object-key order, which is absent from the item fact diff.
  if (
    !listingFiles.length &&
    !review.monthly &&
    !review.changes.length &&
    JSON.stringify(catalog) === JSON.stringify(JSON.parse(original))
  ) {
    return { files: tagFiles, baselines, validation };
  }
  const reportPath = join(catalogTemp(root), "reports/kdm-merge-report.json");
  const reportText = await readOptional(reportPath);
  const report = reportText === undefined ? { validation: {} } : JSON.parse(reportText);
  const importsPath = join(catalogData(root), "news-imports.json");
  const importsText = review.monthly ? await readOptional(importsPath) : undefined;
  if (review.monthly && (importsText === undefined ? null : digest(importsText)) !== review.monthly.importsHash)
    throw new Error("Import history changed after this review was created; regenerate the review");
  if (review.monthly)
    baselines.push({
      path: importsPath,
      text: importsText,
      message: "Import history changed during review application; regenerate the review.",
    });
  baselines.push({
    path: reportPath,
    text: reportText,
    message: "Merge report changed during review application; rerun to preserve its updates.",
  });
  const appliedAt = new Date().toISOString();
  const archive = `archives/catalog-update-${reviewHash.slice(0, 16)}.json.gz`;
  const archivePath = join(catalogLocal(root), archive);
  const archiveBytes = gzipSync(JSON.stringify({ ...review, appliedAt, validation }), { level: 9 });
  report.catalogUpdates ??= [];
  report.catalogUpdates.push({
    date: review.date,
    appliedAt,
    archive,
    changedItems: review.changes.map(({ category, itemId }) => ({ category, itemId })),
    validation,
    ...(review.monthly ? { posts: Object.keys(review.monthly.posts), availability } : {}),
  });
  report.counts = Object.fromEntries(categories.map((category) => [category, Object.keys(catalog[category]).length]));
  report.updatedAt = appliedAt;
  report.remainingGaps = releaseGaps(catalog);
  Object.assign(report.validation, validation, {
    uniqueItemIds: validation.items,
    unifiedEditionEntries: validation.editions,
    currentCatalogSchema: "passed",
    currentCatalogReferences: "passed",
  });
  return {
    files: [
      { path: archivePath, bytes: archiveBytes },
      ...tagFiles,
      ...listingFiles,
      { path, json: catalog },
      { path: reportPath, json: report },
      ...(review.monthly ? [{ path: importsPath, json: { ...JSON.parse(importsText ?? "{}"), ...review.monthly.posts } }] : []),
    ],
    baselines,
    validation,
  };
}
