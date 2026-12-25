import type { Decks } from "#lib/kdm/tracks/decks.ts";
import { turnCard } from "#lib/kdm/tracks/outcomes.ts";

export function reveal(s: Decks) {
  if (!s.selected || !s.staged?.[s.selected]) return false;
  const next = turnCard(s, "front");
  if (!next) return false;
  Object.assign(s, next);
  return true;
}
