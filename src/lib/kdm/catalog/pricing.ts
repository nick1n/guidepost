import { editionMaterials } from "#lib/kdm-data.ts";
import { collectionKey, type CollectionSnapshot } from "#lib/types/collection.ts";
import type { Currency, Edition, Item } from "#lib/types/index.ts";
import { acquisitionKey } from "#lib/kdm/collection/state/collection-identity.ts";
import { reviewEditions, type CatalogEntry, type EditionSelection } from "./editions.ts";
import { recordsIncludedOwnership, type indexRelationships } from "./relationships.ts";

export function reviewPrice(item: Item, edition: Edition) {
  if (edition.includedOnly) return;
  if (edition.prices?.length) return Math.max(...edition.prices);
  // Item-level prices belong to synthetic editions, not to unpriced selectable releases.
  return ["item", "bundle"].includes(edition.id) ? item.price : undefined;
}

export function indexPricing(
  byId: ReadonlyMap<string, CatalogEntry>,
  { inclusions, includedEditions, coverage }: Pick<ReturnType<typeof indexRelationships>, "inclusions" | "includedEditions" | "coverage">,
) {
  type Pricing = {
    total: number;
    missing: number;
    unavailable: number;
    savings: number | undefined;
    percent: number | undefined;
  };
  const pricingCache = new Map<string, Pricing>();
  function bundlePricing(id: string, editionId: string, snapshot?: CollectionSnapshot) {
    const item = byId.get(id);
    if (item?.category !== "bundles" || !inclusions(id, editionId).length) return;
    const cacheKey = collectionKey(id, editionId);
    const cached = !snapshot && pricingCache.get(cacheKey);
    if (cached) return cached;
    const release = reviewEditions(item).find((release) => release.id === editionId);
    if (!release) return;
    const price = reviewPrice(item, release);
    let total = 0;
    let missing = 0;
    let unavailable = 0;
    const contentCoverage = snapshot && coverage(snapshot);
    const children = includedEditions(id, editionId, false);
    for (const reference of inclusions(id, editionId))
      if (
        !children.some(
          (child) =>
            child.item.id === reference.item &&
            (!reference.editionId || child.edition.id === reference.editionId) &&
            (!reference.materials?.length || reference.materials.every((material) => editionMaterials(child.edition).includes(material))),
        )
      )
        missing += 1;
    const needed = children.filter((child) => !contentCoverage?.edition(child.item.id, child.edition.id).covered);
    const priced = new Set<string>();
    for (const child of needed) {
      const canonical = collectionKey(child.item.id, child.edition.equivalentTo ?? child.edition.id);
      if (priced.has(canonical)) continue;
      priced.add(canonical);
      // A listed box already pays for its descendants. Shared contents are never charged twice.
      if (
        needed.some(
          (parent) =>
            parent !== child &&
            !parent.edition.includedOnly &&
            includedEditions(parent.item.id, parent.edition.id).some(
              (part) => collectionKey(part.item.id, part.edition.equivalentTo ?? part.edition.id) === canonical,
            ),
        )
      )
        continue;
      const product = child.edition.priceFrom
        ? reviewEditions(child.item).find((release) => release.id === child.edition.priceFrom)
        : child.edition;
      if (!product || product.includedOnly) {
        unavailable += 1;
        continue;
      }
      const amount = reviewPrice(child.item, product);
      if (amount === undefined || (child.item.currency ?? "USD") !== (item.currency ?? "USD")) missing += 1;
      else total += amount;
    }
    const savings = !missing && !unavailable && price !== undefined ? total - price : undefined;
    const pricing = {
      total,
      missing,
      unavailable,
      savings,
      percent: savings !== undefined && total > 0 ? Math.round((savings / total) * 100) : undefined,
    };
    if (!snapshot) pricingCache.set(cacheKey, pricing);
    return pricing;
  }

  function collectionTotals(owned: readonly EditionSelection[]) {
    const pricedContents = new Set<string>();
    for (const { item, edition } of owned) {
      if (!recordsIncludedOwnership(item) || reviewPrice(item, edition) === undefined) continue;
      const parentKey = acquisitionKey(collectionKey(item.id, edition.id));
      for (const child of includedEditions(item.id, edition.id)) {
        const key = acquisitionKey(collectionKey(child.item.id, child.edition.id));
        if (key !== parentKey) pricedContents.add(key);
      }
    }

    type Amounts = Partial<Record<Currency, number>>;
    const totals: Amounts = {};
    const byCategory = new Map<CatalogEntry["category"], Amounts>();
    for (const { item, edition } of owned) {
      if (edition.includedOnly || pricedContents.has(collectionKey(item.id, edition.id))) continue;
      const currency = item.currency ?? "USD";
      const price = reviewPrice(item, edition) ?? 0;
      totals[currency] = (totals[currency] ?? 0) + price;
      if (!price) continue;
      const subtotal = byCategory.get(item.category) ?? {};
      subtotal[currency] = (subtotal[currency] ?? 0) + price;
      byCategory.set(item.category, subtotal);
    }
    return { totals, byCategory };
  }

  return { bundlePricing, collectionTotals };
}
