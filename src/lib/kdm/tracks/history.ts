import { Equal } from "effect";
import { byId, tracks, type Track } from "./cards.ts";
import {
  destination,
  latestDraw,
  latestDrawIndex,
  oldestRemovableDraw,
  sharedFields,
  withHuntPromos,
  type Decks,
  type Save,
} from "./decks.ts";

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
      const index = oldestRemovableDraw([after.recent[0], ...before.recent]) - 1;
      entry.evicted = { index, row: before.recent[index] };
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
  // Temporarily mark the gaps left by later shuffles. New discards always append.
  type Removal = NonNullable<Entry["removed"]>[number];
  let order: (string | Removal)[] = [...current.used];
  for (let i = undo.length - 1; i >= index; i--) {
    for (const gap of undo[i].removed ?? []) order.splice(gap.index, 0, gap);
  }

  if (entry.added) {
    const added = new Set(entry.added);
    order = order.filter((item) => typeof item !== "string" || !added.has(item));
    if (current.discardTracks) for (const id of added) delete current.discardTracks[id];
  }
  for (const { id, index, source } of entry.removed ?? []) {
    order.splice(index, 0, id);
    if (source) (current.discardTracks ??= {})[id] = source;
  }

  // Close the gaps in action order and save their corrected positions for future undos.
  for (let i = index; i < undo.length; i++) {
    const later = undo[i];
    if (!later.removed) continue;
    const removed = later.removed.map((gap) => ({ ...gap, index: order.indexOf(gap) }));
    for (let j = removed.length - 1; j >= 0; j--) order.splice(removed[j].index, 1);
    undo[i] = { ...later, removed };
  }
  current.used = order.filter((item) => typeof item === "string");
}

function restoreDraws(current: Decks, entry: Entry, restored: Track[], undo: Entry[], index: number) {
  // Draws prepend one row. Other actions only edit the latest event for a deck.
  for (const t of restored) {
    const row = latestDrawIndex(current.recent, t);
    if (row < 0) continue;
    if (entry.draw && entry.selected === t) {
      current.recent.splice(row, 1);
    } else {
      const previous = latestDraw(entry.recent, t);
      if (previous) current.recent[row] = previous;
    }
  }
  // Undoing an older draw frees space for the most recently evicted row.
  if (entry.draw) {
    let evicted = entry.evicted;
    for (let i = index; i < undo.length; i++) {
      const later = undo[i];
      if (!later.draw) continue;
      if (!evicted && !later.evicted) continue;
      const updated = { ...later };
      if (evicted) updated.evicted = evicted;
      else delete updated.evicted;
      undo[i] = updated;
      evicted = later.evicted;
    }
    if (evicted) current.recent.splice(evicted.index, 0, evicted.row);
  }
}
