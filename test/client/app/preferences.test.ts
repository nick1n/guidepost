import "fake-indexeddb/auto";
import { afterEach, vi } from "vitest";
import { it, expect } from "@effect/vitest";
import { Cause, Deferred, Effect, Exit, Fiber, Queue } from "effect";
import { AppPreferences } from "#lib/app/preferences/preferences.svelte.ts";
import { DatePreferences } from "#lib/app/preferences/date-preferences.svelte.ts";
import { DexiePreferenceStore } from "#lib/app/preferences/dexie-store.ts";
import {
  appDefaults,
  appPreferenceRecord,
  AppStorageError,
  type AppPreferenceStore,
  type AppValues,
} from "#lib/app/preferences/preference-store.ts";

import { huntDefaults, huntPreferenceRecord } from "#lib/kdm/hunt-cards/preference-store.ts";
import { databaseFixture } from "../fixtures/database.ts";

const database = databaseFixture();
afterEach(() => vi.restoreAllMocks());

function fixture() {
  const f = database();
  const first = new DexiePreferenceStore(appPreferenceRecord, f.session());
  const second = new DexiePreferenceStore(appPreferenceRecord, f.session());
  return { ...f, first, second };
}

it.effect("loads defaults without writing and persists both preferences independently of the hunt record", () =>
  Effect.gen(function* () {
    const f = fixture();
    const hunts = new DexiePreferenceStore(huntPreferenceRecord, f.session());
    yield* hunts.save({ option: "ccg" });
    expect(yield* f.first.load()).toEqual(appDefaults);
    const db = yield* f.inspect;
    expect(yield* Effect.promise(() => db.preferences.get("app"))).toBeUndefined();
    yield* f.first.save({ dateFormat: "written", glass: false });
    expect(yield* f.second.load()).toEqual({ ...appDefaults, dateFormat: "written", glass: false });
    expect(yield* hunts.load()).toEqual({ ...huntDefaults, option: "ccg" });
  }),
);

it.effect("merges currency and other preference writes across connections and persists the cleared glass override", () =>
  Effect.gen(function* () {
    const f = fixture();
    yield* f.first.load();
    yield* Effect.all([f.first.save({ dateFormat: "month-first", currency: "GBP" }), f.second.save({ glass: false })], {
      concurrency: "unbounded",
    });
    expect(yield* f.first.load()).toEqual({ ...appDefaults, dateFormat: "month-first", glass: false, currency: "GBP" });
    yield* f.second.save({ glass: null });
    expect(yield* f.first.load()).toEqual({ ...appDefaults, dateFormat: "month-first", glass: null, currency: "GBP" });
  }),
);

function memoryFixture(load: Effect.Effect<AppValues, AppStorageError>) {
  const record = vi.fn();
  const store: AppPreferenceStore = { load: () => load, save: () => Effect.void };
  const preferences = new AppPreferences(record, Effect.succeed(store));
  return { preferences, record, store, start: () => Effect.forkChild(preferences.run(), { startImmediately: true }) };
}

it.effect("preserves startup edits and serializes writes", () =>
  Effect.gen(function* () {
    const load = yield* Deferred.make<AppValues>();
    const release = yield* Deferred.make<void>();
    const started = yield* Queue.make<Partial<AppValues>>();
    const f = memoryFixture(Deferred.await(load));
    f.store.save = (patch) => Queue.offer(started, patch).pipe(Effect.andThen(Deferred.await(release)));
    const dates = new DatePreferences(f.preferences);
    dates.setDateFormat("written");
    const active = yield* f.start();
    f.preferences.save({ glass: false });
    yield* Deferred.succeed(load, { ...appDefaults, dateFormat: "day-first", glass: true });
    expect(yield* Queue.take(started)).toEqual({ dateFormat: "written" });
    expect(f.preferences).toMatchObject({ dateFormat: "written", glass: false, ready: true });
    dates.setDateFormat("invalid");
    expect(dates.dateFormat).toBe("written");
    f.preferences.save({ glass: null });
    yield* Effect.yieldNow;
    expect(yield* Queue.size(started)).toBe(0);
    yield* Deferred.succeed(release, undefined);
    expect(yield* Queue.take(started)).toEqual({ glass: false });
    expect(yield* Queue.take(started)).toEqual({ glass: null });
    yield* Effect.yieldNow;
    expect(f.preferences.hasPendingChanges).toBe(false);
    yield* Fiber.interrupt(active);
    expect(f.record).not.toHaveBeenCalled();
  }),
);

it.effect("does not apply a superseded load or notify on mixed interruption causes", () =>
  Effect.gen(function* () {
    const load = yield* Deferred.make<AppValues>();
    const f = memoryFixture(Deferred.await(load));
    const active = yield* f.start();
    f.preferences.save({ glass: false });
    yield* Fiber.interrupt(active);
    yield* Deferred.succeed(load, { ...appDefaults, dateFormat: "written", glass: true });
    expect(f.preferences).toMatchObject({ dateFormat: "iso", glass: false });
    expect(f.record).not.toHaveBeenCalled();
    const mixed = memoryFixture(
      Effect.failCause(Cause.combine(Cause.fail(new AppStorageError({ operation: "load", cause: "Denied" })), Cause.interrupt(1))),
    );
    const result = yield* Fiber.await(yield* mixed.start());
    expect(Exit.isFailure(result) && Cause.hasInterrupts(result.cause)).toBe(true);
    expect(mixed.record).not.toHaveBeenCalled();
  }),
);
