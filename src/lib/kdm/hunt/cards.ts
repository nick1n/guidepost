import type { HuntValues } from "./preference-store.ts";
import { huntExpansionIds, huntExpansions } from "./expansions.ts";

const decks = {
  ccg: { aspectRatio: 1122 / 1797, doubleSided: [73], ext: "png" },
  fen: { aspectRatio: 1059 / 1500, doubleSided: [], ext: "png" }, // TODO: `doubleSided: [0]` once I get the back of event 100
  kekasi: { aspectRatio: 958 / 1504, doubleSided: [11, 73], ext: "jpg" },
};

export function huntImages(card: number, options: HuntValues) {
  const { option } = options;
  const deck = decks[option];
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

export function selectDigit(card: number, place: number, digit: number) {
  const tens = Math.floor(card / 10);
  const ones = card % 10;
  return place === 10 ? digit * 10 + ones : tens * 10 + digit;
}
