import { editionGameplay, editionMaterials } from "./kdm-data.ts";
import { catalogCategories, type Catalog, type Currency, type Edition, type Item } from "#lib/types/index.ts";
import { collectionKey, type CollectionSnapshot } from "#lib/types/collection.ts";
import { acquisitionKey } from "#lib/kdm/collection/state/collection-identity.ts";

export type CatalogEntry = ReturnType<typeof reviewEntries>[number];
export type CatalogIndex = ReturnType<typeof reviewIndex>;
export type EditionSelection = { item: CatalogEntry; edition: Edition };
type Inclusion = Exclude<NonNullable<Item["includes"]>[number], string>;
type IncludedEdition = EditionSelection & { name: string };

type CoverageNode = {
  selection: EditionSelection;
  children: { key: string; name: string }[];
  equivalents: string[];
  recipes: string[][];
};

export type CoverageStatus = {
  covered: boolean;
  source: "owned" | "included" | "equivalent" | "upgrade" | "missing";
  via: EditionSelection[];
};

export function reviewTagLabel(tag: string) {
  return tag.replace(/^monster-/, "").replaceAll("-", " ");
}

export function reviewRequirements(item: Item, byId: ReadonlyMap<string, CatalogEntry>) {
  return (item.requires ?? []).flatMap((id) => {
    const required = byId.get(id);
    return required ? [required] : [];
  });
}

export function reviewEditionDisplayLabel(item: Pick<Item, "editions">, edition: Edition) {
  if (edition.label !== "Original") return edition.label;
  if ((item.editions?.length ?? 0) > 1) {
    const year = edition.releaseDate?.slice(0, 4) ?? edition.releaseWindow;
    return year ? `${year} Release` : "Edition";
  }
}

export function reviewIncludedEditionLabel(parent: Pick<CatalogEntry, "category">, child: Pick<Item, "editions">, edition: Edition) {
  const label = reviewEditionDisplayLabel(child, edition);
  return parent.category === "bundles" ? label : editionMaterials(edition).join(", ") || label;
}

export function reviewEntries(catalog: Catalog) {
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

export function reviewPrice(item: Item, edition: Edition) {
  if (edition.includedOnly) return;
  if (edition.prices?.length) return Math.max(...edition.prices);
  // Item-level prices belong to synthetic editions, not to unpriced selectable releases.
  return ["item", "bundle"].includes(edition.id) ? item.price : undefined;
}

export function recordsIncludedOwnership(item: CatalogEntry | undefined) {
  return item?.category === "bundles" || item?.kind === "set";
}

export function reviewEditions(item: Item & { category?: string }): Edition[] {
  if (item.editions?.length) return item.editions;

  // Items without catalog editions get one trackable edition named for their category or accessory type.
  let label: Edition["label"] = "Item";
  if (item.category === "bundles") label = "Bundle";
  else if (item.accessoryType === "dice") label = "Dice";
  else if (item.accessoryType === "shirt") label = "Shirts";

  return [
    {
      id: item.category === "bundles" ? "bundle" : "item",
      label,
      format: "physical",
      releaseDate: item.releaseDate,
      releaseWindow: item.releaseWindow,
    },
  ];
}

/** Whether a release contains physical models, independently of ownership or gameplay coverage. */
export function reviewHasModels(
  item: CatalogEntry,
  edition: Edition,
  byId: ReadonlyMap<string, CatalogEntry>,
  visited = new Set<string>(),
): boolean {
  if (item.category === "homebrew" || edition.format !== "physical" || edition.simulator) return false;
  if (item.category === "accessories" || ["content", "accessory", "simulator"].includes(item.kind ?? "")) return false;
  if (["core", "expansion", "box", "model", "armor-kit", "beta", "terrain", "base", "set", "vignette"].includes(item.kind ?? ""))
    return true;
  const key = collectionKey(item.id, edition.id);
  if (visited.has(key)) return false;
  const next = new Set(visited).add(key);
  return (item.includes ?? []).some((inclusion) => {
    const reference = typeof inclusion === "string" ? { item: inclusion } : inclusion;
    if (reference.parentEditionIds && !reference.parentEditionIds.includes(edition.id)) return false;
    const child = byId.get(reference.item);
    return !!child && matchingEditions(child, reference, edition).some((release) => reviewHasModels(child, release, byId, next));
  });
}

export function reviewEquivalentEditions(item: Item, edition: Edition) {
  const canonical = edition.equivalentTo ?? edition.id;
  return reviewEditions(item).filter((release) => (release.equivalentTo ?? release.id) === canonical);
}

export function reviewEditionReleased(edition: Edition, today = new Date().toISOString().slice(0, 10)) {
  if (edition.label === "Preorder") return false;
  if (edition.releaseDate) return edition.releaseDate <= today;
  const window = edition.releaseWindow?.match(/^(\d{4})(?:[ -]Q([1-4]))?$/);
  if (!window) return false;
  // An imprecise window confirms a past release only once the entire window has elapsed.
  const year = today.slice(0, 4);
  return window[1]! < year || (window[1] === year && !!window[2] && Number(window[2]) * 3 < Number(today.slice(5, 7)));
}

export function reviewGameplayFirst(items: readonly CatalogEntry[]) {
  const first: CatalogEntry[] = [];
  const remaining: CatalogEntry[] = [];
  for (const item of items) {
    // Keep the Pinups of Death volumes together in their existing catalog order.
    if (item.id.startsWith("set-pinups-of-death-series-") || reviewEditions(item).some((edition) => editionGameplay(item, edition))) {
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

function matchingEditions(item: CatalogEntry, reference: Inclusion, parent: Edition | undefined) {
  const editions = reviewEditions(item);
  if (reference.editionId) return editions.filter((edition) => edition.id === reference.editionId);
  const { materials } = reference;
  if (materials?.length) return editions.filter((edition) => materials.every((material) => editionMaterials(edition).includes(material)));
  const edition =
    editions.find((edition) => edition.format === parent?.format && !!edition.simulator === !!parent?.simulator) ??
    editions.find((edition) => edition.format === "physical") ??
    editions[0];
  return edition ? [edition] : [];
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

  return { entries, byId, byCategory, tags, tagViews, search, ...indexRelationships(entries, byId) };
}

/** Relationship resolution and its caches share the lifetime of one catalog index. */
function indexRelationships(entries: readonly CatalogEntry[], byId: ReadonlyMap<string, CatalogEntry>) {
  function findInclusions(id: string, editionId: string) {
    const item = byId.get(id);
    return (item?.includes ?? []).flatMap((inclusion) => {
      const reference = typeof inclusion === "string" ? { item: inclusion } : inclusion;
      if (reference.parentEditionIds && !reference.parentEditionIds.includes(editionId)) return [];
      const child = byId.get(reference.item);
      if (!child) return [];
      const childEdition = child.editions?.find((release) => release.id === reference.editionId);
      return [{ ...reference, name: child.name, category: child.category, editionLabel: childEdition?.label }];
    });
  }

  const inclusionCache = new Map<string, ReturnType<typeof findInclusions>>();
  function inclusions(id: string, editionId: string) {
    const key = collectionKey(id, editionId);
    let included = inclusionCache.get(key);
    if (!included) {
      included = findInclusions(id, editionId);
      inclusionCache.set(key, included);
    }
    return included;
  }

  const includedCache = new Map<string, IncludedEdition[]>();
  function includedEditions(id: string, editionId: string, includeNested = true) {
    const cacheKey = JSON.stringify([id, editionId, includeNested]);
    const cached = includedCache.get(cacheKey);
    if (cached) return cached;
    const included: IncludedEdition[] = [];
    const visited = new Set([collectionKey(id, editionId)]);
    function visit(parentId: string, parentEditionId: string) {
      const parentEdition = byId.get(parentId)?.editions?.find((release) => release.id === parentEditionId);
      for (const reference of inclusions(parentId, parentEditionId)) {
        const item = byId.get(reference.item);
        if (!item) continue;
        for (const release of matchingEditions(item, reference, parentEdition)) {
          const key = collectionKey(item.id, release.id);
          if (visited.has(key)) continue;
          visited.add(key);
          included.push({ item, edition: release, name: reference.shortLabel ?? item.name });
          if (includeNested) visit(item.id, release.id);
        }
      }
    }
    visit(id, editionId);
    includedCache.set(cacheKey, included);
    return included;
  }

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

  function ownershipKeys(targets: readonly EditionSelection[]) {
    return [...new Set(targets.map(({ item, edition }) => collectionKey(item.id, edition.id)))];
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

    const totals: Partial<Record<Currency, number>> = {};
    for (const { item, edition } of owned) {
      if (edition.includedOnly || pricedContents.has(collectionKey(item.id, edition.id))) continue;
      const currency = item.currency ?? "USD";
      totals[currency] = (totals[currency] ?? 0) + (reviewPrice(item, edition) ?? 0);
    }
    return totals;
  }

  let coverageGraph: ReturnType<typeof indexCoverage> | undefined;
  function getCoverageGraph() {
    return (coverageGraph ??= indexCoverage(entries, includedEditions));
  }

  const directParents = new Map<string, Set<string>>();
  let indexedParents = false;
  const includedOnlyDetailsCache = new Map<string, string>();
  function includedOnlyDetails(id: string, editionId: string) {
    const key = collectionKey(id, editionId);
    const cached = includedOnlyDetailsCache.get(key);
    if (cached) return cached;

    const graph = getCoverageGraph();
    if (!indexedParents) {
      for (const [parent, { children }] of graph)
        for (const child of children) {
          const parents = directParents.get(child.key) ?? new Set<string>();
          parents.add(parent);
          directParents.set(child.key, parents);
        }
      indexedParents = true;
    }

    const included = directParents.get(key);
    const componentParents = new Set<string>();
    if (!included) {
      for (const [first, ...rest] of graph.get(key)?.recipes ?? []) {
        if (!first) continue;
        for (const parent of directParents.get(first) ?? [])
          if (parent !== key && rest.every((child) => directParents.get(child)?.has(parent))) componentParents.add(parent);
      }
    }
    const names = new Set(
      [...(included ?? componentParents)].map((parent) => {
        const { item, edition } = graph.get(parent)!.selection;
        return [item.name, reviewEditionDisplayLabel(item, edition)].filter(Boolean).join(", ");
      }),
    );
    const details = [
      "Only available as part of another product.",
      names.size && [included ? "Included in:" : "All components included in:", ...names].join("\n"),
    ]
      .filter(Boolean)
      .join("\n\n");
    includedOnlyDetailsCache.set(key, details);
    return details;
  }

  const coverageCache = new WeakMap<CollectionSnapshot, ReturnType<typeof resolveCoverage>>();
  function coverage(snapshot: CollectionSnapshot) {
    let resolved = coverageCache.get(snapshot);
    if (!resolved) {
      resolved = resolveCoverage(getCoverageGraph(), snapshot);
      coverageCache.set(snapshot, resolved);
    }
    return resolved;
  }

  return {
    inclusions,
    includedEditions,
    includedOnlyDetails,
    bundlePricing,
    ownershipKeys,
    collectionTotals,
    coverage,
  };
}

/** Catalog relationships are resolved once; snapshots only evaluate coverage over these keys. */
function indexCoverage(
  entries: readonly CatalogEntry[],
  includedEditions: (id: string, editionId: string, includeNested: boolean) => IncludedEdition[],
) {
  const nodes = new Map<string, CoverageNode>();
  for (const item of entries)
    for (const edition of reviewEditions(item))
      nodes.set(collectionKey(item.id, edition.id), {
        selection: { item, edition },
        children: includedEditions(item.id, edition.id, false).map((child) => ({
          key: collectionKey(child.item.id, child.edition.id),
          name: child.name,
        })),
        equivalents: reviewEquivalentEditions(item, edition).map((candidate) => collectionKey(item.id, candidate.id)),
        recipes: (edition.completedBy ?? []).map((recipe) =>
          recipe.all.map((reference) => collectionKey(reference.item, reference.editionId)),
        ),
      });
  return nodes;
}

/** Only recorded acquisitions supply contents. Equivalent and upgraded coverage never become sources. */
function collectSupplies(nodes: ReadonlyMap<string, CoverageNode>, snapshot: CollectionSnapshot) {
  const supplied = new Map<string, EditionSelection[]>();
  for (const [rootKey, root] of nodes) {
    if (!snapshot[rootKey]?.owned) continue;
    const visited = new Set<string>();
    const pending = [rootKey];
    while (pending.length) {
      const key = pending.pop()!;
      if (visited.has(key) || snapshot[key]?.missing) continue;
      visited.add(key);
      const sources = supplied.get(key) ?? [];
      sources.push(root.selection);
      supplied.set(key, sources);
      pending.push(...nodes.get(key)!.children.map((child) => child.key));
    }
  }
  return supplied;
}

function resolveCoverage(nodes: ReadonlyMap<string, CoverageNode>, snapshot: CollectionSnapshot) {
  const supplied = collectSupplies(nodes, snapshot);
  const cache = new Map<string, CoverageStatus>();
  const visiting = new Set<string>();
  function status(key: string): CoverageStatus {
    const canonical = acquisitionKey(key);
    if (canonical !== key && nodes.has(canonical)) key = canonical;
    const cached = cache.get(key);
    if (cached) return cached;
    const node = nodes.get(key);
    if (!node || visiting.has(key) || snapshot[key]?.missing) return { covered: false, source: "missing", via: [] };
    visiting.add(key);
    const result = resolveStatus(key, node);
    visiting.delete(key);
    cache.set(key, result);
    return result;
  }
  function resolveStatus(key: string, node: CoverageNode): CoverageStatus {
    const sources = supplied.get(key);
    if (sources?.length) return { covered: true, source: snapshot[key]?.owned ? "owned" : "included", via: sources };

    const equivalents = node.equivalents.filter((candidate) => !snapshot[candidate]?.missing);
    const equivalent = equivalents.find((candidate) => candidate !== key && supplied.has(candidate));
    if (equivalent) return { covered: true, source: "equivalent", via: [nodes.get(equivalent)!.selection] };

    for (const recipe of equivalents.flatMap((candidate) => nodes.get(candidate)!.recipes)) {
      if (!recipe.every((key) => status(key).covered)) continue;
      const via = recipe.map((key) => nodes.get(key)!.selection);
      return { covered: true, source: "upgrade", via };
    }
    return { covered: false, source: "missing", via: [] };
  }
  function edition(id: string, editionId: string) {
    return status(collectionKey(id, editionId));
  }
  function contents(id: string, editionId: string) {
    const children = (nodes.get(collectionKey(id, editionId))?.children ?? []).map(({ key, name }) => {
      const child = nodes.get(key)!.selection;
      const status = edition(child.item.id, child.edition.id);
      const coveredEditions = reviewEditions(child.item).filter((release) => edition(child.item.id, release.id).covered);
      return { ...child, name, status, exactCovered: status.covered, covered: coveredEditions.length > 0, coveredEditions };
    });
    return {
      children,
      exactCount: children.filter((child) => child.exactCovered).length,
      count: children.filter((child) => child.covered).length,
    };
  }
  return { edition, contents };
}
