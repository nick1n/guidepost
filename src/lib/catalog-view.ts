import { editionGameplay, editionMaterials } from "./kdm-data.ts";
import { catalogCategories, type Catalog, type Edition, type Item } from "#lib/types/index.ts";
import { reviewEditionDisplayLabel, reviewEditions, type CatalogEntry } from "#lib/kdm/catalog/editions.ts";
import { indexRelationships } from "#lib/kdm/catalog/relationships.ts";
import { indexPricing } from "#lib/kdm/catalog/pricing.ts";

export { reviewEditionDisplayLabel, reviewEditions, type CatalogEntry, type EditionSelection } from "#lib/kdm/catalog/editions.ts";
export {
  recordsIncludedOwnership,
  reviewEquivalentEditions,
  reviewHasModels,
  type CoverageStatus,
} from "#lib/kdm/catalog/relationships.ts";
export { reviewPrice } from "#lib/kdm/catalog/pricing.ts";
export type CatalogIndex = ReturnType<typeof reviewIndex>;

export function reviewTagLabel(tag: string) {
  return tag.replace(/^monster-/, "").replaceAll("-", " ");
}

export function reviewRequirements(item: Item, byId: ReadonlyMap<string, CatalogEntry>) {
  return (item.requires ?? []).flatMap((id) => {
    const required = byId.get(id);
    return required ? [required] : [];
  });
}

export function reviewIncludedEditionLabel(parent: Pick<CatalogEntry, "category">, child: Pick<Item, "editions">, edition: Edition) {
  const label = reviewEditionDisplayLabel(child, edition);
  return parent.category === "bundles" ? label : editionMaterials(edition).join(", ") || label;
}

export function reviewEntries(catalog: Catalog): CatalogEntry[] {
  return catalogCategories.flatMap((category) => Object.entries(catalog[category]).map(([id, item]) => ({ ...item, id, category })));
}

export function reviewTagCounts(items: readonly Pick<Item, "tags">[]) {
  const counts = new Map<string, number>();
  for (const item of items) for (const tag of new Set(item.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return counts;
}

function reviewTags(items: readonly Pick<Item, "tags">[]) {
  return [...reviewTagCounts(items)]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "en"));
}

export function reviewShopUrl(item: Item, edition: Edition) {
  if (edition.includedOnly) return;
  const handle = edition.handle ?? item.handle;
  return handle ? "https://shop.kingdomdeath.com/products/" + handle : (edition.url ?? item.url);
}

export function reviewShopLink(item: Item, edition: Edition) {
  const url = reviewShopUrl(item, edition);
  if (!url) return;

  const state: NonNullable<Edition["shop"]> | "unknown" =
    edition.shop ?? (["item", "bundle"].includes(edition.id) ? item.shop : undefined) ?? "unknown";
  return { url, state };
}

const releaseWindowPattern = /^(\d{4})(?:[ -]Q([1-4]))?$/;

function releaseKey(edition: Edition) {
  if (edition.releaseDate) return edition.releaseDate;
  const match = edition.releaseWindow?.match(releaseWindowPattern);
  if (!match) return;
  const [, year, quarter] = match;
  if (!quarter) return year;
  const month = Number(quarter) * 3 - 2;
  return `${year}-${String(month).padStart(2, "0")}`;
}

const names = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export function compareCatalogNames(a: CatalogEntry, b: CatalogEntry) {
  return names.compare(a.name, b.name);
}

export function reviewByRelease(
  items: readonly CatalogEntry[],
  order: "newest" | "upcoming" | "oldest",
  today = new Date().toISOString().slice(0, 10),
) {
  return items
    .map((item) => {
      let released: string | undefined;
      let upcoming: string | undefined;
      let preorder = false;
      for (const edition of reviewEditions(item)) {
        if (edition.includedOnly) continue;
        const date = releaseKey(edition);
        if (order === "oldest") {
          if (date && (!released || date < released)) released = date;
        } else if (reviewEditionIsPreorder(edition, today)) {
          preorder = true;
          if (date && (!upcoming || date < upcoming)) upcoming = date;
        } else if (date && reviewEditionReleased(edition, today) && (!released || date > released)) {
          released = date;
        }
      }
      if (preorder && (order === "upcoming" || !released)) {
        return { item, priority: order === "upcoming" ? 0 : 1, date: upcoming, ascending: true };
      }
      if (!released) return { item, priority: 2 };
      return { item, priority: order === "upcoming" ? 1 : 0, date: released, ascending: order === "oldest" };
    })
    .sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      if (!a.date || !b.date) return Number(!!b.date) - Number(!!a.date);
      if (a.date === b.date) return compareCatalogNames(a.item, b.item);
      return a.ascending ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
    })
    .map(({ item }) => item);
}

function reviewReleaseWindowStatus(releaseWindow: string | undefined, today: string) {
  const window = releaseWindow?.match(releaseWindowPattern);
  if (!window) return "indeterminate";

  const windowYear = window[1]!;
  const currentYear = today.slice(0, 4);
  if (windowYear < currentYear) return "released";
  if (windowYear > currentYear) return "upcoming";

  const quarter = window[2];
  if (!quarter) return "indeterminate";

  const releaseQuarter = Number(quarter);
  const currentQuarter = Math.ceil(Number(today.slice(5, 7)) / 3);
  if (releaseQuarter < currentQuarter) return "released";
  if (releaseQuarter > currentQuarter) return "upcoming";
  return "indeterminate";
}

export function reviewEditionReleased(edition: Edition, today = new Date().toISOString().slice(0, 10)) {
  if (edition.label === "Preorder") return false;
  if (edition.releaseDate) return edition.releaseDate <= today;
  return reviewReleaseWindowStatus(edition.releaseWindow, today) === "released";
}

export function reviewEditionIsPreorder(edition: Edition, today = new Date().toISOString().slice(0, 10)) {
  if (edition.label === "Preorder") return true;
  if (edition.releaseDate) return edition.releaseDate > today;
  return reviewReleaseWindowStatus(edition.releaseWindow, today) === "upcoming";
}

export function reviewGameplayFirst(items: readonly CatalogEntry[]) {
  const first: CatalogEntry[] = [];
  const remaining: CatalogEntry[] = [];
  for (const item of items) {
    // Keep the Pinups of Death volumes together in their existing catalog order.
    if (
      item.id.startsWith("set-pinups-of-death-series-") ||
      reviewEditions(item).some((edition) => !edition.includedOnly && editionGameplay(item, edition))
    ) {
      first.push(item);
    } else {
      remaining.push(item);
    }
  }
  return [...first, ...remaining];
}

export function reviewBadges(item: Item) {
  const editions = reviewEditions(item);
  return {
    gameplay: editions.some((edition) => editionGameplay(item, edition) && !edition.beta),
    beta: editions.some((edition) => edition.beta),
  };
}

// Rebuild this index when the catalog changes; cached results belong to that snapshot.
export function reviewIndex(catalog: Catalog) {
  const entries = reviewEntries(catalog);
  // Resolve synthetic editions once on the indexed copies, leaving source items unchanged.
  for (const item of entries) item.editions = reviewEditions(item);
  const byCategory = new Map<string, typeof entries>();
  for (const item of entries) {
    const grouped = byCategory.get(item.category) ?? [];
    grouped.push(item);
    byCategory.set(item.category, grouped);
  }
  const tags = new Map([...byCategory].map(([category, items]) => [category, reviewTags(items)]));
  const tagViews = new Map(
    [...tags].map(([category, values]) => [
      category,
      {
        cloud: values.filter(({ tag, count }) => count >= 8 && !/^\d+$/.test(tag)),
        all: values.filter(({ count }) => count > 1).toSorted((a, b) => reviewTagLabel(a.tag).localeCompare(reviewTagLabel(b.tag), "en")),
        counts: new Map(values.map(({ tag, count }) => [tag, count])),
      },
    ]),
  );
  const byId = new Map(entries.map((item) => [item.id, item]));
  const search = new Map(
    entries.map((item) => [
      item.id,
      [item.name, item.id, ...(item.aliases ?? []), ...item.tags, ...item.tags.map(reviewTagLabel)].join(" ").toLowerCase(),
    ]),
  );

  const relationships = indexRelationships(entries, byId);
  const { inclusions, includedEditions, includedOnlyDetails, ownershipKeys, coverage } = relationships;
  const { bundlePricing, collectionTotals } = indexPricing(byId, relationships);
  return {
    entries,
    byId,
    byCategory,
    tags,
    tagViews,
    search,
    inclusions,
    includedEditions,
    includedOnlyDetails,
    bundlePricing,
    ownershipKeys,
    collectionTotals,
    coverage,
  };
}
