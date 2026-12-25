import { byId, tracks, type Track } from "./cards.ts";
import { destination, sharedFields, withHuntPromos, type Decks, type Save } from "./decks.ts";

type Entry = Save["undo"][number];

function discarded(state: Decks, track: Track) {
  return state.used.filter((id) => destination(byId.get(id)!, state) === track);
}

// The selected deck owns the action. Also lock any other piles and shared records it changed.
export function remember(history: Save["undo"], before: Decks, after: Decks, owner = before.selected) {
  const entry: Entry = { ...before, selected: owner };
  if (owner !== before.selected) entry.links = [];
  if (owner && after.staged?.[owner] && after.staged[owner] !== before.staged?.[owner]) entry.draw = true;
  const affected = tracks.filter(
    (t) =>
      t !== owner &&
      (!owner || String(before.piles[t]) !== String(after.piles[t]) || String(discarded(before, t)) !== String(discarded(after, t))),
  );
  const fields = sharedFields.filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
  if (affected.length) entry.affected = affected;
  if (fields.length) entry.fields = fields;
  const undo = [...history, entry];
  const oldest = history.findIndex((step) => step.selected === owner);
  if (oldest < 0 || history.filter((step) => step.selected === owner).length < 30) return undo;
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
  return tracks.some((t) => touches(a, t) && touches(b, t)) || a.fields?.some((key) => b.fields?.includes(key));
}

export function undoIndex({ current, undo }: Save) {
  const track = current.selected;
  if (!track) return -1;
  const index = undo.findLastIndex((step) => touches(step, track));
  if (index < 0) return -1;
  const step = undo[index];
  if (step.selected && step.selected !== track) return -1;
  const blocked = undo.slice(index + 1).some((later) => overlaps(step, later));
  return blocked ? -1 : index;
}

export function undoDeck(save: Save): Save | undefined {
  const index = undoIndex(save);
  if (index < 0) return;
  const entry = save.undo[index];
  const before = withHuntPromos(entry, save.current.config.promos);
  const undo = save.undo.toSpliced(index, 1);
  const current = structuredClone(save.current);
  const restored = tracks.filter((t) => touches(entry, t));
  for (const t of restored) {
    current.piles[t] = before.piles[t];
    if (before.staged?.[t]) (current.staged ??= {})[t] = before.staged[t];
    else if (current.staged) delete current.staged[t];
  }
  const removed = new Set(restored.flatMap((t) => discarded(save.current, t)));
  const returning = new Set(restored.flatMap((t) => discarded(before, t)));
  const kept = current.used.filter((id) => !removed.has(id));
  current.used = [...before.used.filter((id) => returning.has(id) || kept.includes(id)), ...kept.filter((id) => !before.used.includes(id))];
  for (const id of removed) if (current.discardTracks) delete current.discardTracks[id];
  for (const id of returning) {
    const source = before.discardTracks?.[id];
    if (source) (current.discardTracks ??= {})[id] = source;
  }
  // Draws prepend one row. Other actions only edit the latest event for a deck.
  for (const t of restored) {
    const row = current.recent.findIndex((event) => event.source === t);
    if (row < 0) continue;
    if (entry.draw && entry.selected === t) {
      current.recent.splice(row, 1);
    } else {
      const previous = before.recent.find((event) => event.source === t);
      if (previous) current.recent[row] = previous;
    }
  }
  current.links = before.links;
  current.pending = before.pending;
  for (const key of entry.fields ?? []) Object.assign(current, { [key]: before[key] });
  return { ...save, current, undo };
}
