import { reveal } from "./reveal.ts";
import { remember, undoDeck } from "#lib/kdm/tracks/history.ts";
import "fake-indexeddb/auto";
import Dexie from "dexie";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { DatabaseInvalidated } from "#lib/app/database/errors.ts";
import {
  withHuntPromos,
  active,
  archive,
  configure,
  current,
  cardStatus,
  discardCard,
  shuffleDiscardedCard,
  addEvent,
  destination,
  emptyConfig,
  evolve,
  fresh,
  restoreArchived,
  sameConfig,
  type Save,
} from "#lib/kdm/tracks/decks.ts";
import { byId, cards, enabledPromos, included, readerCard, tracks } from "#lib/kdm/tracks/cards.ts";
import settings from "#lib/kdm/tracks/data/packs.json";
import { packBoxes, sheetLayout } from "#lib/kdm/tracks/export/sheet-layout.ts";
import {
  draw,
  pendingEvent,
  reshuffle,
  needsOutcome,
  outcomes,
  removeRecord,
  saveRecord,
  finishOutcome,
  resolveTimeLapse,
} from "#lib/kdm/tracks/outcomes.ts";
import { settlement } from "#lib/kdm/tracks/dexie-store.ts";
import { databaseFixture } from "../fixtures/database.ts";

const database = databaseFixture();

function drawAndReveal(state: Parameters<typeof draw>[0]) {
  return draw(state) && reveal(state);
}

it("covers each optional pack and its events once in settings and on the tracker", () => {
  const optional = cards.filter((card) => card.pack !== 0);
  const packIds = [...new Set(optional.map((card) => card.pack))].sort();
  expect(settings.packs.map(({ id }) => id)).toEqual(packIds);
  expect(sheetLayout.packs.columns.map(({ pack }) => pack)).toEqual(packIds);
  expect(packBoxes.map(({ id }) => id).sort()).toEqual(optional.map(({ id }) => id).sort());
});

it("maps every tracker event box to a known card except the archived pickaxe", () => {
  const { rows, rowsPerPage } = sheetLayout.eventGrid;
  for (let event = 1; event <= rowsPerPage * 2; event++) {
    const ids = rows[event] ?? [String(event).padStart(2, "0")];
    const markers = ids.filter((id) => !byId.has(id));
    expect(markers, `Tracker row ${event}`).toEqual(event === 20 ? ["pickaxe"] : []);
  }
});

it("links pillar and promo options to existing cards or requirements", () => {
  const requirements = new Set(cards.flatMap((card) => card.requires ?? []));
  for (const option of [...settings.pillars, ...settings.promos]) {
    if (option.key === "promos") expect(byId.get(option.id)?.role, option.id).toBe("promo");
    else if ("card" in option && typeof option.card === "string") expect(byId.has(option.card), option.card).toBe(true);
    else expect(requirements.has(option.id), option.id).toBe(true);
  }
});

it("gives every replacement record a single valid destination", () => {
  for (const card of cards.filter((card) => card.record?.replace)) {
    expect(card.targets, card.id).toHaveLength(1);
    expect(byId.has(card.targets![0]), card.id).toBe(true);
  }
});

it("compares deck settings by field while preserving selection order", () => {
  const config = { ...emptyConfig(), pack5: true, extras: ["arc", "scout"] };
  const { extras, ...packsAndContent } = config;
  expect(sameConfig(config, { extras: [...extras], ...packsAndContent })).toBe(true);
  expect(sameConfig(config, { ...config, extras: ["scout", "arc"] })).toBe(false);
  expect(sameConfig(config, { ...config, extras: ["arc", "scout", "scout"] })).toBe(false);
  expect(sameConfig(config, { ...config, pack5: false })).toBe(false);
});

it("builds one copy of each active event and draws from the selected track only", () => {
  const state = fresh(emptyConfig());
  expect(active(state)).toContain("02");
  expect(active(state)).not.toContain("02A");
  expect(active(state)).not.toContain("02B");
  expect(active(state)).not.toContain("86A");
  expect(new Set(active(state)).size).toBe(active(state).length);
  expect(draw(state)).toBe(false);

  state.selected = "trail";
  const {
    trail: [top, ...remaining],
    path,
    unknown,
  } = structuredClone(state.piles);
  expect(drawAndReveal(state)).toBe(true);
  expect(state.piles).toEqual({ trail: remaining, path, unknown });
  expect(state.used).toEqual([top]);
  expect(current(state)).toMatchObject({ id: top, source: "trail", face: "front", drawnAt: expect.any(Number) });

  state.selected = "path";
  expect(current(state)).toBeUndefined();
  expect(drawAndReveal(state)).toBe(true);
  expect(current(state)?.source).toBe("path");
  state.selected = "trail";
  expect(current(state)?.id).toBe(top);
  expect(state.recent).toHaveLength(2);
});

it("discards each card on draw and activates only the revealed event", () => {
  const state = fresh({ ...emptyConfig(), pack1: true });
  state.selected = "path";
  state.piles.path = ["24B", "01", "24A"];
  const original = [...state.piles.path];

  for (const [index, id] of original.entries()) {
    expect(draw(state)).toBe(true);
    expect(state.staged?.path).toBe(id);
    expect(current(state)).toBeUndefined();
    expect(state.piles.path).toEqual(original.slice(index + 1));
    expect(state.used).toEqual(original.slice(0, index + 1));
    expect(state.recent.map((row) => row.id)).toEqual(original.slice(0, index + 1).reverse());
    expect(needsOutcome(state)).toBe(false);
    expect(pendingEvent(state)).toBe("");
  }

  expect(draw(state)).toBe(false);
  expect(reveal(state)).toBe(true);
  expect(reveal(state)).toBe(false);
  expect(current(state)).toMatchObject({ id: "24A", source: "path", face: "front" });
  expect(state.piles.path).toEqual([]);
  expect(state.used).toEqual(original);
  expect(state.recent).toHaveLength(3);
  expect(needsOutcome(state)).toBe(true);
  expect(draw(state)).toBe(false);
});

it("gates additional events independently and requires both parts of each paired option", () => {
  const additions = (...extras: string[]) =>
    active(
      fresh({
        ...emptyConfig(),
        pack5: true,
        expansions: extras.filter((id) => id.startsWith("expansion-")),
        extras: extras.filter((id) => !id.startsWith("expansion-")),
      }),
    )
      .filter((id) => byId.get(id)?.pack === 5)
      .sort();
  const base = additions();
  expect(base).toEqual([
    "bathhouse",
    "bleeding-critter",
    "firenado",
    "moth-shambler",
    "plain-of-agony",
    "quivering-eye",
    "secret-tunnel",
    "steam-vent",
    "the-facestealer",
    "the-trinket-creature",
    "thoughts-of-what-was",
    "tolosh-lagoon",
  ]);
  const cases: Record<string, string[]> = {
    arc: ["ash-and-smoke", "crab-spider-migration", "figure-in-the-mist", "forgotten-larder", "vermin-swarm"],
    scout: ["obsidian-shards"],
    "expansion-flower-knight": ["bug-collector", "overgrown-ruins"],
    "expansion-frogdog": [],
    "expansion-sunstalker": ["salt-lake"],
    "expansion-dragon-king": ["star-scale"],
    "expansion-slenderman": ["the-nightmare-door"],
    "expansion-spidicules": ["dark-vibrations"],
    "before-the-wall": [],
    "beyond-the-wall": [],
    fade: ["frozen-bundle"],
    zelda: ["golden-dagger"],
    doll: ["the-doll"],
    "lunar-twilight-knight": ["exquisite-aroma"],
  };
  for (const [option, events] of Object.entries(cases)) expect(additions(option)).toEqual([...base, ...events].sort());
  expect(additions("scout", "expansion-frogdog")).toEqual([...base, "bog-of-stench", "obsidian-shards"].sort());
  expect(additions("before-the-wall", "beyond-the-wall")).toEqual([...base, "burial-chamber-of-the-hero"].sort());
});

it("uses one expansion selection in both packs while each pack can be enabled independently", () => {
  const expansion = "expansion-flower-knight";
  const expanded = cards.filter((card) => card.pack === 2 && card.expansion === expansion);
  const additional = cards.filter((card) => card.pack === 5 && card.requires?.includes(expansion));
  expect(expanded.length).toBeGreaterThan(0);
  expect(additional.length).toBeGreaterThan(0);
  const selected = { ...emptyConfig(), expansions: [expansion] };
  expect(expanded.every((card) => included(card, { ...selected, pack2: true }))).toBe(true);
  expect(additional.some((card) => included(card, { ...selected, pack2: true }))).toBe(false);
  expect(additional.every((card) => included(card, { ...selected, pack5: true }))).toBe(true);
  expect(expanded.some((card) => included(card, { ...selected, pack5: true }))).toBe(false);
});

it("selects Object of Desire separately from the Lonely Tree expansion", () => {
  const state = fresh({ ...emptyConfig(), pack2: true, expansions: ["expansion-lonely-tree"] });
  expect(active(state)).toContain("47A");
  expect(active(state)).not.toContain("object-of-desire");

  configure(state, { ...emptyConfig(), promos: ["object-of-desire"] });
  expect(active(state)).toContain("object-of-desire");
  expect(active(state)).not.toContain("47A");
});

it("treats numbered promos as replacements and leaves standalone promos independent", () => {
  const config = { ...emptyConfig(), pack4: true, promos: ["78/beta", "85A", "dead-warrior"] };
  const promos = enabledPromos(config);
  expect(promos.map((card) => card.id).sort()).toEqual(["78/beta", "85A", "dead-warrior"]);
  expect(promos.flatMap((card) => card.replaces ?? []).sort()).toEqual(["78", "85"]);
  for (const id of ["78", "78A", "85"]) expect(included(byId.get(id)!, config)).toBe(false);
});

it("requires both Devil Satan and Strange Lands to replace Test of Courage", () => {
  const config = emptyConfig();
  const state = fresh({ ...config, pack4: true });
  const versions = () => state.piles.path.filter((id) => id.startsWith("85"));
  expect(versions()).toEqual(["85"]);
  configure(state, { ...config, promos: ["85A"] });
  expect(versions()).toEqual(["85"]);
  configure(state, { ...state.config, pack4: true });
  expect(versions()).toEqual(["85A"]);
  archive(state, "85A");
  configure(state, { ...state.config, promos: [] });
  expect(restoreArchived(state, "85A", "path")).toBe(false);
  expect(versions()).toEqual(["85"]);
});

it.each([false, true])("uses the matching Bravado face and preserves discard status with Pack 3 set to %s", (pack3) => {
  const config = { ...emptyConfig(), pack3 };
  const state = fresh(config);
  const ordinary = pack3 ? "78A" : "78";
  const versions = () => active(state).filter((id) => id.startsWith("78"));
  expect(versions()).toEqual([ordinary]);
  configure(state, { ...config, promos: ["78/beta"] });
  const promo = pack3 ? "78A" : "78/beta";
  expect(versions()).toEqual([promo]);
  expect(state.piles.unknown).toContain(promo);
  expect(enabledPromos(state.config).map((card) => card.id)).toEqual(["78/beta"]);
  expect(readerCard(byId.get(promo), state.config)?.image).toBe(pack3 ? "kdm/tracks/78A-beta.png" : "kdm/hunts/ccg/ccg-78-beta.png");
  expect(discardCard(state, promo)).toBe(true);
  configure(state, config);
  expect(versions()).toEqual([ordinary]);
  expect(state.used).toContain(ordinary);
  expect(readerCard(byId.get(ordinary), state.config)?.image).toBe(byId.get(ordinary)?.image);
});

it("keeps the Camp outcome on the combined 78A and removes the Crossbow when either setting is off", () => {
  const state = fresh({ ...emptyConfig(), pack3: true, promos: ["78/beta"] });
  const hunter = byId.get("78A")!;
  expect(included(byId.get("78/beta")!, state.config)).toBe(false);
  expect(state.piles.unknown.filter((id) => id.startsWith("78"))).toEqual(["78A"]);
  outcomes(state, hunter)
    .choices.find((choice) => choice.label.startsWith("Add 137"))!
    .apply(state);
  expect(state.piles.trail).toContain("137");
  expect(readerCard(hunter, withHuntPromos(state, []).config)?.image).toBe("kdm/tracks/78A.png");
  configure(state, { ...state.config, pack3: false });
  expect(state.piles.unknown.filter((id) => id.startsWith("78"))).toEqual(["78/beta"]);
  expect(readerCard(hunter, state.config)?.image).toBe("kdm/tracks/78A.png");
  expect(readerCard(hunter, emptyConfig())?.image).toBe("kdm/tracks/78A.png");
});

it("adds enabled promos only to their fixed decks", () => {
  const config = emptyConfig();
  const state = fresh(config);
  const promos = ["baby-and-the-sword", "object-of-desire", "dead-warrior", "sword-in-the-stone"];
  expect(active(state).filter((id) => promos.includes(id))).toEqual([]);

  configure(state, { ...config, promos });
  const promoCards = (track: (typeof tracks)[number]) => state.piles[track].filter((id) => promos.includes(id));
  expect(promoCards("trail").sort()).toEqual(["baby-and-the-sword", "object-of-desire"]);
  expect(promoCards("path")).toEqual(["dead-warrior"]);
  expect(promoCards("unknown")).toEqual(["sword-in-the-stone"]);

  configure(state, config);
  expect(active(state).filter((id) => promos.includes(id))).toEqual([]);
});

it("adds ten events per deck without replacing or reordering numbered events", () => {
  const requirements = [...new Set(cards.flatMap((card) => card.requires ?? []))];
  const expansions = requirements.filter((id) => id.startsWith("expansion-"));
  const extras = requirements.filter((id) => !id.startsWith("expansion-"));
  const config = { ...emptyConfig(), expansions, extras, pack3: true, pack4: true };
  const state = fresh(config);
  const original = structuredClone(state.piles);
  configure(state, { ...config, pack5: true });
  for (const t of tracks) expect(state.piles[t]).toHaveLength(original[t].length + 10);
  expect(state.piles.path).toContain("the-doll");
  expect(state.piles.trail).toContain("overgrown-ruins");
  expect(state.piles.unknown).toContain("bathhouse");
  const enabled = structuredClone(state.piles);
  configure(state, state.config);
  expect(state.piles).toEqual(enabled);
  configure(state, config);
  expect(state.piles).toEqual(original);
});

it("requires a decision on each draw of a changing event but lets ordinary events pass", () => {
  const state = fresh({ ...emptyConfig(), pack1: true });
  state.selected = "path";
  state.piles.path = ["24A", "01"];
  expect(drawAndReveal(state)).toBe(true);
  expect(needsOutcome(state)).toBe(true);
  expect(draw(state)).toBe(false);
  const changed = structuredClone(state);
  expect(evolve(changed, byId.get("24A")!, byId.get("24B")!)).toBe(true);
  finishOutcome(changed);
  expect(needsOutcome(changed)).toBe(false);
  expect(changed.piles.path).toContain("24B");
  finishOutcome(state);
  expect(drawAndReveal(state)).toBe(true);
  expect(needsOutcome(state)).toBe(false);
  state.piles.path.push("24A");
  state.used = ["01"];
  expect(drawAndReveal(state)).toBe(true);
  expect(needsOutcome(state)).toBe(true);
});

it.each(["24A", "24B", "69A", "86B"])("allows skipping %s only after turning it face down", (id) => {
  const state = scenario(id);
  state.piles.path.push("01");
  const event = current(state)!;
  expect(draw(state)).toBe(false);
  event.face = "back";
  expect(pendingEvent(state)).toBe("");
  expect(needsOutcome(state)).toBe(false);
  event.face = "front";
  expect(draw(state)).toBe(false);
  event.face = "back";
  expect(drawAndReveal(state)).toBe(true);
  expect(current(state)?.id).toBe("01");
  expect(state.used).toEqual([id, "01"]);
  expect(event.resolved).toBeUndefined();
});

it("resolves each Time Lapse draw once without duplicating Destiny", () => {
  const state = fresh({ ...emptyConfig(), pack3: true });
  state.selected = "unknown";
  state.piles.unknown = ["69A"];
  expect(drawAndReveal(state)).toBe(true);
  expect(pendingEvent(state)).toBe("69A");
  expect(draw(state)).toBe(false);
  const rolled = structuredClone(state);
  expect(resolveTimeLapse(rolled, false)).toBe(true);
  expect(pendingEvent(rolled)).toBe("");
  expect(rolled.piles.unknown).toEqual([]);
  expect(resolveTimeLapse(state, true)).toBe(true);
  expect(state.piles.unknown).toEqual(["101/destiny"]);
  state.used = [];
  state.piles.unknown.unshift("69A");
  expect(drawAndReveal(state)).toBe(true);
  expect(pendingEvent(state)).toBe("69A");
  expect(resolveTimeLapse(state, true)).toBe(true);
  expect(pendingEvent(state)).toBe("");
  expect(state.piles.unknown).toEqual(["101/destiny"]);
});

it("restores the core event when Pack 1 is disabled and replaces it again when enabled", () => {
  const base = emptyConfig();
  const enabled = { ...base, pack1: true };
  const state = fresh(enabled);
  configure(state, base);
  expect(active(state)).toContain("02");
  expect(active(state)).not.toContain("02A");

  configure(state, enabled);
  expect(active(state)).toContain("02A");
  expect(active(state)).not.toContain("02");
});

it("preserves unaffected order and an evolved Pack 4 card through repeated settings changes", () => {
  const base = emptyConfig();
  const state = fresh(base);
  const original = structuredClone(state.piles);
  const pack4 = { ...base, pack4: true };
  configure(state, pack4);
  expect(active(state)).toContain("86A");
  expect(active(state)).not.toContain("86");
  expect(active(state)).not.toContain("86B");
  expect([...byId.values()].filter((card) => card.pack === 4)).toHaveLength(23);
  const untouched = new Set(active(state).filter((id) => byId.get(id)?.pack !== 4));
  for (const track of tracks) {
    expect(state.piles[track].filter((id) => untouched.has(id))).toEqual(original[track].filter((id) => untouched.has(id)));
  }
  expect(evolve(state, byId.get("86A")!, byId.get("86B")!)).toBe(true);
  state.resources = ["bone", "bone"];

  configure(state, base);
  expect(active(state)).toContain("86");
  expect(active(state)).not.toContain("86B");
  configure(state, pack4);
  const restored = structuredClone(state.piles);
  configure(state, pack4);
  expect(state.piles).toEqual(restored);
  expect(active(state).filter((id) => id === "86B")).toEqual(["86B"]);
  expect(state.resources).toEqual(["bone", "bone"]);
});

it("keeps active secrets through unrelated changes but requires a fresh unlock after disabling their pack", () => {
  const state = fresh({ ...emptyConfig(), pack3: true });
  const spectre = byId.get("000")!;
  addEvent(state, spectre, "trail");
  addEvent(state, byId.get("101/destiny")!, "unknown");
  expect(discardCard(state, spectre.id)).toBe(true);
  configure(state, { ...state.config, pack4: true });
  expect(state.used).toContain(spectre.id);
  expect(destination(spectre, state)).toBe("trail");
  expect(state.piles.unknown).toContain("101/destiny");
  configure(state, { ...state.config, pack3: false });
  configure(state, { ...state.config, pack3: true });
  expect(active(state)).not.toContain(spectre.id);
  expect(active(state)).not.toContain("101/destiny");
  expect(destination(spectre, state)).toBe(spectre.track);
  addEvent(state, spectre, "unknown");
  expect(state.piles.unknown).toContain(spectre.id);
});

it("returns Dream Spectre to its assigned deck after drawing and reshuffling", () => {
  const state = fresh({ ...emptyConfig(), pack3: true });
  state.selected = "path";
  state.piles.path = ["000"];
  expect(drawAndReveal(state)).toBe(true);
  expect(destination(byId.get("000")!, state)).toBe("path");
  state.selected = "trail";
  reshuffle(state, "unknown");
  expect(state.used).toContain("000");
  reshuffle(state, "path");
  expect(state.piles.path).toEqual(["000"]);
  expect(state.used).not.toContain("000");
});

it("cannot insert the same secret event twice or restore it after archival", () => {
  const state = fresh({ ...emptyConfig(), pack3: true });
  const secret = byId.get("000")!;
  addEvent(state, secret, "unknown");
  addEvent(state, secret, "unknown");
  expect(state.piles.unknown.filter((id) => id === secret.id)).toEqual([secret.id]);
  archive(state, secret.id);
  configure(state, state.config);
  addEvent(state, secret, "unknown");
  expect(active(state)).not.toContain(secret.id);
  expect(state.archived).toContain(secret.id);
});

it("returns each deck's current card without reopening an older draw or losing recent history", () => {
  const state = fresh(emptyConfig());
  for (const track of tracks) {
    state.selected = track;
    expect(drawAndReveal(state)).toBe(true);
    expect(drawAndReveal(state)).toBe(true);
  }
  const history = state.recent.map((frame) => frame.id);
  const selected = current(state);
  for (const track of tracks) {
    const latest = state.recent.find((frame) => frame.source === track)!;
    expect(reshuffle(state, track)).toBe(true);
    expect(state.piles[track].filter((id) => id === latest.id)).toEqual([latest.id]);
    expect(state.used).not.toContain(latest.id);
    if (track !== state.selected) expect(current(state)).toBe(selected);
    expect(current({ ...state, selected: track })).toBeUndefined();
  }
  expect(state.recent.map((frame) => frame.id)).toEqual(history);
  expect(drawAndReveal(state)).toBe(true);
  expect(current(state)?.id).toBe(state.recent[0].id);
});

it("reshuffles only the chosen deck and its discards, even when empty", () => {
  const state = fresh(emptyConfig());
  state.selected = "trail";
  const [archived, discarded, ...remaining] = state.piles.path;
  const other = state.piles.trail[0];
  archive(state, archived);
  discardCard(state, discarded);
  discardCard(state, other);
  const trail = [...state.piles.trail];

  expect(reshuffle(state, "path")).toBe(true);
  expect(state.piles.path.toSorted()).toEqual([discarded, ...remaining].sort());
  expect(state.used).toEqual([other]);
  expect(state.piles.trail).toEqual(trail);
  expect(state.archived).toEqual([archived]);
  expect(state.selected).toBe("trail");

  state.used.push(...state.piles.path.splice(0));
  expect(reshuffle(state, "path")).toBe(true);
  expect(state.piles.path.toSorted()).toEqual([discarded, ...remaining].sort());
  expect(state.used).toEqual([other]);
});

it("moves a card between a deck and the discard pile only once per action", () => {
  const state = fresh(emptyConfig());
  const id = state.piles.trail[0];
  expect(cardStatus(state, id)).toBe("In deck");
  expect(discardCard(state, id)).toBe(true);
  expect(cardStatus(state, id)).toBe("Discarded");
  expect(state.piles.trail).not.toContain(id);
  expect(discardCard(state, id)).toBe(false);
  expect(state.used.filter((card) => card === id)).toEqual([id]);

  expect(shuffleDiscardedCard(state, id, "path")).toBe(true);
  expect(cardStatus(state, id)).toBe("In deck");
  expect(state.used).not.toContain(id);
  expect(state.piles.path.filter((card) => card === id)).toEqual([id]);
  expect(shuffleDiscardedCard(state, id, "unknown")).toBe(false);
  expect(state.piles.unknown).not.toContain(id);
});

it("restores an archived event to the chosen track only once", () => {
  const state = fresh({ ...emptyConfig(), pack3: true });
  const secret = byId.get("000")!;
  addEvent(state, secret, "unknown");
  archive(state, secret.id);

  expect(restoreArchived(state, secret.id, "path")).toBe(true);
  expect(state.archived).not.toContain(secret.id);
  expect(state.piles.path.filter((id) => id === secret.id)).toEqual([secret.id]);
  expect(state.piles.unknown).not.toContain(secret.id);
  expect(restoreArchived(state, secret.id, "trail")).toBe(false);
  expect(state.piles.trail).not.toContain(secret.id);
  expect(state.piles.path.filter((id) => id === secret.id)).toEqual([secret.id]);
});

it.effect("round trips draw order and undo history, and rejects another tab's stale revision", () =>
  Effect.gen(function* () {
    const f = database();
    const session = f.session();
    const otherTab = f.session();
    expect(yield* settlement(session)).toBeUndefined();

    const state = fresh({ ...emptyConfig(), pack4: true, pack5: true, extras: ["arc", "scout"] });
    state.selected = "path";
    const previous = structuredClone(state);
    expect(draw(state)).toBe(true);
    const undo = remember([], previous, state);
    expect(reveal(state)).toBe(true);
    const save: Save = { version: 1, revision: 0, name: "Ashfall", current: state, undo };
    const missing = yield* Effect.flip(settlement(otherTab, { ...save, revision: 3 }));
    expect(missing.message).toContain("another tab");
    expect(yield* settlement(session)).toBeUndefined();
    const write = settlement(session, save);
    expect(yield* settlement(otherTab)).toBeUndefined();
    const first = yield* write;
    expect(first).toEqual({ ...save, revision: 1 });
    expect(save.revision).toBe(0);
    const loaded = yield* settlement(otherTab);
    expect(loaded).toEqual(first);
    expect(undoDeck(loaded!)!.current.piles).toEqual(previous.piles);

    const next = { ...first, name: "Returning hunters" };
    expect(yield* settlement(session, next)).toEqual({ ...next, revision: 2 });
    const stale = yield* Effect.flip(settlement(otherTab, { ...next, name: "Stale tab" }));
    expect(stale.message).toContain("another tab");
    expect(yield* settlement(otherTab)).toEqual({ ...next, revision: 2 });
  }),
);

it.effect("requires reload for settlement reads and writes after the database is replaced", () =>
  Effect.gen(function* () {
    const fixture = database();
    const session = fixture.session();
    const save: Save = { version: 1, revision: 0, name: "Ashfall", current: fresh(emptyConfig()), undo: [] };
    const committed = yield* settlement(session, save);

    yield* Effect.promise(() => Dexie.delete(fixture.name));
    const otherTab = fixture.session();
    const replacement = yield* settlement(otherTab, { ...save, name: "New settlement" });

    expect(yield* Effect.flip(settlement(session))).toBeInstanceOf(DatabaseInvalidated);
    expect(yield* Effect.flip(settlement(session, committed))).toBeInstanceOf(DatabaseInvalidated);
    expect(yield* settlement(otherTab)).toEqual(replacement);
  }),
);

function scenario(id: string) {
  const state = fresh({
    ...emptyConfig(),
    pack1: true,
    pack2: true,
    pack3: true,
    pack4: true,
    pack5: true,
    expansions: cards.flatMap((card) => (card.expansion ? [card.expansion] : [])),
    promos: cards.filter((card) => card.role === "promo").map((card) => card.id),
  });
  state.selected = "path";
  state.piles = { path: [id], trail: [], unknown: [] };
  expect(drawAndReveal(state)).toBe(true);
  return state;
}

it("keeps the Door to the Other Side in the discard after fleeing and archives it after investigating", () => {
  const card = byId.get("101/other-side")!;
  const fled = scenario(card.id);
  expect(card.mandatory).toBeFalsy();
  expect(needsOutcome(fled)).toBe(true);
  finishOutcome(fled);
  expect(needsOutcome(fled)).toBe(false);
  expect(fled.used).toContain(card.id);
  expect(fled.archived).not.toContain(card.id);

  const investigated = scenario(card.id);
  const { choices } = outcomes(investigated, card);
  expect(choices).toHaveLength(1);
  choices[0]!.apply(investigated);
  expect(investigated.archived).toContain(card.id);
  expect(active(investigated)).not.toContain(card.id);
});

it("matches the printed Resolve inventory across the base cards and all five packs", () => {
  const expected = new Set(
    `
  baby-and-the-sword dead-warrior sword-in-the-stone
  02A 02B 02C 03A 04A 04B 07A 07B 09A 09B 20A 20B 21A 24A 24B 27A 27B 27C 46A 46B 49A 49B 61A 61B 61C 66A 66B 93A 93B 93C 93D 95A 95B
  05A 05B 05C 12A 139 144 14A 14B 15A 15B 18B 18C 18E 23A 39A 39B 43A 47A 47B 60A 60B 62A 64A 64B 80A 80B 90A 90B 90C
  000 01A 01B 101/destiny 101/madness 101/other-side 142 16A 17A 18A 18D 28A 28B 32A 32B 34A 36A 40A 40B 41A 41B 50A 50B 55A 56A 56B 69A 70A 76A 78A 91A
  06A 19A 19B 35A 35B 35C 44A 44B 45A 45B 54A 54B 79A 82A 82B 86A 86B 87A 87B 89A 89B
  overgrown-ruins
  `
      .trim()
      .split(/\s+/),
  );
  for (const card of cards) {
    const state = scenario(card.id);
    state.pickaxe = card.id === "20B";
    expect(!!pendingEvent(state) || needsOutcome(state), card.id).toBe(expected.delete(card.id));
    for (const choice of outcomes(state, card).choices) {
      const copy = structuredClone(state);
      expect(choice.apply(copy), card.id + " " + choice.label).not.toBe(false);
      expect(new Set(active(copy)).size).toBe(active(copy).length);
    }
  }
  expect(expected.size).toBe(0);
  expect(byId.get("24A")?.mandatory).toBeFalsy();
  expect(byId.get("24B")?.mandatory).toBe(true);
});

it.each([
  ["32B", "32A", "101/madness"],
  ["40B", "40A", "000"],
  ["41B", "41A", "000"],
  ["90C", "90A", "134"],
  ["80A", "80B", "139"],
])("combines the addition and replacement for %s", (id, to, secret) => {
  const state = scenario(id);
  const card = byId.get(id)!;
  const { choices } = outcomes(state, card);
  expect(choices).toHaveLength(id === "80A" ? 3 : 2);
  choices.find((c) => c.label.includes("and replace"))!.apply(state);
  expect(active(state).sort()).toEqual([to, secret].sort());
  expect(state.piles[byId.get(secret)!.track!]).toContain(secret);
});

it("moves Dream Spectre without duplicating it and skips already satisfied additions", () => {
  const state = scenario("000");
  const { choices } = outcomes(state, byId.get("000")!);
  expect(choices).toHaveLength(3);
  choices[1].apply(state);
  expect(state.piles.trail).toEqual(["000"]);
  expect(state.used).toEqual([]);
  expect(destination(byId.get("000")!, state)).toBe("trail");
  state.recent[0].id = "16A";
  expect(needsOutcome(state)).toBe(false);
});

it("records the lantern with 19B, then erases it with the return to 19A", () => {
  const state = scenario("19A");
  expect(outcomes(state, byId.get("19A")!).choices).toHaveLength(0);
  state.pending = "19A";
  expect(saveRecord(state, "Lantern")).toBe(true);
  expect(state.notes["19A"]).toBe("Lantern");
  expect(active(state)).toEqual(["19B"]);
  outcomes(state, byId.get("19B")!)
    .choices.find((c) => c.label.includes("Erase"))!
    .apply(state);
  expect(state.notes).toEqual({});
  expect(active(state)).toEqual(["19A"]);
});

it("returns to the oven after archiving 35C and skips it on the next cycle", () => {
  const state = scenario("35C");
  outcomes(state, byId.get("35C")!)
    .choices.find((c) => c.label.includes("Archive"))!
    .apply(state);
  expect(active(state)).toEqual(["35A"]);
  expect(state.archived).toEqual(["35C"]);
  evolve(state, byId.get("35A")!, byId.get("35B")!);
  const { choices } = outcomes(state, byId.get("35B")!);
  expect(choices).toHaveLength(1);
  choices[0].apply(state);
  expect(active(state)).toEqual(["35A"]);
});

it("offers recovery only while the pickaxe is archived", () => {
  const state = scenario("20B");
  expect(needsOutcome(state)).toBe(false);
  state.pickaxe = true;
  expect(needsOutcome(state)).toBe(true);
  outcomes(state, byId.get("20B")!).choices[0].apply(state);
  expect(state.pickaxe).toBe(false);
});

it("follows Split Up from Slenderman without requiring Pack 3 or adding it to a deck", () => {
  const state = scenario("39B");
  state.config.pack3 = false;
  outcomes(state, byId.get("39B")!).choices[0].apply(state);
  expect(current(state)?.id).toBe("143");
  expect(active(state)).toEqual(["39B"]);
});

it("archives the promo only on the higher of the two Harvester results", () => {
  const state = scenario("baby-and-the-sword");
  const { choices } = outcomes(state, byId.get("baby-and-the-sword")!);
  expect(choices).toHaveLength(2);
  for (const choice of choices) {
    const result = structuredClone(state);
    choice.apply(result);
    expect(current(result)?.id).toBe("10");
    expect(result.archived.includes("baby-and-the-sword")).toBe(choice.label.startsWith("Archive"));
  }
});

it("uses one Consuming Grass link and prevents further replacements after retiring 82B", () => {
  const state = scenario("overgrown-ruins");
  const ruins = byId.get("overgrown-ruins")!;
  for (const enabled of [false, true]) {
    state.config.pack4 = enabled;
    const { choices } = outcomes(state, ruins);
    expect(choices).toHaveLength(1);
    choices[0].apply(state);
    expect(current(state)?.id).toBe(enabled ? "82A" : "82");
    expect(needsOutcome(state)).toBe(false);
    state.links.pop();
  }
  const numbered = scenario("82B");
  outcomes(numbered, byId.get("82B")!)
    .choices.find((c) => c.label.startsWith("Archive"))!
    .apply(numbered);
  expect(active(numbered)).toEqual(["82A"]);
  expect(outcomes(numbered, byId.get("82A")!).choices).toHaveLength(0);
});

it("offers only a random eligible variation of 18", () => {
  const state = scenario("18A");
  state.config.pack2 = false;
  const { choices } = outcomes(state, byId.get("18A")!);
  expect(choices).toHaveLength(1);
  choices[0].apply(state);
  expect(active(state)).toEqual(["18D"]);
});

it("clears the Gallows record only on rescue", () => {
  const state = scenario("50B");
  state.pending = "50B";
  expect(saveRecord(state, "Ash")).toBe(true);
  expect(active(state)).toEqual(["50A"]);
  expect(state.survivor).toBe("Ash");
  outcomes(state, byId.get("50A")!)
    .choices.find((c) => c.label.startsWith("Return"))!
    .apply(state);
  expect(state.survivor).toBe("");
  expect(active(state)).toEqual(["50A"]);
});

it.each([false, true])("shares Bravado and Devil Satan without moving staged or discarded events (Pack 3: %s)", (pack3) => {
  const original = fresh({ ...emptyConfig(), pack3, pack4: true, promos: ["dead-warrior"] });
  const hunter = pack3 ? "78A" : "78";
  original.selected = "unknown";
  discardCard(original, hunter);
  original.staged = { unknown: hunter };
  discardCard(original, "85");
  const enabled = withHuntPromos(original, ["78/beta", "85A"]);
  const replacement = pack3 ? "78A" : "78/beta";
  expect(enabled.piles.unknown).toEqual(original.piles.unknown);
  expect(enabled.staged?.unknown).toBe(replacement);
  expect(enabled.used).toEqual([replacement, "85A"]);
  expect(enabled.config.promos).toContain("dead-warrior");
  expect(withHuntPromos(enabled, [])).toEqual(original);
});

it("keeps Test of Courage until Pack 4 is enabled", () => {
  const state = withHuntPromos(fresh(emptyConfig()), ["85A"]);
  expect(state.piles.path).toContain("85");
  configure(state, { ...state.config, pack4: true });
  expect(state.piles.path).toContain("85A");
});

it("switches Gregalope in place across draw, discard and archive without changing the original snapshot", () => {
  const original = fresh(emptyConfig());
  const ce = withHuntPromos(original, ["38/ce"]);
  expect(ce.piles.trail).toEqual(original.piles.trail.map((id) => (id === "38" ? "38/ce" : id)));
  expect(ce.config.promos).toContain("38/ce");
  expect(active(original)).toContain("38");
  ce.selected = "trail";
  ce.piles.trail = ["38/ce"];
  expect(drawAndReveal(ce)).toBe(true);
  const base = withHuntPromos(ce, []);
  expect(current(base)?.id).toBe("38");
  expect(base.used).toEqual(["38"]);
  archive(base, "38");
  const restored = withHuntPromos(base, ["38/ce"]);
  expect(restored.archived).toEqual(["38/ce"]);
  expect(current(restored)?.id).toBe("38/ce");
  expect(active(restored)).not.toContain("38/ce");
});

it("adds all missing Labyrinths in one decision and respects existing and archived copies", () => {
  const state = scenario("70A");
  const tomb = byId.get("70A")!;
  const { choices } = outcomes(state, tomb);
  expect(choices).toHaveLength(1);
  choices[0].apply(state);
  for (const track of tracks) expect(state.piles[track]).toEqual(["labyrinth/" + track]);
  expect(needsOutcome(state)).toBe(false);
  const partial = scenario("70A");
  archive(partial, "labyrinth/trail");
  addEvent(partial, byId.get("labyrinth/path")!, "path");
  outcomes(partial, tomb).choices[0].apply(partial);
  expect(partial.piles).toEqual({ path: ["labyrinth/path"], trail: [], unknown: ["labyrinth/unknown"] });
  expect(needsOutcome(partial)).toBe(false);
});

it("saves resources and replaces both tunnel events through their recorded targets", () => {
  const state = scenario("86A");
  state.pending = "86A";
  expect(saveRecord(state, "", ["Bone", "Hide"])).toBe(true);
  expect(state.resources).toEqual(["Bone", "Hide"]);
  expect(drawAndReveal(state)).toBe(true);
  expect(pendingEvent(state)).toBe("86B");
  expect(saveRecord(state, "")).toBe(true);
  expect(state.resources).toEqual([]);
  expect(active(state)).toEqual(["86A"]);
});

it.each([
  { id: "06A", cleared: { notes: { "19A": "Lantern" } } },
  { id: "19A", cleared: { notes: { "06A": "Fear of the Dark" } } },
  { id: "20A", cleared: { pickaxe: false } },
  { id: "50B", cleared: { survivor: "" } },
  { id: "86A", cleared: { resources: [] } },
])("clears only the saved record for $id", ({ id, cleared }) => {
  const state = scenario("19A");
  state.pending = "19A";
  expect(saveRecord(state, "Lantern")).toBe(true);
  state.notes["06A"] = "Fear of the Dark";
  state.pickaxe = true;
  state.survivor = "Ash";
  state.resources = ["Bone", "Hide"];
  state.selected = byId.get("19B")!.track!;
  expect(draw(state)).toBe(true);
  const before = structuredClone(state);

  removeRecord(state, id);

  expect(state).toEqual({ ...before, ...cleared });
});
