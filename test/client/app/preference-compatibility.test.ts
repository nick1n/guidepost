import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, vi } from "vitest";
import { expect, it } from "@effect/vitest";
import { Cause, Deferred, Effect, Exit, Fiber, Result, Schema } from "effect";
import type { DatabaseSession } from "#lib/app/database/session.ts";
import { Database } from "#lib/app/database/schema.ts";
import { DexiePreferenceStore } from "#lib/app/preferences/dexie-store.ts";
import { appDefaults, appPreferenceRecord, type AppStorageError } from "#lib/app/preferences/preference-store.ts";
import { huntDefaults, huntPreferenceRecord, type HuntStorageError } from "#lib/kdm/hunt-cards/preference-store.ts";
import { showdownDefaults, showdownPreferenceRecord, type ShowdownStorageError } from "#lib/kdm/showdown/preference-store.ts";
import { databaseFixture } from "../fixtures/database.ts";

const database = databaseFixture();
afterEach(() => vi.restoreAllMocks());
const nonRecords = [new Date(0), new Map([["glass", false]]), new Set(["fen"]), new Uint8Array([1, 2])];
const stores = [
  { name: "app", create: (session: DatabaseSession) => new DexiePreferenceStore(appPreferenceRecord, session), tag: "AppStorageError" },
  { name: "hunt", create: (session: DatabaseSession) => new DexiePreferenceStore(huntPreferenceRecord, session), tag: "HuntStorageError" },
  {
    name: "showdown",
    create: (session: DatabaseSession) => new DexiePreferenceStore(showdownPreferenceRecord, session),
    tag: "ShowdownStorageError",
  },
] as const;

it.effect.each(stores)("requires reload for $name preferences after cross-tab deletion", ({ create, tag }) =>
  Effect.gen(function* () {
    const f = database();
    const session = f.session();
    const store = create(session);
    yield* session.open;
    yield* Effect.promise(() => Dexie.delete(f.name));
    for (const operation of ["load", "save"] as const) {
      const action: Effect.Effect<unknown, AppStorageError | HuntStorageError | ShowdownStorageError> =
        operation === "load" ? store.load() : store.save({});
      expect(yield* Effect.flip(action)).toMatchObject({ _tag: tag, operation, message: expect.stringContaining("Reload") });
    }
  }),
);

function fixture() {
  const f = database();
  const session = f.session();
  const app = new DexiePreferenceStore(appPreferenceRecord, session);
  const hunt = new DexiePreferenceStore(huntPreferenceRecord, session);
  return { ...f, app, hunt };
}

it.effect.each(stores)("defers $name reads and writes and retains bound methods", ({ name, create }) =>
  Effect.gen(function* () {
    const f = database();
    const store = create(f.session());
    const open = vi.spyOn(Database.prototype, "open");
    const { load, save } = store;
    const loading = load();
    const saving = save({});
    expect(open).not.toHaveBeenCalled();
    const db = yield* f.inspect;
    expect(yield* Effect.promise(() => db.preferences.get(name))).toBeUndefined();
    yield* loading;
    expect(yield* Effect.promise(() => db.preferences.get(name))).toBeUndefined();
    yield* saving;
    expect(yield* Effect.promise(() => db.preferences.get(name))).toEqual(yield* load());
  }),
);

it.effect.each(stores)("maps $name open failures to feature errors and allows retry", ({ create, tag }) =>
  Effect.gen(function* () {
    const f = database();
    const store = create(f.session());
    const failure = new Error("Storage unavailable");
    const open = vi.spyOn(Database.prototype, "open");
    for (const operation of ["load", "save"] as const) {
      open.mockRejectedValueOnce(failure);
      const action: Effect.Effect<unknown, AppStorageError | HuntStorageError | ShowdownStorageError> =
        operation === "load" ? store.load() : store.save({});
      expect(yield* Effect.flip(action)).toMatchObject({ _tag: tag, operation, cause: failure });
    }
    yield* store.save({});
    expect(yield* store.load()).toBeDefined();
  }),
);

it.effect.each(stores)("does not write $name preferences when interrupted during opening", ({ name, create }) =>
  Effect.gen(function* () {
    const f = database();
    const db = yield* f.inspect;
    const started = yield* Deferred.make<void>();
    const release = yield* Deferred.make<void>();
    const session = f.session();
    const store = create(session);
    const open = Database.prototype.open;
    vi.spyOn(Database.prototype, "open").mockImplementationOnce(function (this: Database) {
      Effect.runSync(Deferred.succeed(started, undefined));
      return Dexie.Promise.resolve(Effect.runPromise(Deferred.await(release))).then(() => open.call(this));
    });
    const saving = yield* Effect.forkChild(store.save({}));
    yield* Deferred.await(started);
    yield* Fiber.interrupt(saving);
    const exit = yield* Fiber.await(saving);
    expect(Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause)).toBe(true);
    yield* Deferred.succeed(release, undefined);
    yield* session.open;
    expect(yield* Effect.promise(() => db.preferences.get(name))).toBeUndefined();
  }),
);

it("defaults absent known fields while validating every present field", () => {
  expect(appPreferenceRecord.decode({})).toEqual(Result.succeed(appDefaults));
  expect(appPreferenceRecord.decode({ dateFormat: "written" })).toEqual(Result.succeed({ ...appDefaults, dateFormat: "written" }));
  expect(appPreferenceRecord.decode({ glass: false })).toEqual(Result.succeed({ ...appDefaults, glass: false }));
  expect(huntPreferenceRecord.decode({})).toEqual(Result.succeed(huntDefaults));
  for (const [key, value] of Object.entries(huntDefaults)) {
    expect(huntPreferenceRecord.decode({ [key]: value })).toEqual(Result.succeed(huntDefaults));
  }
  for (const input of [null, true, 1, "preferences", [], ["ccg"], ...nonRecords]) {
    expect(Result.isFailure(appPreferenceRecord.decode(input))).toBe(true);
    expect(Result.isFailure(huntPreferenceRecord.decode(input))).toBe(true);
  }
  for (const input of [
    { dateFormat: undefined },
    { dateFormat: "future" },
    { glass: undefined },
    { glass: "false" },
    { currency: "invalid" },
    { currency: undefined },
    { density: "wide" },
  ]) {
    expect(Result.isFailure(appPreferenceRecord.decode(input))).toBe(true);
  }
  for (const key of Object.keys(huntDefaults)) {
    for (const value of [undefined, 1, "invalid"]) {
      expect(Result.isFailure(huntPreferenceRecord.decode({ [key]: value }))).toBe(true);
    }
  }
  expect(Result.isFailure(huntPreferenceRecord.decode({ option: null }))).toBe(true);
});

it.effect("preserves Showdown fields written by another connection and defaults missing fields", () =>
  Effect.gen(function* () {
    const f = database();
    const first = new DexiePreferenceStore(showdownPreferenceRecord, f.session());
    const second = new DexiePreferenceStore(showdownPreferenceRecord, f.session());
    const db = yield* f.inspect;
    const saved = { snap: "center", future: "setting" } as const;
    yield* Effect.promise(() => db.preferences.put(saved, "showdown"));
    expect(yield* first.load()).toEqual({ ...showdownDefaults, ...saved });
    expect(yield* Effect.promise(() => db.preferences.get("showdown"))).toEqual(saved);
    yield* Effect.all([first.save({ snap: "right" }), second.save({ borderLightness: 0, foregroundLightness: 100 })], {
      concurrency: "unbounded",
    });
    expect(yield* second.load()).toEqual({
      ...showdownDefaults,
      ...saved,
      snap: "right",
      borderLightness: 0,
      foregroundLightness: 100,
    });
    for (const input of [{ snap: null }, { borderLightness: -1 }, { foregroundLightness: 101 }, { backgroundLightness: 50.5 }]) {
      expect(Result.isFailure(showdownPreferenceRecord.decode(input))).toBe(true);
    }
  }),
);

it.effect("loads older records without rewriting and preserves future fields on partial saves", () =>
  Effect.gen(function* () {
    const { inspect, app, hunt } = fixture();
    const appRecord = { dateFormat: "day-first", future: { enabled: true } };
    const huntRecord = { option: "fen", bravadoBeta: false, gregalopeCE: true, future: ["new", "setting"] };
    const db = yield* inspect;
    yield* Effect.promise(() => db.preferences.put(appRecord, "app"));
    yield* Effect.promise(() => db.preferences.put(huntRecord, "hunt"));
    expect(yield* app.load()).toEqual({ ...appDefaults, ...appRecord });
    expect(yield* hunt.load()).toEqual({ ...huntDefaults, ...huntRecord });
    expect(yield* Effect.promise(() => db.preferences.get("app"))).toEqual(appRecord);
    expect(yield* Effect.promise(() => db.preferences.get("hunt"))).toEqual(huntRecord);
    yield* Effect.all([app.save({ glass: false }), hunt.save({ devilSatan: true })], { concurrency: "unbounded" });
    expect(yield* Effect.promise(() => db.preferences.get("app"))).toEqual({ ...appDefaults, ...appRecord, glass: false });
    expect(yield* Effect.promise(() => db.preferences.get("hunt"))).toEqual({ ...huntDefaults, ...huntRecord, devilSatan: true });
  }),
);

it.effect("rejects malformed present values with feature errors and leaves stored data untouched", () =>
  Effect.gen(function* () {
    const { inspect, app, hunt } = fixture();
    const db = yield* inspect;
    for (const malformed of [[], "invalid", { glass: undefined }, { dateFormat: "invalid" }, ...nonRecords]) {
      yield* Effect.promise(() => db.preferences.put(malformed, "app"));
      expect(yield* app.load().pipe(Effect.flip)).toMatchObject({ _tag: "AppStorageError", operation: "load" });
      expect(yield* app.save({ glass: true }).pipe(Effect.flip)).toMatchObject({
        _tag: "AppStorageError",
        operation: "save",
        cause: expect.any(Schema.SchemaError),
      });
      expect(yield* Effect.promise(() => db.preferences.get("app"))).toEqual(malformed);
    }
    for (const malformed of [[], false, { option: undefined }, { bravadoBeta: "false" }, ...nonRecords]) {
      yield* Effect.promise(() => db.preferences.put(malformed, "hunt"));
      expect(yield* hunt.load().pipe(Effect.flip)).toMatchObject({ _tag: "HuntStorageError", operation: "load" });
      expect(yield* hunt.save({ option: "ccg" }).pipe(Effect.flip)).toMatchObject({
        _tag: "HuntStorageError",
        operation: "save",
        cause: expect.any(Schema.SchemaError),
      });
      expect(yield* Effect.promise(() => db.preferences.get("hunt"))).toEqual(malformed);
    }
  }),
);
