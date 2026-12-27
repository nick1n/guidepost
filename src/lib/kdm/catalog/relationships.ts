import { unique } from "#lib/helpers.ts";
import { editionMaterials } from "#lib/kdm-data.ts";
import { collectionKey, type CollectionSnapshot } from "#lib/types/collection.ts";
import type { Edition, Item } from "#lib/types/index.ts";
import { acquisitionKey } from "#lib/kdm/collection/state/collection-identity.ts";
import { reviewEditionDisplayLabel, reviewEditions, type CatalogEntry, type EditionSelection } from "./editions.ts";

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

export function recordsIncludedOwnership(item: CatalogEntry | undefined) {
  return item?.category === "bundles" || item?.kind === "set";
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

/** Relationship resolution and its caches share the lifetime of one catalog index. */
export function indexRelationships(entries: readonly CatalogEntry[], byId: ReadonlyMap<string, CatalogEntry>) {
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

  function ownershipKeys(targets: readonly EditionSelection[]) {
    return unique(targets.map(({ item, edition }) => collectionKey(item.id, edition.id)));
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

  return { inclusions, includedEditions, includedOnlyDetails, ownershipKeys, coverage };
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
