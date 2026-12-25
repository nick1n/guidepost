import { Schema } from "effect";
import { byId, cards, huntOptions, included, isSecret, tracks, type Card, type Track } from "./cards.ts";
export function cardStatus(s: Decks | undefined, id: string) {
  if (!s || s.archived.includes(id)) return "Archived";
  if (s.used.includes(id)) return "Discarded";
  if (tracks.some((track) => s.piles[track].includes(id))) return "In deck";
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
export const sameConfig = Schema.toEquivalence(config);
const frame = Schema.Struct({
  id: Schema.String,
  source: track,
  drawnAt: Schema.optionalKey(Schema.Int),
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
  discardTracks: Schema.optionalKey(Schema.Record(Schema.String, track)),
  recent: Schema.Array(frame),
  links: Schema.Array(frame),
  notes: mapping,
  pending: Schema.String,
  pickaxe: Schema.Boolean,
  survivor: Schema.String,
  resources: ids,
});
export const sharedFields = ["config", "evolved", "archived", "notes", "pickaxe", "survivor", "resources"] as const;
const historyEntry = Schema.Struct({
  selected: state.fields.selected,
  piles: Schema.Struct({ path: Schema.optionalKey(ids), trail: Schema.optionalKey(ids), unknown: Schema.optionalKey(ids) }),
  staged: state.fields.staged,
  added: Schema.optionalKey(ids),
  removed: Schema.optionalKey(Schema.Array(Schema.Struct({ id: Schema.String, index: Schema.Int, source: Schema.optionalKey(track) }))),
  recent: state.fields.recent,
  evicted: Schema.optionalKey(Schema.Struct({ row: frame, index: Schema.Int })),
  links: state.fields.links,
  pending: state.fields.pending,
  promos: Schema.optionalKey(ids),
  config: Schema.optionalKey(config),
  evolved: Schema.optionalKey(mapping),
  archived: Schema.optionalKey(ids),
  notes: Schema.optionalKey(mapping),
  pickaxe: Schema.optionalKey(Schema.Boolean),
  survivor: Schema.optionalKey(Schema.String),
  resources: Schema.optionalKey(ids),
  draw: Schema.optionalKey(Schema.Boolean),
  affected: Schema.optionalKey(Schema.Array(track)),
});
export const saveSchema = Schema.Struct({
  version: Schema.Literal(1),
  revision: Schema.Int,
  name: Schema.String,
  current: state,
  undo: Schema.Array(historyEntry),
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
  if (s.discardTracks) delete s.discardTracks[id];
  for (const track of tracks) {
    if (s.staged?.[track] !== id) continue;
    delete s.staged[track];
    const latest = latestDraw(s.recent, track);
    if (latest) latest.returned = true;
  }
  for (const list of [...tracks.map((t) => s.piles[t]), s.used]) {
    const index = list.indexOf(id);
    if (index >= 0) list.splice(index, 1);
  }
}
export function destination(c: Card, s: Decks): Track | null {
  if (!isSecret(c)) return c.track;
  return tracks.find((t) => s.piles[t].includes(c.id)) ?? s.discardTracks?.[c.id] ?? c.track;
}

export function reshufflePile(s: Decks, track: Track) {
  const pile = s.piles[track];
  const latest = latestDraw(s.recent, track);
  const returning = new Set(
    s.used.filter((id) => {
      const card = byId.get(id);
      return card && destination(card, s) === track;
    }),
  );
  if (!returning.size && pile.length < 2 && (!latest || latest.returned)) return false;
  if (latest) latest.returned = true;
  if (s.staged) delete s.staged[track];
  if (s.selected === track) s.links = [];
  s.used = s.used.filter((id) => !returning.has(id));
  if (s.discardTracks) for (const id of returning) delete s.discardTracks[id];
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
function desiredCards(next: Config) {
  const desired = new Map<string, Card>();
  for (const c of cards) {
    if (!included(c, next)) continue;
    if (c.role === "regular") {
      if (c.pack === 0 && !desired.has(slot(c))) desired.set(slot(c), c);
      if (c.pack === 5 || (c.pack > 0 && c.code.endsWith("A"))) desired.set(slot(c), c);
    } else if (c.role === "promo") desired.set(slot(c), c);
  }
  return desired;
}

export function configure(s: Decks, next: Config) {
  s.config = next;
  const desired = desiredCards(next);
  for (const [key, c] of desired) {
    const version = byId.get(s.evolved[key]);
    if (c.pack > 0 && version && included(version, next)) desired.set(key, version);
  }
  for (const id of active(s)) {
    const c = byId.get(id)!;
    if (isSecret(c)) {
      if (!included(c, next)) remove(s, id);
      continue;
    }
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

const huntLogLimit = 100;

export function latestDrawIndex(rows: Decks["recent"], track: Decks["selected"]) {
  return rows.findIndex((row) => row.source === track);
}

export function latestDraw(rows: Decks["recent"], track: Decks["selected"]) {
  const index = latestDrawIndex(rows, track);
  return index < 0 ? undefined : rows[index];
}

export function current(s: Decks) {
  if (s.selected && s.staged?.[s.selected]) return undefined;
  if (s.links.length) return s.links.at(-1);
  const latest = latestDraw(s.recent, s.selected);
  return latest?.returned ? undefined : latest;
}
export function drawCard(s: Decks) {
  if (!s.selected) return false;
  const id = s.piles[s.selected][0];
  if (!id || !discardCard(s, id)) return false;
  (s.staged ??= {})[s.selected] = id;
  s.recent.unshift({ id, source: s.selected, face: "back", drawnAt: Date.now() });
  if (s.recent.length > huntLogLimit) s.recent.splice(oldestRemovableDraw(s.recent), 1);
  s.links = [];
  return true;
}

// The latest draw of each deck also backs its reader.
export function oldestRemovableDraw(rows: Decks["recent"]) {
  const latest = new Set(tracks.map((t) => latestDraw(rows, t)));
  return rows.findLastIndex((row) => !latest.has(row));
}

export function revealCard(s: Decks, row = latestDraw(s.recent, s.selected)) {
  if (!s.selected || !s.staged) return false;
  if (!row || row.id !== s.staged[s.selected]) return false;
  delete s.staged[s.selected];
  row.face = "front";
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
export function addEvent(s: Decks, c: Card, target: Track) {
  if (s.archived.includes(c.id) || !included(c, s.config) || active(s).includes(c.id)) return;
  insert(s.piles[target], c.id);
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
  insert(s.piles[target], id);
  return true;
}

export function discardCard(s: Decks, id: string) {
  if (cardStatus(s, id) !== "In deck") return false;
  const card = byId.get(id)!;
  const source = destination(card, s);
  remove(s, id);
  // Remember the source only when it differs from the printed deck.
  if (source && source !== card.track) (s.discardTracks ??= {})[id] = source;
  s.used.push(id);
  return true;
}

export function shuffleDiscardedCard(s: Decks, id: string, target: Track) {
  if (cardStatus(s, id) !== "Discarded") return false;
  remove(s, id);
  insert(s.piles[target], id);
  return true;
}

const sharedPromos = new Set(huntOptions.map(({ card }) => card.id));

export function deckPromos(promos: string[]) {
  return promos.filter((id) => !sharedPromos.has(id));
}

// Project the shared preferences onto each snapshot without reshuffling the settlement or its undo history.
export function withHuntPromos(s: Decks, enabled: string[]) {
  if (huntOptions.every(({ card }) => s.config.promos.includes(card.id) === enabled.includes(card.id))) return s;
  const next = structuredClone(s);
  next.config.promos = [...deckPromos(s.config.promos), ...enabled.filter((id) => sharedPromos.has(id))];
  const before = desiredCards(s.config);
  const after = desiredCards(next.config);
  for (const { card } of huntOptions) {
    const from = before.get(slot(card))!.id;
    const to = after.get(slot(card))!.id;
    if (from === to) continue;
    for (const list of [...Object.values(next.piles), next.used, next.archived]) {
      const index = list.indexOf(from);
      if (index >= 0) list[index] = to;
    }
    if (next.staged) {
      for (const track of tracks) if (next.staged[track] === from) next.staged[track] = to;
    }
    for (const frame of [...next.recent, ...next.links]) if (frame.id === from) frame.id = to;
  }
  return next;
}
