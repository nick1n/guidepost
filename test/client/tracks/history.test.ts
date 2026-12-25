import { Schema } from "effect";
import { reveal } from "./reveal.ts";
import { expect, it } from "vitest";
import { current, emptyConfig, fresh, saveSchema, withHuntPromos, type Save } from "#lib/kdm/tracks/decks.ts";
import { remember, undoDeck, undoIndex } from "#lib/kdm/tracks/history.ts";
import { draw, reshuffle, turnCard } from "#lib/kdm/tracks/outcomes.ts";
import { tracks, type Track } from "#lib/kdm/tracks/cards.ts";

function start(): Save {
  return { version: 1, revision: 0, name: "", current: fresh(emptyConfig()), undo: [] };
}

function deal(save: Save, track: Track) {
  save.current.selected = track;
  const before = structuredClone(save.current);
  expect(draw(save.current)).toBe(true);
  save.undo = remember(save.undo, before, save.current);
  expect(reveal(save.current)).toBe(true);
}

it("returns no result for an out-of-range undo index", () => {
  const save = start();
  deal(save, "trail");
  expect(undoDeck(save, save.undo.length)).toBeUndefined();
});

it("restores a full Hunt log when the next draw is undone", () => {
  const save = start();
  for (let i = 0; i < 100; i++) {
    const track = tracks[i % tracks.length];
    if (!save.current.piles[track].length) reshuffle(save.current, track);
    deal(save, track);
  }
  const before = structuredClone(save.current);
  deal(save, "trail");
  expect(Object.keys(save.undo.at(-1)!.piles)).toEqual(["trail"]);
  expect(undoDeck(save)!.current.recent).toEqual(before.recent);
  deal(save, "unknown");
  save.current.selected = "trail";
  const restored = undoDeck(save)!;
  expect(restored.current.recent).toEqual([save.current.recent[0], ...before.recent.slice(0, 99)]);
  restored.current.selected = "unknown";
  expect(undoDeck(restored)!.current.recent).toEqual(before.recent);
});

it("restores the previous reader when a later deck also overflowed the Hunt log", () => {
  const save = start();
  deal(save, "path");
  const original = save.current.recent[0];
  for (let i = 0; i < 99; i++) {
    if (!save.current.piles.trail.length) shuffleDeck(save, "trail");
    deal(save, "trail");
  }
  const full = [...save.current.recent];
  deal(save, "path");
  deal(save, "unknown");
  save.current.selected = "path";
  const restored = undoDeck(save)!;
  expect(current(restored.current)).toEqual(original);
  expect(restored.current.recent).toEqual([save.current.recent[0], ...full.slice(0, 98), original]);
  restored.current.selected = "unknown";
  expect(undoDeck(restored)!.current.recent).toEqual(full);
});

it("restores the correct log row after later draws expire from another deck's undo history", () => {
  const save = start();
  for (let i = 0; i < 100; i++) {
    if (!save.current.piles.trail.length) shuffleDeck(save, "trail");
    deal(save, "trail");
  }
  const full = [...save.current.recent];
  deal(save, "path");
  for (let i = 0; i < 31; i++) deal(save, "unknown");
  const later = save.current.recent.slice(0, 31);
  save.current.selected = "path";
  const restored = undoDeck(save)!;
  expect(restored.current.recent).toEqual([...later, ...full.slice(0, 69)]);
  restored.current.selected = "unknown";
  let next = restored;
  for (let i = 0; i < 30; i++) next = undoDeck(next)!;
  expect(undoDeck(next)).toBeUndefined();
  expect(next.current.recent).toEqual([later.at(-1), ...full.slice(0, 99)]);
});

it("keeps an inactive reader across reload without retaining an unlimited draw log", () => {
  const save = start();
  deal(save, "path");
  const original = save.current.recent[0];
  deal(save, "path");
  for (let i = 0; i < 300; i++) {
    if (!save.current.piles.trail.length) shuffleDeck(save, "trail");
    deal(save, "trail");
  }
  save.current.selected = "path";
  const loaded = Schema.decodeUnknownSync(saveSchema)(structuredClone(save)) as Save;
  expect(loaded.current.overflow!.length).toBeLessThanOrEqual(91);
  const restored = undoDeck(loaded)!;
  expect(restored.current.recent).toHaveLength(100);
  expect(current(restored.current)).toEqual(original);
  expect(restored.current.recent.at(-1)).toEqual(original);
});

it("copies only the affected event and staged selection on a flip", () => {
  const save = start();
  deal(save, "trail");
  const state = save.current;
  state.selected = "path";
  expect(draw(state)).toBe(true);
  const revealed = turnCard(state, "front")!;
  expect(revealed.piles).toBe(state.piles);
  expect(revealed.used).toBe(state.used);
  expect(revealed.recent[1]).toBe(state.recent[1]);
  expect(revealed.recent[0].face).toBe("front");
  expect(state.recent[0].face).toBe("back");
  expect(state.staged?.path).toBe(state.recent[0].id);
  expect(revealed.staged?.path).toBeUndefined();
  revealed.links = [{ ...revealed.recent[1] }];
  revealed.pending = revealed.links[0].id;
  const hidden = turnCard(revealed, "back")!;
  expect(hidden.recent).toBe(revealed.recent);
  expect(hidden.pending).toBe("");
  expect(hidden.links[0].face).toBe("back");
  expect(revealed.links[0].face).toBe("front");
});

it("undoes a draw using the current Hunt promo preference", () => {
  const save = start();
  save.current.piles.trail = ["38"];
  deal(save, "trail");
  save.current = withHuntPromos(save.current, ["38/ce"]);
  const restored = undoDeck(save)!;
  expect(restored.current.used).toEqual([]);
  expect(restored.current.piles.trail).toEqual(["38/ce"]);
});

it("undoes interleaved draws in any deck order without resurrecting another deck's cards", () => {
  let save = start();
  const initial = structuredClone(save.current.piles);
  for (const track of tracks) deal(save, track);
  for (const track of tracks) deal(save, track);
  for (const track of ["trail", "path", "unknown", "path", "unknown", "trail"] as const) {
    save.current.selected = track;
    const previous = save.current;
    const removed = previous.recent.find((row) => row.source === track)!.id;
    save = undoDeck(save)!;
    expect(save.current.selected).toBe(track);
    expect(save.current.used).toEqual(previous.used.filter((id) => id !== removed));
    expect(save.current.recent).toEqual(previous.recent.filter((row) => row.id !== removed));
    expect(save.current.piles).toEqual({ ...previous.piles, [track]: [removed, ...previous.piles[track]] });
  }
  expect(save.current.piles).toEqual(initial);
  expect(undoDeck(save)).toBeUndefined();
});

function shuffleDeck(save: Save, track: Track) {
  const before = structuredClone(save.current);
  expect(reshuffle(save.current, track)).toBe(true);
  save.undo = remember(save.undo, before, save.current, track);
}

it("keeps discard order when undoing an earlier draw before a later shuffle", () => {
  const save = start();
  for (const track of tracks) deal(save, track);
  const expected = save.current.used.slice(1);
  shuffleDeck(save, tracks[1]);
  save.current.selected = tracks[0];
  const next = undoDeck(save)!;
  next.current.selected = tracks[1];
  expect(undoDeck(next)!.current.used).toEqual(expected);
});

it("restores interleaved discards when shuffles are undone out of order", () => {
  let save = start();
  for (let i = 0; i < 2; i++) for (const track of tracks) deal(save, track);
  const expected = [...save.current.used];
  for (const track of tracks) shuffleDeck(save, track);
  for (const track of tracks) {
    save.current.selected = track;
    save = undoDeck(save)!;
  }
  expect(save.current.used).toEqual(expected);
});

it.each(tracks)("keeps discard order when a later %s shuffle expires", (expired) => {
  const save = start();
  const remaining = tracks.filter((track) => track !== expired);
  const expected: string[] = [];
  for (let i = 0; i < 2; i++) {
    for (const track of tracks) {
      deal(save, track);
      if (track !== expired) expected.push(save.current.recent[0].id);
    }
  }
  for (const track of remaining) shuffleDeck(save, track);
  for (let i = 0; i < 31; i++) shuffleDeck(save, expired);
  for (const order of [remaining, remaining.toReversed()]) {
    let restored = structuredClone(save);
    for (const track of order) {
      restored.current.selected = track;
      restored = undoDeck(restored)!;
    }
    expect(restored.current.used).toEqual(expected);
  }
});

it("keeps the shuffle limit local to the deck shuffled from the landing page", () => {
  const save = start();
  deal(save, "unknown");
  for (let i = 0; i < 32; i++) shuffleDeck(save, "path");
  expect(save.undo).toHaveLength(31);
  const result = undoDeck(save)!;
  expect(result.current.piles.path).toEqual(save.current.piles.path);
  expect(result.current.used).toEqual([]);
  expect(undoIndex(result)).toBe(-1);
});

it("keeps the Hunt log chronological after an older draw in another deck was undone", () => {
  const save = start();
  deal(save, "unknown");
  deal(save, "trail");
  deal(save, "path");
  deal(save, "trail");
  save.current.selected = "unknown";
  const next = undoDeck(save)!;
  next.current.selected = "trail";
  expect(undoDeck(next)!.current.recent.map((row) => row.source)).toEqual(["path", "trail"]);
});

it("undoes a face-down draw without removing the previous revealed event", () => {
  const save = start();
  deal(save, "trail");
  const before = structuredClone(save.current);
  expect(draw(save.current)).toBe(true);
  save.undo = remember(save.undo, before, save.current);
  deal(save, "path");
  save.current.selected = "trail";
  const restored = undoDeck(save)!;
  expect(restored.current.staged?.trail).toBeUndefined();
  expect(restored.current.recent).toEqual([save.current.recent[0], ...before.recent]);
  expect(restored.current.piles.trail).toEqual(before.piles.trail);
});

it("keeps the original draw order and times when cards are revealed out of order", () => {
  const { current } = start();
  current.selected = "trail";
  expect(draw(current)).toBe(true);
  current.selected = "path";
  expect(draw(current)).toBe(true);
  const log = structuredClone(current.recent);
  expect(log.map((row) => row.source)).toEqual(["path", "trail"]);
  current.selected = "trail";
  expect(reveal(current)).toBe(true);
  expect(current.recent).toEqual([log[0], { ...log[1], face: "front" }]);
});

it("keeps a face-down card playable while another deck fills the Hunt log", () => {
  const { current } = start();
  current.selected = "trail";
  expect(draw(current)).toBe(true);
  const first = current.recent[0];
  current.selected = "path";
  for (let i = 0; i < 101; i++) {
    if (!current.piles.path.length) expect(reshuffle(current, "path")).toBe(true);
    expect(draw(current)).toBe(true);
  }
  expect(current.recent).toHaveLength(100);
  current.selected = "trail";
  expect(reveal(current)).toBe(true);
  expect(current.recent.at(-1)).toEqual({ ...first, face: "front" });
});

it("restores shared settings only after later deck actions have been reversed", () => {
  const save = start();
  const before = structuredClone(save.current);
  save.current.config.pack3 = true;
  save.undo = remember([], before, save.current, null);
  deal(save, "path");
  save.current.selected = "unknown";
  expect(undoDeck(save)).toBeUndefined();
  save.current.selected = "path";
  const restored = undoDeck(save)!;
  expect(undoDeck(restored)!.current.config).toEqual(before.config);
});

it("keeps a multi-deck outcome atomic until dependent draws have been undone", () => {
  const save = start();
  save.current.selected = "path";
  const before = structuredClone(save.current);
  save.current.piles.trail.reverse();
  save.current.notes["06A"] = "Recorded";
  save.undo = remember([], before, save.current);
  deal(save, "trail");
  save.current.selected = "path";
  expect(undoDeck(save)).toBeUndefined();
  save.current.selected = "trail";
  const restored = undoDeck(save)!;
  expect(undoIndex(restored)).toBe(-1);
  restored.current.selected = "path";
  const result = undoDeck(restored)!;
  expect(result.current.notes).toEqual({});
  expect(result.current.piles).toEqual(before.piles);
});

it("blocks independent deck undos that would overwrite a later shared record", () => {
  const save = start();
  for (const track of ["path", "trail"] as const) {
    save.current.selected = track;
    const before = structuredClone(save.current);
    save.current.pickaxe = !before.pickaxe;
    save.undo = remember(save.undo, before, save.current);
  }
  save.current.selected = "path";
  expect(undoDeck(save)).toBeUndefined();
  save.current.selected = "trail";
  const next = undoDeck(save)!;
  expect(next.current.pickaxe).toBe(true);
  next.current.selected = "path";
  expect(undoDeck(next)!.current.pickaxe).toBe(false);
});
