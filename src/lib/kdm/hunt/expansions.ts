import { collectionKey } from "#lib/types/collection.ts";
import type { HuntOption } from "./preference-store.ts";

type HuntExpansion = {
  checkboxId: string;
  label: string;
  ownershipKeys: readonly string[];
  event: number;
  suffix: string;
  artwork?: HuntOption;
};

// Object keys are persisted preference names. Add an entry here to add a Hunt expansion option.
export const huntExpansions = {
  devilSatan: {
    checkboxId: "devil-satan",
    label: "Devil Satan",
    ownershipKeys: [collectionKey("devil-satan", "box")],
    event: 85,
    suffix: "-devil",
  },
  bravadoBeta: {
    checkboxId: "bravado-beta",
    label: "Great Game Hunter - Bravado",
    ownershipKeys: ["first-run", "deathgrey", "encore"].map((edition) => collectionKey("great-game-hunter-bravado", edition)),
    event: 78,
    suffix: "-beta",
  },
  gregalopeCE: {
    checkboxId: "gregalope-ce",
    label: "Gregalope CE (CCG only)",
    ownershipKeys: [collectionKey("ccg-community-edition", "digital-files")],
    event: 38,
    suffix: "-ce",
    artwork: "ccg",
  },
} satisfies Record<string, HuntExpansion>;

export type HuntExpansionId = keyof typeof huntExpansions;
export const huntExpansionIds = Object.keys(huntExpansions) as HuntExpansionId[];

export function mapHuntExpansions<T>(map: (id: HuntExpansionId) => T): Record<HuntExpansionId, T> {
  return Object.fromEntries(huntExpansionIds.map((id) => [id, map(id)])) as Record<HuntExpansionId, T>;
}
