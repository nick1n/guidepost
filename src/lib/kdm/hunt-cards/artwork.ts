import { Schema } from "effect";

// Keys are saved preferences and URL segments. Insertion order is the settings display order.
export const huntArtwork = {
  ccg: { label: "Custom Content Group", aspectRatio: 1122 / 1797, doubleSided: [73], ext: "png" },
  // TODO: Add 0 to doubleSided once Fen's reverse for event 100 is available.
  fen: { label: "Fen", aspectRatio: 1059 / 1500, doubleSided: [], ext: "png" },
  kekasi: { label: "Kekasi", aspectRatio: 958 / 1504, doubleSided: [11, 73], ext: "jpg" },
} satisfies Record<string, { label: string; aspectRatio: number; doubleSided: readonly number[]; ext: "png" | "jpg" }>;

export type HuntOption = keyof typeof huntArtwork;
export const huntArtworkIds = Object.keys(huntArtwork) as HuntOption[];
export const defaultHuntArtwork = "ccg" satisfies HuntOption;
export const HuntOptionSchema = Schema.Literals(huntArtworkIds);
export const isHuntOption = Schema.is(HuntOptionSchema);
