import { collectionKey, type CollectionSnapshot } from "#lib/types/collection.ts";

// Former collection keys for catalog releases that moved or were consolidated.
const aliases = [
  [
    "starting-survivor-set-kingdom-death-monster-1-6-and-gamblers-chest",
    "bundle",
    "starting-survivor-set-kingdom-death-monster-1-6-and-gamblers-chest",
    "2023",
  ],
  ["ultimate-starting-survivor-set-finale-edition", "bundle", "starting-survivor-set-kingdom-death-monster-1-6-and-gamblers-chest", "2025"],
  ["ultimate-starting-survivor-bundle-2026", "box", "starting-survivor-set-kingdom-death-monster-1-6-and-gamblers-chest", "2026"],
  ["naked-forbidden-bundle", "bundle", "naked-future-bundle", "2019"],
  ["naked-future-2023", "plastic", "naked-future-bundle", "2023"],
  ["naked-future-2024", "plastic", "naked-future-bundle", "2024"],
  ["naked-future-2026", "plastic", "naked-future-bundle", "2026"],
  ["expansions-of-death-2026-bundle", "1-6", "expansion-of-death-vol-1-6", "1-6-2026"],
  ["expansions-of-death-2026-bundle", "1-7", "expansion-of-death-vol-1-6", "1-6-2026"],
  ["expansion-of-death-vol-1-6", "1-7", "expansion-of-death-vol-1-6", "1-6-2026"],
  ["indomitable-survivor-collection-sim", "sim", "indomitable-survivors-collection", "sim"],
  ["indomitable-survivors-2026-collection", "box", "indomitable-survivors-collection", "2026"],
  ["pinups-of-death-collection", "bundle", "pinups-of-death-collection", "1-5"],
  ["dice-black-friday", "item", "dice-black-friday", "original"],
  ["dice-classic", "item", "dice-classic", "original"],
  ["dice-fall", "item", "dice-fall", "original"],
  ["dice-golden-bat", "item", "dice-golden-bat", "original"],
  ["dice-squire", "item", "dice-squire", "original"],
  ["shirt-dungeon-deck", "item", "shirt-dungeon-deck", "original"],
  ["shirt-ivory-dragon", "item", "shirt-ivory-dragon", "original"],
  ["shirt-kickstarter-1-0-despair", "item", "shirt-kickstarter-1-0-despair", "original"],
  ["shirt-lantern-10", "item", "shirt-lantern-10", "original"],
  ["shirt-parasite-queen", "item", "shirt-parasite-queen", "original"],
  ["shirt-screaming-nukealope", "item", "shirt-screaming-nukealope", "original"],
  ["ultimate-showdown-board", "item", "ultimate-showdown-board", "original"],
  ["starting-survivor-set", "bundle", "starting-survivor-set", "2023"],
  ["shirt-bone-eater", "item", "shirt-bone-eater", "original"],
  ["shirt-crimson-croc", "item", "shirt-crimson-croc", "original"],
] as const;

export function resolveCollectionEditionAliases(snapshot: CollectionSnapshot): CollectionSnapshot {
  const entries = { ...snapshot };
  for (const [oldItem, oldEdition, item, edition] of aliases) {
    const previous = collectionKey(oldItem, oldEdition);
    const selection = entries[previous];
    if (!selection) continue;
    // A selection already saved under the current identity takes precedence.
    entries[collectionKey(item, edition)] ??= selection;
    delete entries[previous];
  }
  return entries;
}
