import type { Config } from "./decks.ts";
import type { Card as CardData, TrackCards } from "#lib/types/gen/kdm-track-cards.js";
import { huntImages } from "../images.ts";
import { huntDefaults } from "../preference-store.ts";
import data from "./cards.json";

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

export const tracks = ["path", "trail", "unknown"] as const;
export type Track = (typeof tracks)[number];
export const names = { path: "The Beaten Path", trail: "The Monster's Trail", unknown: "The Unknown Way" };
export const packLabels = ["Base", "Pack 1", "Pack 2", "Pack 3", "Pack 4", "Pack 5"] as const;
export const cardPackLabel = (card: Card) => (card.role === "promo" ? "Promo event" : packLabels[card.pack]);
export const isSecret = (card: Card) => card.role === "secret" || card.role === "consequence";

export const pillars = [
  { id: "arc", label: "Arc Survivors" },
  { id: "scout", label: "Scout" },
  { id: "fade", label: "Pillar - Fade", promoId: "baby-and-the-sword" },
  { id: "percival", label: "Pillar - Percival", promoId: "dead-warrior" },
];
export const byId = new Map<string, Card>(cards.map((c) => [c.id, c]));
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
