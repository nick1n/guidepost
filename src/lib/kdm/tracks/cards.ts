import { names } from "#lib/gen/hunt-names.json";
import { huntExpansionIds, huntExpansions } from "#lib/kdm/hunt-cards/expansions.ts";
import type { Config } from "./decks.ts";
import type { Card as CardData, Track, TrackCards } from "#lib/types/gen/kdm-track-cards.js";
import { huntImages } from "#lib/kdm/hunt-cards/images.ts";
import { huntDefaults } from "#lib/kdm/hunt-cards/preference-store.ts";
import data from "./data/cards.json";
import type { Deck } from "#lib/types/gen/kdm-track-decks.js";
import deckData from "./data/decks.json";

export const tracksBack = huntImages(0, huntDefaults).back;

function prepareCard(card: CardData) {
  const { id, title, pack, role = "regular", track = null } = card;
  const [event] = id.split("/");
  const code = /^\d/.test(event) ? event : title;
  const family = event.replace(/[A-Z]$/, "");
  const replaces = role === "promo" && code !== title ? family : undefined;
  const label = code === title ? title : `${code} ${title}`;
  // Standard Hunt numbers run from 01 to 100, with 100 printed as 00 on the dice.
  const hunt = pack === 0 && role === "regular" ? huntImages(Number(code) % 100, huntDefaults) : undefined;
  const image = card.image ?? hunt?.front ?? `kdm/tracks/${id.replace("/", "-")}.png`;
  return { ...card, role, track, code, family, replaces, label, image, reverse: hunt?.reverse };
}

export const cards = (data as TrackCards).cards.map(prepareCard);
export type Card = (typeof cards)[number];

export type { Track };
export const decks: Record<Track, Deck> = deckData.decks as Record<keyof typeof deckData.decks, Deck>;
export const tracks = Object.keys(decks) as Track[];
export function deckCounts(count: (track: Track) => number): Record<Track, number> {
  return Object.fromEntries(tracks.map((track) => [track, count(track)])) as Record<Track, number>;
}

export function cardPackLabel(card: Card) {
  if (card.role === "promo") return "Promo event";
  return card.pack ? `Pack ${card.pack}` : "Base";
}
export const isSecret = (card: Card) => card.role === "secret" || card.role === "consequence";

export const byId = new Map<string, Card>(cards.map((c) => [c.id, c]));

export const huntOptions = huntExpansionIds.map((preference) => {
  const { checkboxId, item, trackCard } = huntExpansions[preference];
  return { id: checkboxId, label: names[item], key: "hunt" as const, preference, card: byId.get(trackCard)! };
});

export function cardDetails(card: Card, { showPack = true } = {}) {
  const title = card.replaces ? (byId.get(card.replaces)?.title ?? card.title) : card.title;
  const details: string[] = [];
  if (showPack && card.pack) details.push(`Pack ${card.pack}`);
  if (card.replaces) details.push(`replaces ${card.replaces}`);
  return details.length ? `${title} (${details.join(", ")})` : title;
}

export function included(c: Card, options: Config) {
  if (!enabled(c, options)) return false;
  if (c.role !== "regular") return true;
  return !options.promos.some((id) => {
    const promo = byId.get(id);
    return promo?.replaces === c.family && enabled(promo, options);
  });
}
function enabled(c: Card, options: Config) {
  if (c.role === "promo" && !options.promos.includes(c.id)) return false;
  if (c.requires?.some((id) => !(id.startsWith("expansion-") ? options.expansions : options.extras).includes(id))) return false;
  if (c.pack === 0) return true;
  if (!options[`pack${c.pack}`]) return false;
  return !c.expansion || options.expansions.includes(c.expansion);
}
