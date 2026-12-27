import { unique } from "#lib/helpers.ts";
import { isDeepStrictEqual } from "node:util";
import { categories, type Catalog, type Category, type Evidence, type Item, type Mapping, type Product, type Variant } from "./types.mts";
import { mappingIssue, resolveReleases } from "./releases.mts";
import { catalogListing, productUrl } from "./shop.mts";
import { clearChangedListings, listingSnapshot, normalizeCatalog } from "./normalize.mts";
import { organizeCatalog, compareEditions } from "./order.mts";
import { editionId } from "./identity.mts";
import { applyTags, type Tags } from "./tags.mts";

export function normalized(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .replace(/^(?:kds|kingdomdeathsimulator)/, "");
}

export function productExclusion(handle: string, title = "", mapping?: Mapping) {
  if (mapping?.retired) return "Retired listing: " + mapping.retired;
  if (handle === "another-preorder-item-test") return "Internal shop test listing; not an ownable product";
  if (handle === "mystery-t-shirt") return "Random shirt assortment; not a distinct catalog product";
  if (/^kickstarter-/i.test(handle) || /^kickstarter\b/i.test(title)) return "Kickstarter listings are excluded from the catalog";
  if (/(?:^|-)card-sleeves?(?:-|$)|(?:^|-)sleeve-set(?:-|$)/i.test(handle) || /\bcard sleeves?\b/i.test(title))
    return "Card sleeves are excluded from the catalog";
  if (/(?:^|-)art-?prints?(?:-|$)/i.test(handle) || /\bart\s+prints?\b/i.test(title))
    return "Art prints are excluded from the catalog for now";
}

export function releaseGaps(catalog: Catalog) {
  const missingEditions = Object.entries(catalog.content)
    .filter(([, item]) => !item.editions?.length)
    .map(([itemId, item]) => ({ itemId, name: item.name }));
  const missingDates = Object.entries(catalog.content).flatMap(([itemId, item]) =>
    (item.editions ?? [])
      .filter((edition) => !edition.releaseDate && !edition.releaseWindow)
      .map((edition) => ({ itemId, edition: edition.label })),
  );
  return { missingEditions, missingDates };
}

export function catalogChanges(before: Catalog, after: Catalog) {
  return categories.flatMap((category) =>
    Object.entries(after[category]).flatMap(([itemId, item]) =>
      isDeepStrictEqual(before[category][itemId], item)
        ? []
        : [{ category, itemId, before: before[category][itemId] ?? null, after: item }],
    ),
  );
}

function match(catalog: Catalog, product: Product, mappings: Record<string, Mapping>) {
  if (mappings[product.handle]) return { mapping: mappings[product.handle], confidence: "curated" };
  const listing = productUrl("/products/" + product.handle);
  const matches = categories.flatMap((category) =>
    Object.entries(catalog[category]).flatMap(([itemId, item]) => {
      const urls = [catalogListing(item), ...(item.urls ?? []), ...(item.editions ?? []).map((e) => catalogListing(item, e))].filter(
        (url): url is string => !!url,
      );
      const urlMatches = urls.some((url) => {
        try {
          return productUrl(url) === listing;
        } catch {
          return false;
        }
      });
      const names = [item.name, ...(item.aliases ?? [])].map(normalized);
      return urlMatches || names.includes(normalized(product.title)) ? [{ category, itemId, item, urlMatches }] : [];
    }),
  );
  if (matches.length !== 1) return { confidence: matches.length ? "ambiguous" : "unmatched", candidates: matches.map((x) => x.itemId) };
  const { category, itemId, item, urlMatches } = matches[0]!;
  const edition = item.editions?.filter((e) => {
    if (e.includedOnly) return false;
    try {
      const url = catalogListing(item, e);
      return !!url && productUrl(url) === listing;
    } catch {
      return false;
    }
  });
  const format = edition?.[0]?.label.match(/^(Painters|Bust)(?::|$)/)?.[1];
  const formatMatches = format && edition?.every((release) => release.label === format || release.label.startsWith(format + ": "));
  const gameplay = formatMatches ? unique(edition!.map((release) => release.gameplay ?? item.gameplay === true)) : [];
  return {
    mapping: {
      category,
      itemId,
      ...(gameplay.length === 1 ? { gameplay: gameplay[0] } : {}),
    },
    confidence: urlMatches ? "url" : "name",
  };
}

function gameplayIssue(item: Item, resolved: ReturnType<typeof resolveReleases>, mapping: Mapping) {
  if (mapping.category !== "content" && mapping.category !== "included-only") return;
  // Contents are review evidence, never automatic classification. Art cards and
  // prototype sculpts do not establish gameplay; explicit model-only decisions win.
  const gameplayRows = resolved.contents.filter(
    (row) =>
      !/\bcards? with new artwork\b/i.test(row) &&
      /\bgear\b|\b(?:hunt|settlement) event\b|\b(?:seed )?pattern cards?\b|\b(?:fighting art|innovation|disorder|knowledge|resource|pillar|monster trait) cards?\b|\brulebook\b/i.test(
        row,
      ),
  );
  if (!gameplayRows.length) return;
  const beta = gameplayRows.some((row) => /\bbeta\b/i.test(row));
  for (const { edition, label } of resolved.releases) {
    if (label === "Sim" || edition?.simulator || mapping.gameplay === false || edition?.gameplay === false) continue;
    const id = edition?.id ?? label;
    if (beta && !edition?.beta) return `Review Beta gameplay classification for ${id}; listed contents include Beta gameplay`;
    if (!(mapping.gameplay ?? edition?.gameplay ?? item.gameplay))
      return `Review gameplay classification for ${id}; listed contents include gameplay`;
  }
}

export function planUpdate(
  before: Catalog,
  evidence: Evidence[],
  mappings: Record<string, Mapping>,
  news: { date: string; shopUrl: string; postUrl: string; itemName: string }[],
  tags: Tags,
) {
  const catalog = structuredClone(before);
  const unresolved: { handle: string; reason: string; candidates?: string[] }[] = [];
  const sources: {
    handle: string;
    itemId: string;
    category: Category;
    checkedAt: string;
    url: string;
    contents: string[];
    variants: Variant[];
    confidence: string;
  }[] = [];
  const excluded: { handle: string; reason: string }[] = [];
  const announcementsByHandle = new Map<string, Set<string>>();
  for (const row of news) {
    let handle: string;
    try {
      handle = productUrl(row.shopUrl).split("/").at(-1)!;
    } catch {
      continue;
    }
    const dates = announcementsByHandle.get(handle) ?? new Set<string>();
    dates.add(row.date);
    announcementsByHandle.set(handle, dates);
  }
  for (const source of evidence) {
    const product = source.data;
    const exclusion =
      productExclusion(product.handle, product.title, mappings[product.handle]) ??
      (mappings[product.handle]?.create?.accessoryType === "art-print" ? "Art prints are excluded from the catalog for now" : undefined);
    if (exclusion) {
      excluded.push({ handle: product.handle, reason: exclusion });
      continue;
    }
    const result = match(catalog, product, mappings);
    if (!result.mapping) {
      unresolved.push({ handle: product.handle, reason: result.confidence, candidates: result.candidates });
      continue;
    }
    const mapping: Mapping = result.mapping;
    const temporary = /pre-?order/i.test(product.handle);
    let item = catalog[mapping.category][mapping.itemId];
    if (!item && mapping.create) item = catalog[mapping.category][mapping.itemId] = { ...structuredClone(mapping.create), tags: [] };
    if (!item) {
      unresolved.push({ handle: product.handle, reason: "Mapping refers to a missing item" });
      continue;
    }
    const issue = mappingIssue(item, product, mapping);
    if (issue) {
      unresolved.push({ handle: product.handle, reason: issue });
      continue;
    }
    const digital = product.variants.every((v) => !v.requires_shipping);
    if (digital && !item.editions && item.url) {
      if (item.urls?.length || item.priceMinimum) {
        unresolved.push({ handle: product.handle, reason: "Existing physical alternatives require a curated edition mapping" });
        continue;
      }
      item.editions = [
        { id: editionId("Box"), label: "Box", url: item.url, ...(item.price !== undefined ? { prices: [item.price] } : {}) },
      ];
    }
    const resolved = resolveReleases(item, product, { policy: "update", mapping });
    const classification = resolved.issue ?? gameplayIssue(item, resolved, mapping);
    if (classification) {
      unresolved.push({ handle: product.handle, reason: classification, candidates: [mapping.itemId] });
      continue;
    }
    const selectedVariants = resolved.variants;
    if (!selectedVariants.length) {
      unresolved.push({ handle: product.handle, reason: "Mapped variants are absent from the current listing" });
      continue;
    }
    const singleAccessory =
      mapping.category === "accessories" &&
      item.accessoryType === "other" &&
      !item.editions?.length &&
      !mapping.editionLabel &&
      !digital &&
      resolved.releases.length === 1 &&
      resolved.releases[0]?.label === "General" &&
      selectedVariants.every((variant) => /\bwarehouse\b/i.test(variant.title));
    const implicitEdition = !item.editions?.length;
    const singlePrice =
      implicitEdition &&
      (mapping.category === "bundles" ||
        (mapping.category === "accessories" && ["shirt", "dice", "art-print"].includes(item.accessoryType ?? "")));
    if (
      (singlePrice || singleAccessory) &&
      selectedVariants.some(({ price, compare_at_price }) => compare_at_price !== null && compare_at_price > price)
    ) {
      unresolved.push({
        handle: product.handle,
        reason: "Selling and compare-at prices require a mapped edition with a prices array",
        candidates: [mapping.itemId],
      });
      continue;
    }
    // Work with listing URLs internally; normalization writes compact handles.
    if (item.handle) {
      item.url = catalogListing(item);
      delete item.handle;
    }
    for (const edition of item.editions ?? []) {
      if (edition.handle) {
        edition.url = catalogListing(item, edition);
        delete edition.handle;
      }
    }
    if (singlePrice) {
      const prices = unique(selectedVariants.map((v) => v.price));
      item.price = Math.min(...prices);
      if (prices.length > 1) item.priceMinimum = true;
      else delete item.priceMinimum;
      if (!temporary) item.url ??= "/products/" + product.handle;
    } else if (singleAccessory) {
      item.price ??= Math.min(...selectedVariants.map((variant) => variant.price));
      if (!temporary && (!item.url || mapping.replaceUrl)) item.url = "/products/" + product.handle;
    } else {
      item.editions ??= [];
      if (item.url) for (const edition of item.editions) edition.url ??= item.url;
      delete item.url;
      for (const { label, edition: existing, prices, materials } of resolved.releases) {
        let edition = existing;
        if (!edition) {
          edition = { id: editionId(label, item.editions), label };
          item.editions.push(edition);
        }
        edition.prices = prices;
        delete edition.priceEstimated;
        if (!temporary && (!edition.url || mapping.replaceUrl)) edition.url = "/products/" + product.handle;
        if (label !== "Sim" && materials) edition.materials = materials;
        if (mapping.releaseDate && (!mapping.editionId || mapping.editionId === edition.id)) {
          edition.releaseDate = mapping.releaseDate;
          delete edition.releaseWindow;
        }
        if (mapping.gameplay !== undefined) {
          if (label === "Sim" || /^(Painters|Bust)(?::|$)/.test(label)) {
            if ((item.gameplay === true) !== mapping.gameplay) edition.gameplay = mapping.gameplay;
            else delete edition.gameplay;
          } else if (mapping.gameplay) item.gameplay = true;
          else delete item.gameplay;
        }
      }
      delete item.price;
      delete item.priceMinimum;
      delete item.url;
      if (implicitEdition) delete item.urls;
      delete item.shopReachable;
      for (const edition of item.editions)
        if (Object.hasOwn(edition, "gameplay") && edition.gameplay === item.gameplay) delete edition.gameplay;
      item.editions.sort(compareEditions);
    }
    const announcements = announcementsByHandle.get(product.handle);
    if (announcements?.size) item.announcements = unique([...(item.announcements ?? []), ...announcements]).sort();
    sources.push({
      handle: product.handle,
      itemId: mapping.itemId,
      category: mapping.category,
      checkedAt: source.checkedAt,
      url: source.url,
      contents: resolved.contents,
      variants: product.variants,
      confidence: result.confidence,
    });
  }
  for (const category of categories)
    for (const [id, item] of Object.entries(catalog[category])) {
      const previous = before[category][id];
      if (previous) clearChangedListings(item, listingSnapshot(previous));
    }
  normalizeCatalog(catalog);
  for (const category of categories)
    for (const [id, item] of Object.entries(catalog[category])) {
      const handle = before[category][id]?.handle;
      if (!handle || item.handle || !item.editions?.some((edition) => edition.handle === handle)) continue;
      item.handle = handle;
      for (const edition of item.editions) if (edition.handle === handle) delete edition.handle;
    }
  for (const category of categories) for (const item of Object.values(catalog[category])) item.editions?.sort(compareEditions);
  applyTags(catalog, tags, mappings);
  organizeCatalog(catalog);
  const changes = catalogChanges(before, catalog);
  return { catalog, changes, sources, unresolved, excluded, warnings: [] as string[], releaseGaps: releaseGaps(catalog) };
}
