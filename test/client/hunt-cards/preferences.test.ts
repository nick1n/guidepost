import "fake-indexeddb/auto";
import { afterEach, vi } from "vitest";
import { it, expect } from "@effect/vitest";
import { Deferred, Effect, Fiber, Queue } from "effect";
import { DexiePreferenceStore } from "#lib/app/preferences/dexie-store.ts";
import { HuntPreferences } from "#lib/kdm/hunt-cards/preferences.svelte.ts";

import {
  huntDefaults,
  huntPreferenceRecord,
  HuntStorageError,
  type HuntPreferenceStore,
  type HuntValues,
} from "#lib/kdm/hunt-cards/preference-store.ts";
import { Collection } from "#lib/kdm/collection/state/collection.svelte.ts";
import { collectionKey, type CollectionSnapshot } from "#lib/types/collection.ts";
import { makeStore } from "../collection/test-store.ts";
import { databaseFixture } from "../fixtures/database.ts";

const database = databaseFixture();
afterEach(() => vi.restoreAllMocks());

function fixture() {
  const f = database();
  const make = () => f.track(new DexiePreferenceStore(huntPreferenceRecord, f.name));
  return { ...f, make };
}

it.effect("returns defaults on a fresh database and saves all settings across connections", () =>
  Effect.gen(function* () {
    const f = fixture();
    const first = f.make();
    expect(yield* first.load()).toEqual(huntDefaults);
    const values: HuntValues = { ...huntDefaults, bravadoBeta: true, devilSatan: true, gregalopeCE: true };
    yield* first.save(values);
    first.close();
    expect(yield* f.make().load()).toEqual(values);
  }),
);

it.effect("merges field patches from competing connections without losing unrelated settings", () =>
  Effect.gen(function* () {
    const f = fixture();
    const first = f.make();
    const second = f.make();
    yield* first.load();
    yield* second.load();
    yield* Effect.all([first.save({ option: "fen" }), second.save({ bravadoBeta: true })], { concurrency: "unbounded" });
    yield* first.save({ devilSatan: true, gregalopeCE: true });
    yield* second.save({ bravadoBeta: false });
    expect(yield* first.load()).toEqual({ ...huntDefaults, option: "fen", bravadoBeta: false, devilSatan: true, gregalopeCE: true });
  }),
);

it.effect("persists automatic options on confirmed acquisitions and preserves a newer setting from another connection", () =>
  Effect.gen(function* () {
    const f = fixture();
    const store = f.make();
    const otherTab = f.make();
    const collection = new Collection(undefined, (keys) => preferences.enableOwnedExpansions(keys));
    const preferences = new HuntPreferences(vi.fn(), Effect.succeed(store), collection);
    const active = yield* Effect.forkChild(preferences.run(), { startImmediately: true });
    yield* Effect.promise(() => vi.waitFor(() => expect(preferences.ready).toBe(true)));

    const bravado = collectionKey("great-game-hunter-bravado", "deathgrey");
    const devilSatan = collectionKey("devil-satan", "box");
    const communityEdition = collectionKey("ccg-community-edition", "digital-files");
    const failedStore = makeStore();
    failedStore.failNextSave("unavailable");
    yield* collection.setStore(failedStore);
    yield* collection.setOwned(devilSatan, true).pipe(Effect.flip);
    expect(preferences.hasPendingChanges).toBe(false);
    expect(preferences.expansions.devilSatan).toBe(false);

    yield* collection.setStore(makeStore({ [communityEdition]: { owned: true } }));
    expect(preferences.expansions.gregalopeCE).toBe(true);
    expect(yield* store.load()).toEqual(huntDefaults);
    yield* otherTab.save({ bravadoBeta: false });
    yield* collection.setManyOwned([devilSatan, bravado], true);
    yield* Effect.promise(() => vi.waitFor(() => expect(preferences.hasPendingChanges).toBe(false)));
    yield* collection.setOwned(devilSatan, false);
    expect(preferences.expansions.devilSatan).toBe(true);
    expect(preferences.expansions.bravadoBeta).toBe(false);
    expect(yield* otherTab.load()).toEqual({ ...huntDefaults, bravadoBeta: false, devilSatan: true });
    yield* Fiber.interrupt(active);
  }),
);

it.effect("follows recorded ownership until an expansion is explicitly set and restores both overrides on reopen", () =>
  Effect.gen(function* () {
    const f = fixture();
    const bravado = collectionKey("great-game-hunter-bravado", "encore");
    const devilSatan = collectionKey("devil-satan", "box");
    const communityEdition = collectionKey("ccg-community-edition", "digital-files");
    let owned: CollectionSnapshot = { [bravado]: { owned: true }, [devilSatan]: { wished: true }, [communityEdition]: { owned: true } };
    const collection = { get: (key: string) => owned[key] ?? {} };
    const store = f.make();
    const preferences = new HuntPreferences(vi.fn(), Effect.succeed(store), collection);
    const active = yield* Effect.forkChild(preferences.run(), { startImmediately: true });
    yield* Effect.promise(() => vi.waitFor(() => expect(preferences.ready).toBe(true)));
    expect(preferences.expansions).toMatchObject({ bravadoBeta: true, devilSatan: false, gregalopeCE: true });
    expect(yield* store.load()).toEqual(huntDefaults);

    owned = { ...owned, [devilSatan]: { owned: true } };
    expect(preferences.expansions.devilSatan).toBe(true);
    preferences.setExpansion("bravadoBeta", false);
    preferences.setExpansion("devilSatan", true);
    yield* Effect.promise(() => vi.waitFor(() => expect(preferences.hasPendingChanges).toBe(false)));
    yield* Fiber.interrupt(active);

    owned = { [bravado]: { owned: true } };
    const reopened = new HuntPreferences(vi.fn(), Effect.succeed(f.make()), collection);
    const reopenedSession = yield* Effect.forkChild(reopened.run(), { startImmediately: true });
    yield* Effect.promise(() => vi.waitFor(() => expect(reopened.ready).toBe(true)));
    expect(reopened.expansions).toMatchObject({ bravadoBeta: false, devilSatan: true, gregalopeCE: false });
    owned = { ...owned, [communityEdition]: { owned: true } };
    expect(reopened.expansions.gregalopeCE).toBe(true);
    yield* Fiber.interrupt(reopenedSession);
  }),
);

const memoryFixture = Effect.fn("huntFixture")(function* (
  loading: Effect.Effect<HuntValues, HuntStorageError> = Effect.succeed(huntDefaults),
) {
  const saved = yield* Queue.make<Partial<HuntValues>>();
  const record = vi.fn();
  const close = vi.fn();
  const store: HuntPreferenceStore = {
    load: () => loading,
    save: (patch) => Queue.offer(saved, patch).pipe(Effect.asVoid),
    saveIfNull: (patch) => Queue.offer(saved, patch).pipe(Effect.as(patch)),
    close,
  };
  const preferences = new HuntPreferences(record, Effect.succeed(store));
  return { preferences, saved, record, close, store, start: () => Effect.forkChild(preferences.run(), { startImmediately: true }) };
});

it.effect("defers automatic changes during startup and respects saved and newly edited overrides", () =>
  Effect.gen(function* () {
    const load = yield* Deferred.make<HuntValues>();
    const f = yield* memoryFixture(Deferred.await(load));
    const active = yield* f.start();
    f.preferences.enableOwnedExpansions([
      collectionKey("devil-satan", "box"),
      collectionKey("great-game-hunter-bravado", "encore"),
      collectionKey("ccg-community-edition", "digital-files"),
    ]);
    f.preferences.setExpansion("gregalopeCE", false);
    yield* Deferred.succeed(load, { ...huntDefaults, bravadoBeta: false });
    expect(yield* Queue.take(f.saved)).toEqual({ devilSatan: true });
    expect(yield* Queue.take(f.saved)).toEqual({ gregalopeCE: false });
    expect(f.preferences.expansions).toMatchObject({ bravadoBeta: false, devilSatan: true, gregalopeCE: false });
    yield* Fiber.interrupt(active);
  }),
);

it.effect("loads saved choices, ignores invalid setters, and persists edits in order", () =>
  Effect.gen(function* () {
    const values: HuntValues = { ...huntDefaults, bravadoBeta: true, devilSatan: false, gregalopeCE: true };
    const f = yield* memoryFixture(Effect.succeed(values));
    const active = yield* f.start();
    expect(f.preferences.ready).toBe(true);
    expect(f.preferences).toMatchObject({ option: "ccg", expansions: { bravadoBeta: true, devilSatan: false, gregalopeCE: true } });
    f.preferences.setOption("invalid");
    expect(f.preferences.hasPendingChanges).toBe(false);
    f.preferences.setOption("fen");
    f.preferences.setExpansion("bravadoBeta", false);
    f.preferences.setExpansion("devilSatan", true);
    f.preferences.setExpansion("gregalopeCE", false);
    expect(f.preferences).toMatchObject({ option: "fen", expansions: { bravadoBeta: false, devilSatan: true, gregalopeCE: false } });
    expect(f.preferences.hasPendingChanges).toBe(true);
    expect(yield* Queue.take(f.saved)).toEqual({ option: "fen" });
    expect(yield* Queue.take(f.saved)).toEqual({ bravadoBeta: false });
    expect(yield* Queue.take(f.saved)).toEqual({ devilSatan: true });
    expect(yield* Queue.take(f.saved)).toEqual({ gregalopeCE: false });
    yield* Effect.yieldNow;
    expect(f.preferences.hasPendingChanges).toBe(false);
    yield* Fiber.interrupt(active);
    expect(f.close).toHaveBeenCalledOnce();
    expect(f.record).not.toHaveBeenCalled();
  }),
);

it.effect("preserves edits made before and during a delayed load and serializes slow writes", () =>
  Effect.gen(function* () {
    const load = yield* Deferred.make<HuntValues>();
    const release = yield* Deferred.make<void>();
    const started = yield* Queue.make<Partial<HuntValues>>();
    const f = yield* memoryFixture(Deferred.await(load));
    f.store.save = (patch) => Queue.offer(started, patch).pipe(Effect.andThen(Deferred.await(release)));
    f.preferences.setOption("fen");
    const active = yield* f.start();
    expect(f.preferences.ready).toBe(false);
    f.preferences.setExpansion("devilSatan", true);
    yield* Deferred.succeed(load, { ...huntDefaults, option: "ccg", bravadoBeta: true } satisfies HuntValues);
    expect(yield* Queue.take(started)).toEqual({ option: "fen" });
    expect(f.preferences.ready).toBe(true);
    expect(f.preferences).toMatchObject({ option: "fen", expansions: { bravadoBeta: true, devilSatan: true } });
    f.preferences.setOption("kekasi");
    yield* Effect.yieldNow;
    expect(yield* Queue.size(started)).toBe(0);
    expect(f.preferences.option).toBe("kekasi");
    yield* Deferred.succeed(release, undefined);
    expect(yield* Queue.take(started)).toEqual({ devilSatan: true });
    expect(yield* Queue.take(started)).toEqual({ option: "kekasi" });
    yield* Effect.yieldNow;
    expect(f.preferences.hasPendingChanges).toBe(false);
    yield* Fiber.interrupt(active);
  }),
);

it.effect("keeps edits in memory after failures and continues saving subsequent changes", () =>
  Effect.gen(function* () {
    const error = new HuntStorageError({ operation: "save", cause: "quota" });
    const f = yield* memoryFixture(Effect.fail(new HuntStorageError({ operation: "load", cause: "unavailable" })));
    const active = yield* f.start();
    expect(f.preferences).toMatchObject({ option: "ccg", expansions: { bravadoBeta: false, devilSatan: false, gregalopeCE: false } });
    expect(f.preferences.ready).toBe(true);
    expect(f.record).toHaveBeenCalledWith(expect.objectContaining({ message: "Hunt preferences could not be loaded on this device." }));
    f.store.save = () => Effect.fail(error);
    f.preferences.setOption("fen");
    yield* Effect.yieldNow;
    expect(f.preferences.option).toBe("fen");
    expect(f.preferences.hasPendingChanges).toBe(false);
    expect(f.record).toHaveBeenCalledWith(expect.objectContaining({ message: error.message }));
    f.store.save = (patch) => Queue.offer(f.saved, patch).pipe(Effect.asVoid);
    f.preferences.setExpansion("bravadoBeta", true);
    expect(yield* Queue.take(f.saved)).toEqual({ bravadoBeta: true });
    yield* Fiber.interrupt(active);
  }),
);
