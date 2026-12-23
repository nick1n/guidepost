import { Schema } from "effect";
import { byId, cards, included, tracks, type Card, type Track } from "./cards.ts";
export function cardStatus(s: Decks | undefined, id: string) {
  if (!s || s.archived.includes(id)) return "Archived";
  if (s.used.includes(id)) return "Discarded";
  if (tracks.some((track) => s.piles[track].includes(id))) return "In deck";
  if (id in s.discoveries) return "Discovered";
  return "Archived";
}
const track = Schema.Literals(tracks);
const ids = Schema.Array(Schema.String);
const mapping = Schema.Record(Schema.String, Schema.String);
const config = Schema.Struct({
  pack1: Schema.Boolean,
  pack2: Schema.Boolean,
  expansions: ids,
  pack3: Schema.Boolean,
  pack4: Schema.Boolean,
  pack5: Schema.Boolean,
  extras: ids,
  promos: ids,
});
const frame = Schema.Struct({
  id: Schema.String,
  source: track,
  face: Schema.Literals(["front", "back", "reverse"]),
  resolved: Schema.optionalKey(Schema.Boolean),
  returned: Schema.optionalKey(Schema.Boolean),
  hoursRing: Schema.optionalKey(Schema.Boolean),
});
const state = Schema.Struct({
  config,
  selected: Schema.NullOr(track),
  piles: Schema.Struct({ path: ids, trail: ids, unknown: ids }),
  staged: Schema.optionalKey(mapping),
  used: ids,
  evolved: mapping,
  archived: ids,
  discoveries: mapping,
  recent: Schema.Array(frame),
  links: Schema.Array(frame),
  notes: mapping,
  pending: Schema.String,
  pickaxe: Schema.Boolean,
  survivor: Schema.String,
  resources: ids,
});
export const saveSchema = Schema.Struct({
  version: Schema.Literal(1),
  revision: Schema.Int,
  name: Schema.String,
  current: state,
  undo: Schema.Array(state),
});
type Writable<T> = { -readonly [K in keyof T]: Writable<T[K]> };
export type Save = Writable<typeof saveSchema.Type>;
export type Decks = Save["current"];
export type Config = Decks["config"];
export const emptyConfig = (): Config => ({
  pack1: false,
  pack2: false,
  expansions: [],
  pack3: false,
  pack4: false,
  pack5: false,
  extras: [],
  promos: [],
});
export function active(s: Decks) {
  return [...tracks.flatMap((t) => s.piles[t]), ...s.used];
}
export function shuffle(list: string[]) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
}
function insert(list: string[], id: string) {
  list.splice(Math.floor(Math.random() * (list.length + 1)), 0, id);
}
export function fresh(config: Config): Decks {
  const s: Decks = {
    config,
    selected: null,
    piles: { path: [], trail: [], unknown: [] },
    used: [],
    evolved: {},
    archived: [],
    discoveries: {},
    recent: [],
    links: [],
    notes: {},
    pending: "",
    pickaxe: false,
    survivor: "",
    resources: [],
  };
  configure(s, config);
  return s;
}
export function remove(s: Decks, id: string) {
  for (const track of tracks) if (s.staged?.[track] === id) delete s.staged[track];
  for (const list of [...tracks.map((t) => s.piles[t]), s.used]) {
    const index = list.indexOf(id);
    if (index >= 0) list.splice(index, 1);
  }
}
export function destination(c: Card, s: Decks): Track | null {
  return tracks.find((t) => t === s.discoveries[c.id]) ?? c.track;
}

export function reshufflePile(s: Decks, track: Track) {
  const pile = s.piles[track];
  const latest = s.recent.find((frame) => frame.source === track);
  const returning = s.used.filter((id) => {
    const card = byId.get(id);
    return card && destination(card, s) === track;
  });
  if (!returning.length && pile.length < 2 && (!latest || latest.returned)) return false;
  if (latest) latest.returned = true;
  if (s.staged) delete s.staged[track];
  if (s.selected === track) s.links = [];
  s.used = s.used.filter((id) => !returning.includes(id));
  pile.push(...returning);
  shuffle(pile);
  return true;
}

// A slot persists through pack changes. The three copies of Lost occupy separate slots.
function slot(c: Card) {
  // Numbered promos replace the corresponding event. Standalone promos keep their own slot.
  if (c.replaces) return c.replaces;
  return c.role === "regular" && c.code !== "37" ? c.family : c.id;
}
export function configure(s: Decks, next: Config) {
  s.config = next;
  const desired = new Map<string, Card>();
  for (const c of cards) {
    if (!included(c, next)) continue;
    if (c.role === "regular") {
      if (c.pack === 0 && !desired.has(slot(c))) desired.set(slot(c), c);
      if (c.pack === 5 || (c.pack > 0 && c.code.endsWith("A"))) desired.set(slot(c), c);
    } else if (c.role === "promo" || s.discoveries[c.id]) desired.set(slot(c), c);
  }
  for (const [key, c] of desired) {
    const version = byId.get(s.evolved[key]);
    if (c.pack > 0 && version && included(version, next)) desired.set(key, version);
  }
  for (const id of active(s)) {
    const c = byId.get(id)!;
    const replacement = desired.get(slot(c));
    if (replacement?.id === id && !s.archived.includes(id)) {
      const target = destination(c, s);
      if (target && !s.used.includes(id) && !s.piles[target].includes(id)) {
        remove(s, id);
        insert(s.piles[target], id);
      }
      desired.delete(slot(c));
      continue;
    }
    const wasUsed = s.used.includes(id);
    remove(s, id);
    if (wasUsed && replacement && !s.archived.includes(replacement.id)) {
      s.used.push(replacement.id);
      desired.delete(slot(c));
    }
  }
  for (const c of desired.values()) {
    const target = destination(c, s);
    if (target && !s.archived.includes(c.id)) insert(s.piles[target], c.id);
  }
}
export function current(s: Decks) {
  if (s.selected && s.staged?.[s.selected]) return undefined;
  const latest = s.recent.find((frame) => frame.source === s.selected);
  return s.links.at(-1) ?? (latest?.returned ? undefined : latest);
}
export function drawCard(s: Decks) {
  if (!s.selected) return false;
  const pile = s.piles[s.selected];
  const previous = s.staged?.[s.selected];
  if (previous && pile.length === 1) return false;
  const index = previous ? pile.indexOf(previous) : -1;
  if (index >= 0) pile.push(...pile.splice(index, 1));
  const id = pile[0];
  if (!id) return false;
  (s.staged ??= {})[s.selected] = id;
  s.links = [];
  return true;
}

export function revealCard(s: Decks) {
  if (!s.selected) return false;
  const id = s.staged?.[s.selected];
  if (!id || !s.piles[s.selected].includes(id)) return false;
  remove(s, id);
  s.used.push(id);
  s.recent.unshift({ id, source: s.selected, face: "front" });
  s.recent.length = Math.min(100, s.recent.length);
  return true;
}
export function evolve(s: Decks, from: Card, to: Card) {
  if (!active(s).includes(from.id) || !included(to, s.config) || from.family !== to.family || s.archived.includes(to.id)) return false;
  const target = destination(to, s) ?? destination(from, s);
  if (!target) return false;
  remove(s, from.id);
  s.evolved[slot(from)] = to.id;
  insert(s.piles[target], to.id);
  return true;
}
export function discover(s: Decks, c: Card, target?: Track) {
  if (s.archived.includes(c.id) || !included(c, s.config)) return;
  s.discoveries[c.id] = target ?? s.discoveries[c.id] ?? "";
  if (target && !active(s).includes(c.id)) insert(s.piles[target], c.id);
}
export function archive(s: Decks, id: string) {
  remove(s, id);
  if (!s.archived.includes(id)) s.archived.push(id);
}

export function canRestore(s: Decks, card: Card) {
  return s.archived.includes(card.id) && included(card, s.config) && !active(s).some((id) => slot(byId.get(id)!) === slot(card));
}

export function restoreArchived(s: Decks, id: string, target: Track) {
  const card = byId.get(id);
  if (!card || !canRestore(s, card)) return false;
  s.archived.splice(s.archived.indexOf(id), 1);
  if (card?.role === "secret" || card?.role === "consequence") s.discoveries[id] = target;
  insert(s.piles[target], id);
  return true;
}

export function discardCard(s: Decks, id: string) {
  if (cardStatus(s, id) !== "In deck") return false;
  remove(s, id);
  s.used.push(id);
  return true;
}

export function shuffleDiscardedCard(s: Decks, id: string, target: Track) {
  if (cardStatus(s, id) !== "Discarded") return false;
  remove(s, id);
  insert(s.piles[target], id);
  return true;
}

// The shared Hunt preference changes the face in place, including after undo.
export function withGregalope(s: Decks, ce: boolean) {
  if (s.config.promos.includes("38/ce") === ce) return s;
  const next = structuredClone(s);
  const from = ce ? "38" : "38/ce";
  const to = ce ? "38/ce" : "38";
  if (ce) next.config.promos.push("38/ce");
  else next.config.promos = next.config.promos.filter((id) => id !== "38/ce");
  for (const list of [...Object.values(next.piles), next.used, next.archived]) {
    const index = list.indexOf(from);
    if (index >= 0) list[index] = to;
  }
  if (next.staged) {
    for (const track of tracks) if (next.staged[track] === from) next.staged[track] = to;
  }
  for (const frame of [...next.recent, ...next.links]) if (frame.id === from) frame.id = to;
  return next;
}
