import { deckCounts, tracks, type Track } from "./cards.ts";
import type { Decks } from "./decks.ts";

export const undoLimit = 30;
const huntLogLimit = 100;

export function latestDrawIndex(rows: Decks["recent"], track: Decks["selected"]) {
  return rows.findIndex((row) => row.source === track);
}

export function latestDraw(rows: Decks["recent"], track: Decks["selected"]) {
  const index = latestDrawIndex(rows, track);
  return index < 0 ? undefined : rows[index];
}

export function logDraw(s: Decks, id: string, source: Track) {
  s.recent.unshift({ id, source, face: "back", drawnAt: Date.now() });
  if (s.recent.length > huntLogLimit) trimLog(s);
}

// Overflow belongs to the log, since another deck can still undo after this draw expires.
// Each index counts visible rows newer than the hidden row, even when timestamps tie.
function trimLog(s: Decks) {
  const latest = new Set(tracks.map((t) => latestDraw(s.recent, t)));
  const index = s.recent.findLastIndex((row) => !latest.has(row));
  const [row] = s.recent.splice(index, 1);
  const overflow = (s.overflow ??= []);
  let at = 0;
  while (at < overflow.length && overflow[at].index < index) {
    overflow[at].index++;
    at++;
  }
  overflow.splice(at, 0, { row, index });

  // Keep enough rows to refill the log and recover each deck's previous readers.
  const refill = undoLimit * tracks.length;
  if (overflow.length <= refill) return;
  const counts = deckCounts(() => 0);
  s.overflow = overflow.filter(({ row }, i) => {
    counts[row.source]++;
    return i < refill || counts[row.source] <= undoLimit;
  });
}

export function undoDraw(s: Decks, track: Track) {
  const index = latestDrawIndex(s.recent, track);
  if (index < 0) return;
  s.recent.splice(index, 1);
  const overflow = s.overflow;
  if (!overflow?.length) return;
  // A previously protected reader takes priority over the newest hidden row.
  const previous = latestDraw(s.recent, track) ? 0 : overflow.findIndex((item) => item.row.source === track);
  const at = Math.max(0, previous);
  for (const item of overflow) if (item.index > index) item.index--;
  const [item] = overflow.splice(at, 1);
  s.recent.splice(item.index, 0, item.row);
  for (let i = at; i < overflow.length; i++) overflow[i].index++;
  if (!overflow.length) delete s.overflow;
}
