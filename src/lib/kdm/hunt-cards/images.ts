import type { HuntValues } from "./preference-store.ts";
import { huntArtwork } from "./artwork.ts";
import { huntExpansionIds, huntExpansions } from "./expansions.ts";

export type HuntFace = "front" | "back" | "reverse";

export function huntImages(card: number, options: HuntValues) {
  const { option } = options;
  const deck = huntArtwork[option];
  const expansion = huntExpansionIds.find((id) => {
    const variant = huntExpansions[id];
    return options[id] && variant.event === card && (!("artwork" in variant) || variant.artwork === option);
  });
  const suffix = expansion ? huntExpansions[expansion].suffix : "";
  const path = `kdm/hunts/${option}/${option}`;
  return {
    aspectRatio: deck.aspectRatio,
    front: `${path}-${card}${suffix}.${deck.ext}`,
    back: `${path}-back.${deck.ext}`,
    reverse: deck.doubleSided.some((value) => value === card) ? `${path}-${card}-back.${deck.ext}` : undefined,
  };
}
