import { Schema } from "effect";
import { collectionKey, CollectionSnapshotSchema, type CollectionSnapshot } from "#lib/types/collection.ts";

const dwellingKey = collectionKey("kingdom-death-simulator", "dwelling-key");
export const coreSimKey = collectionKey("core", "sim");

export function acquisitionKey(key: string) {
  return key === dwellingKey ? coreSimKey : key;
}

export const SavedCollectionSchema = CollectionSnapshotSchema.check(
  Schema.makeFilter((entries) => Object.keys(entries).every((key) => acquisitionKey(key) === key), {
    message: "Saved entries must use acquisition keys.",
  }),
);

export function mergeSharedAcquisitions(snapshot: CollectionSnapshot): CollectionSnapshot {
  const dwelling = snapshot[dwellingKey];
  if (!dwelling) return snapshot;
  const entries = { ...snapshot };
  delete entries[dwellingKey];
  const sim = { ...dwelling, ...snapshot[coreSimKey] };
  // A recorded purchase takes precedence over a wish or missing override on the other view.
  if (dwelling.owned || sim.owned) {
    sim.owned = true;
    delete sim.wished;
    delete sim.missing;
  }
  entries[coreSimKey] = sim;
  return entries;
}
