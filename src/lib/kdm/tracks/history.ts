import { Equal } from "effect";
import { byId, tracks, type Track } from "./cards.ts";
import { latestDraw, latestDrawIndex, undoDraw, undoLimit } from "./hunt-log.ts";
import { destination, sharedFields, applyHuntPromos, type Decks, type Save } from "./decks.ts";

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
  if (Equal.equals(before.used, after.used)) return changed;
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
  for (let i = undo.length - 1; i >= 0; i--) {
    if (undo[i].selected !== owner) continue;
    count++;
    if (count > undoLimit) {
      expireHistory(undo, i);
      break;
    }
  }
  return undo;
}

function expireHistory(undo: Entry[], index: number) {
  const expired = undo.splice(index, 1);
  const permanent = expired[0].removed?.map((gap) => gap.index) ?? [];
  for (let i = index - 1; i >= 0; i--) {
    const step = undo[i];
    const dependent = expired.some((later) => overlaps(step, later));
    if (step.removed && permanent.length) {
      const removed = step.removed.map((gap) => ({ ...gap, index: restorePosition(gap.index, permanent) }));
      if (!dependent) undo[i] = { ...step, removed };
    }
    if (!dependent) continue;
    expired.push(...undo.splice(i, 1));
    for (const gap of step.removed ?? []) permanent.push(gap.index);
  }
}

// Earlier removals shift this card left. Later ones shift right as we walk back
// through the shuffle and put this card into its original slot.
function restorePosition(index: number, permanent: number[]) {
  let position = index;
  for (let i = 0; i < permanent.length; i++) {
    if (permanent[i] < index) position--;
    else permanent[i]++;
  }
  return position;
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

export function undoDeck(save: Save, index = undoIndex(save)): Save | undefined {
  const step = save.undo[index];
  if (!step) return;
  const { current, entry } = structuredClone({ current: save.current, entry: step });
  const undo = save.undo.toSpliced(index, 1);
  applyHuntPromos(current, entry.config?.promos ?? entry.promos ?? []);
  const restored = tracks.filter((t) => touches(entry, t));
  for (const t of restored) {
    if (entry.piles[t]) current.piles[t] = entry.piles[t];
    if (entry.staged?.[t]) (current.staged ??= {})[t] = entry.staged[t];
    else if (current.staged) delete current.staged[t];
  }
  restoreDiscards(current, entry, undo, index);
  restoreDraws(current, entry, restored);
  current.links = entry.links;
  current.pending = entry.pending;
  for (const key of sharedFields) if (key in entry) Object.assign(current, { [key]: entry[key] });
  applyHuntPromos(current, save.current.config.promos);
  return { ...save, current, undo };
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

function restoreDraws(current: Decks, entry: Entry, restored: Track[]) {
  if (entry.draw && entry.selected) {
    undoDraw(current, entry.selected);
    return;
  }
  for (const t of restored) {
    const row = latestDrawIndex(current.recent, t);
    const previous = latestDraw(entry.recent, t);
    if (row >= 0 && previous) current.recent[row] = previous;
  }
}
