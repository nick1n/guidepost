import { collectionKey } from "#lib/types/collection.ts";
import type { HuntOption } from "./artwork.ts";

type HuntExpansion = {
  checkboxId: string;
  item: string;
  ownershipKeys: readonly string[];
  event: number;
  trackCard: string;
  packVariant?: { id: string; option: string };
  suffix: string;
  artwork?: HuntOption;
};

function product<T extends string>(item: T, ...editions: string[]) {
  return { item, ownershipKeys: editions.map((edition) => collectionKey(item, edition)) };
}

// Object keys are persisted preference names. Add an entry here to add a Hunt expansion option.
export const huntExpansions = {
  devilSatan: {
    checkboxId: "devil-satan",
    ...product("devil-satan", "box"),
    event: 85,
    trackCard: "85A",
    suffix: "-devil",
  },
  bravadoBeta: {
    checkboxId: "bravado-beta",
    ...product("great-game-hunter-bravado", "first-run", "deathgrey", "encore"),
    event: 78,
    trackCard: "78/beta",
    packVariant: { id: "78A", option: "Great Game Crossbow" },
    suffix: "-beta",
  },
  gregalopeCE: {
    checkboxId: "gregalope-ce",
    ...product("ccg-community-edition", "digital-files"),
    event: 38,
    trackCard: "38/ce",
    suffix: "-ce",
    artwork: "ccg",
  },
} satisfies Record<string, HuntExpansion>;

export type HuntExpansionId = keyof typeof huntExpansions;
export const huntExpansionIds = Object.keys(huntExpansions) as HuntExpansionId[];

export function mapHuntExpansions<T>(map: (id: HuntExpansionId) => T): Record<HuntExpansionId, T> {
  return Object.fromEntries(huntExpansionIds.map((id) => [id, map(id)])) as Record<HuntExpansionId, T>;
}
