import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, vi } from "vitest";
import { expect, it } from "@effect/vitest";
import { Cause, Deferred, Effect, Exit, Fiber, Result, Schema } from "effect";
import { Database } from "#lib/app/database/schema.ts";
import { DexiePreferenceStore } from "#lib/app/preferences/dexie-store.ts";
import { appDefaults, appPreferenceRecord } from "#lib/app/preferences/preference-store.ts";
import { huntDefaults, huntPreferenceRecord } from "#lib/kdm/hunt-cards/preference-store.ts";
import { showdownDefaults, showdownPreferenceRecord } from "#lib/kdm/showdown/preference-store.ts";
import { databaseFixture } from "../fixtures/database.ts";

const database = databaseFixture();
afterEach(() => vi.restoreAllMocks());
const nonRecords = [new Date(0), new Map([["glass", false]]), new Set(["fen"]), new Uint8Array([1, 2])];
function fixture() {
  const f = database();
  const session = f.session();
  const app = new DexiePreferenceStore(appPreferenceRecord, session);
  const hunt = new DexiePreferenceStore(huntPreferenceRecord, session);
  return { ...f, app, hunt, session };
}

it.effect("requires reload for preference reads and writes after cross-tab deletion", () =>
  Effect.gen(function* () {
    const { session, name, app } = fixture();
    yield* session.open;
    yield* Effect.promise(() => Dexie.delete(name));
    const error = { _tag: "AppStorageError", message: expect.stringContaining("Reload") };
    expect(yield* Effect.flip(app.load())).toMatchObject({ ...error, operation: "load" });
    expect(yield* Effect.flip(app.save({ glass: true }))).toMatchObject({ ...error, operation: "save" });
  }),
);

it.effect("defers preference reads and writes and retains bound methods", () =>
  Effect.gen(function* () {
    const f = fixture();
    const open = vi.spyOn(Database.prototype, "open");
    const { load, save } = f.app;
    const loading = load();
    const saving = save({});
    expect(open).not.toHaveBeenCalled();
    const db = yield* f.inspect;
    expect(yield* Effect.promise(() => db.preferences.get("app"))).toBeUndefined();
    yield* loading;
    expect(yield* Effect.promise(() => db.preferences.get("app"))).toBeUndefined();
    yield* saving;
    expect(yield* Effect.promise(() => db.preferences.get("app"))).toEqual(yield* load());
  }),
);

it.effect("maps open failures to the requesting feature and allows retries", () =>
  Effect.gen(function* () {
    const { session, hunt } = fixture();
    const showdown = new DexiePreferenceStore(showdownPreferenceRecord, session);
    const cause = new Error("Storage unavailable");
    vi.spyOn(Database.prototype, "open").mockRejectedValueOnce(cause).mockRejectedValueOnce(cause);
    expect(yield* Effect.flip(showdown.load())).toMatchObject({ _tag: "ShowdownStorageError", operation: "load", cause });
    expect(yield* Effect.flip(hunt.save({ option: "ccg" }))).toMatchObject({ _tag: "HuntStorageError", operation: "save", cause });
    yield* hunt.save({ option: "ccg" });
    expect((yield* hunt.load()).option).toBe("ccg");
  }),
);

it.effect("does not write preferences when interrupted during opening", () =>
  Effect.gen(function* () {
    const f = database();
    const db = yield* f.inspect;
    const started = yield* Deferred.make<void>();
    const release = yield* Deferred.make<void>();
    const session = f.session();
    const store = new DexiePreferenceStore(huntPreferenceRecord, session);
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
    expect(yield* Effect.promise(() => db.preferences.get("hunt"))).toBeUndefined();
  }),
);

it("defaults absent known fields while validating every present field", () => {
  expect(appPreferenceRecord.decode({})).toEqual(Result.succeed(appDefaults));
  expect(appPreferenceRecord.decode({ dateFormat: "written" })).toEqual(Result.succeed({ ...appDefaults, dateFormat: "written" }));
  expect(appPreferenceRecord.decode({ glass: false })).toEqual(Result.succeed({ ...appDefaults, glass: false }));
  expect(appPreferenceRecord.decode({ visualQuality: "high" })).toEqual(Result.succeed({ ...appDefaults, visualQuality: "high" }));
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
    { visualQuality: "invalid" },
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

it.effect("preserves unknown fields on partial saves without rewriting on load", () =>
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
    const { inspect, app } = fixture();
    const db = yield* inspect;
    for (const malformed of [new Map(), { glass: undefined }]) {
      yield* Effect.promise(() => db.preferences.put(malformed, "app"));
      expect(yield* app.load().pipe(Effect.flip)).toMatchObject({ _tag: "AppStorageError", operation: "load" });
      expect(yield* app.save({ glass: true }).pipe(Effect.flip)).toMatchObject({
        _tag: "AppStorageError",
        operation: "save",
        cause: expect.any(Schema.SchemaError),
      });
      expect(yield* Effect.promise(() => db.preferences.get("app"))).toEqual(malformed);
    }
  }),
);
