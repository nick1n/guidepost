import { recordsIncludedOwnership, type CatalogIndex, type CoverageStatus } from "#lib/catalog-view.ts";
import { collectionKey, type CollectionPatch, type CollectionSnapshot, type EntryState } from "#lib/types/collection.ts";
import { acquisitionKey, coreSimKey } from "./collection-identity.ts";

type OwnershipTarget = { key: string; itemId: string; editionId: string };

type OwnershipCommand =
  | { type: "set-acquisitions" | "set-edition-coverage"; targets: readonly OwnershipTarget[]; owned: boolean }
  | { type: "toggle-included"; target: OwnershipTarget; owned: boolean | undefined };

export function ownershipPatch(owned: boolean): EntryState {
  return owned ? { owned: true, wished: false, missing: false } : { owned: false, missing: false };
}

function restoresCoverage({ covered, source, via }: CoverageStatus) {
  return covered && !(source === "included" && via.some(({ item }) => recordsIncludedOwnership(item)));
}

function suppliedCoverage(catalog: CatalogIndex, snapshot: CollectionSnapshot, { key, itemId, editionId }: OwnershipTarget) {
  const entry = snapshot[key];
  if (!entry?.owned && !entry?.missing) return catalog.coverage(snapshot).edition(itemId, editionId);
  const restored = { ...snapshot, [key]: { ...entry, owned: false, missing: false } };
  return catalog.coverage(restored).edition(itemId, editionId);
}

export function planOwnership(catalog: CatalogIndex, snapshot: CollectionSnapshot, command: OwnershipCommand): CollectionPatch {
  let targets: readonly OwnershipTarget[];
  let owned: boolean;
  let includedStillSupplied = false;
  if (command.type === "toggle-included") {
    const { key, itemId, editionId } = command.target;
    targets = [command.target];
    owned = command.owned ?? !catalog.coverage(snapshot).edition(itemId, editionId).covered;
    const supplied = suppliedCoverage(catalog, snapshot, command.target);
    if (owned && restoresCoverage(supplied)) return { [key]: { missing: false } };
    if (!owned && !catalog.includedEditions(itemId, editionId).length) return { [key]: { owned: false, missing: supplied.covered } };
    includedStillSupplied = !owned && supplied.covered;
  } else {
    ({ targets, owned } = command);
  }

  const checkingCoverage = command.type === "set-edition-coverage" && owned;
  // Start coverage checks with a field clear so an acquisition of the same edition can take precedence.
  const patch: CollectionPatch = Object.fromEntries(
    targets.map(({ key }) => [key, checkingCoverage ? { missing: false, wished: false } : ownershipPatch(owned)]),
  );
  const removedContents = new Map<string, Pick<OwnershipTarget, "itemId" | "editionId">>();
  const parentsToBlock = new Map<string, OwnershipTarget>();
  for (const target of targets) {
    const { key, itemId, editionId } = target;
    const entry = snapshot[key];
    const acquireIncluded = recordsIncludedOwnership(catalog.byId.get(itemId));
    const children = catalog.includedEditions(itemId, editionId);
    if (command.type === "set-edition-coverage") {
      if (!owned) removedContents.set(key, target);
      else if (!entry?.owned && restoresCoverage(suppliedCoverage(catalog, snapshot, target))) continue;
      else patch[key] = ownershipPatch(true);
    }

    // Bundles also record nested contents as owned, so blocking the expansion alone leaves those records active.
    let bundledContents = false;
    if (children.length && (!owned || entry?.missing)) {
      const coverage = entry?.missing ? catalog.coverage({ ...snapshot, [key]: { ...entry, missing: false } }) : catalog.coverage(snapshot);
      const source = coverage.edition(itemId, editionId);
      bundledContents =
        (source.source === "owned" || source.source === "included") &&
        source.via.some(({ item, edition }) => recordsIncludedOwnership(item) && collectionKey(item.id, edition.id) !== key);
      if (!owned && (bundledContents || includedStillSupplied)) {
        if (targets.length > 1) parentsToBlock.set(key, target);
        else patch[key] = { ...patch[key], missing: true };
      }
    }
    for (const child of children) {
      const childKey = acquisitionKey(collectionKey(child.item.id, child.edition.id));
      if (!owned) {
        // Removing another key's included access cannot remove a recorded Digital Dwelling Key purchase.
        if (childKey === coreSimKey && !acquireIncluded && snapshot[childKey]?.owned) continue;
        patch[childKey] = ownershipPatch(false);
        removedContents.set(childKey, { itemId: child.item.id, editionId: child.edition.id });
      } else if (acquireIncluded || bundledContents) patch[childKey] = ownershipPatch(true);
      else if (snapshot[childKey]?.missing) patch[childKey] = { ...patch[childKey], missing: false };
    }
  }

  if (removedContents.size || parentsToBlock.size) {
    const projected = { ...snapshot };
    for (const [key, fields] of Object.entries(patch)) projected[key] = { ...projected[key], ...fields };
    let coverage = catalog.coverage(projected);
    // The batch may remove a parent's source too. Block only parents that still have coverage, then check their descendants.
    let blocked: typeof projected | undefined;
    for (const [key, { itemId, editionId }] of parentsToBlock) {
      if (!coverage.edition(itemId, editionId).covered) continue;
      patch[key] = { ...patch[key], missing: true };
      blocked ??= { ...projected };
      blocked[key] = { ...projected[key], missing: true };
    }
    if (blocked) coverage = catalog.coverage(blocked);
    for (const [key, { itemId, editionId }] of removedContents) {
      if (coverage.edition(itemId, editionId).covered) patch[key] = { ...patch[key], missing: true };
    }
  }
  return patch;
}
