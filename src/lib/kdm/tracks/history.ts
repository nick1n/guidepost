import { Equal } from "effect";
import { byId, tracks, type Track } from "./cards.ts";
import { destination, latestDraw, latestDrawIndex, prependDraw, sharedFields, withHuntPromos, type Decks, type Save } from "./decks.ts";

const undoLimit = 30;
type Entry = Save["undo"][number];

function discardSource(state: Decks, id: string) {
  return destination(byId.get(id)!, state);
}

// The selected deck owns the action. Also lock any other piles and shared records it changed.
export function remember(history: Save["undo"], before: Decks, after: Decks, owner = before.selected) {
  const entry: Entry = {
    selected: owner,
    piles: {},
    recent: [],
    links: owner === before.selected ? before.links : [],
    pending: before.pending,
  };
  if (before.config.promos.length) entry.promos = before.config.promos;
  if (owner && after.staged?.[owner] && after.staged[owner] !== before.staged?.[owner]) {
    entry.draw = true;
    if (after.recent.length === before.recent.length) {
      const evicted = prependDraw([...before.recent], after.recent[0]);
      if (evicted) entry.evicted = evicted;
    }
  }
  const changed = recordDeckChanges(entry, before, after);
  if (owner) {
    changed.delete(owner);
    if (changed.size) entry.affected = [...changed];
  }
  for (const t of tracks) {
    if (!touches(entry, t)) continue;
    if (before.staged?.[t]) (entry.staged ??= {})[t] = before.staged[t];
    if (entry.draw) continue;
    const latest = latestDraw(before.recent, t);
    if (latest) entry.recent.push(latest);
  }
  for (const key of sharedFields) {
    if (!Equal.equals(before[key], after[key])) Object.assign(entry, { [key]: before[key] });
  }
  return trimHistory([...history, entry], owner);
}

function recordDeckChanges(entry: Entry, before: Decks, after: Decks) {
  const changed = new Set<Track>();
  for (const t of tracks) {
    if (!Equal.equals(before.piles[t], after.piles[t])) {
      entry.piles[t] = before.piles[t];
      changed.add(t);
    }
  }
  const oldUsed = new Set(before.used);
  const newUsed = new Set(after.used);
  for (const id of newUsed) {
    if (oldUsed.has(id)) continue;
    (entry.added ??= []).push(id);
    const source = discardSource(after, id);
    if (source) changed.add(source);
  }
  before.used.forEach((id, index) => {
    if (newUsed.has(id)) return;
    const source = discardSource(before, id);
    if (source) changed.add(source);
    const override = before.discardTracks?.[id];
    (entry.removed ??= []).push(override ? { id, index, source: override } : { id, index });
  });
  return changed;
}

function trimHistory(undo: Entry[], owner: Decks["selected"]) {
  let count = 0;
  const oldest = undo.findLastIndex((step) => step.selected === owner && ++count > undoLimit);
  if (oldest < 0) return undo;
  // Once an action expires, earlier steps that depend on reversing it must expire too.
  const expired = undo.splice(oldest, 1);
  for (let i = oldest - 1; i >= 0; i--) {
    if (expired.some((step) => overlaps(undo[i], step))) expired.push(...undo.splice(i, 1));
  }
  return undo;
}

function touches(entry: Entry, track: Track) {
  return !entry.selected || entry.selected === track || entry.affected?.includes(track);
}

function overlaps(a: Entry, b: Entry) {
  return tracks.some((t) => touches(a, t) && touches(b, t)) || sharedFields.some((key) => key in a && key in b);
}

export function undoIndex({ current, undo }: Save) {
  const track = current.selected;
  if (!track) return -1;
  const index = undo.findLastIndex((step) => touches(step, track));
  if (index < 0) return -1;
  const step = undo[index];
  if (step.selected && step.selected !== track) return -1;
  const blocked = undo.some((later, i) => i > index && overlaps(step, later));
  return blocked ? -1 : index;
}

export function undoDeck(save: Save): Save | undefined {
  const index = undoIndex(save);
  if (index < 0) return;
  const entry = save.undo[index];
  const undo = save.undo.toSpliced(index, 1);
  const current = structuredClone(withHuntPromos(save.current, entry.config?.promos ?? entry.promos ?? []));
  const restored = tracks.filter((t) => touches(entry, t));
  for (const t of restored) {
    if (entry.piles[t]) current.piles[t] = entry.piles[t];
    if (entry.staged?.[t]) (current.staged ??= {})[t] = entry.staged[t];
    else if (current.staged) delete current.staged[t];
  }
  restoreDiscards(current, entry, undo, index);
  restoreDraws(current, entry, restored, undo, index);
  current.links = entry.links;
  current.pending = entry.pending;
  for (const key of sharedFields) if (key in entry) Object.assign(current, { [key]: entry[key] });
  return { ...save, current: withHuntPromos(current, save.current.config.promos), undo };
}

function restoreDiscards(current: Decks, entry: Entry, undo: Entry[], index: number) {
  if (!entry.added && !entry.removed) return;

  type Removal = NonNullable<Entry["removed"]>[number];
  // Keep the later shuffles' gaps in place until the original order is restored.
  let order: (string | Removal)[] = current.used;
  const gaps: Removal[] = [];
  for (let i = undo.length - 1; i >= index; i--) {
    const removed = undo[i].removed;
    if (!removed) continue;
    if (order === current.used) order = [...current.used];
    const copies = removed.map((gap) => ({ ...gap }));
    undo[i] = { ...undo[i], removed: copies };
    for (const gap of copies) {
      order.splice(gap.index, 0, gap);
      gaps.push(gap);
    }
  }
  for (const id of entry.added ?? []) {
    if (current.discardTracks) delete current.discardTracks[id];
    const at = order.indexOf(id);
    if (at >= 0) order.splice(at, 1);
  }
  for (const { id, index, source } of entry.removed ?? []) {
    order.splice(index, 0, id);
    if (source) (current.discardTracks ??= {})[id] = source;
  }

  // Closing gaps in reverse insertion order gives each shuffle its new positions.
  for (const gap of gaps.reverse()) {
    gap.index = order.indexOf(gap);
    order.splice(gap.index, 1);
  }
  if (gaps.length) current.used = order.filter((item) => typeof item === "string");
}

function restoreDraws(current: Decks, entry: Entry, restored: Track[], undo: Entry[], index: number) {
  if (entry.draw && entry.selected) {
    undoDraw(current.recent, entry, undo, index);
    return;
  }
  for (const t of restored) {
    const row = latestDrawIndex(current.recent, t);
    const previous = latestDraw(entry.recent, t);
    if (row >= 0 && previous) current.recent[row] = previous;
  }
}

function undoDraw(rows: Decks["recent"], entry: Entry, undo: Entry[], index: number) {
  // Rewind later draws and replay them with the previous reader protected.
  const later: { index: number; event: Decks["recent"][number] }[] = [];
  for (let i = undo.length - 1; i >= index; i--) {
    const step = undo[i];
    if (!step.evicted) continue;
    later.push({ index: i, event: rows.shift()! });
    rows.splice(step.evicted.index, 0, step.evicted.row);
  }
  const row = latestDrawIndex(rows, entry.selected);
  if (row >= 0) rows.splice(row, 1);
  if (entry.evicted) rows.splice(entry.evicted.index, 0, entry.evicted.row);
  for (const { index: i, event } of later.reverse()) {
    const step = { ...undo[i] };
    const evicted = prependDraw(rows, event);
    if (evicted) step.evicted = evicted;
    else delete step.evicted;
    undo[i] = step;
  }
}
