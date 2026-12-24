import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, vi } from "vitest";
import { expect, it } from "@effect/vitest";
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { DATABASE_NAME } from "#lib/constants.ts";
import { deleteSavedDatabase, resetSavedData } from "#lib/app/database/reset.ts";

afterEach(async () => {
  vi.restoreAllMocks();
  await Dexie.delete(DATABASE_NAME);
});

it.effect("does not reload after deletion fails", () =>
  Effect.gen(function* () {
    vi.spyOn(indexedDB, "deleteDatabase").mockImplementationOnce(() => {
      throw new Error("Storage unavailable");
    });
    let reloaded = false;
    const reset = resetSavedData({
      prepare: Effect.void,
      stop: Effect.void,
      reload: Effect.sync(() => {
        reloaded = true;
      }),
    });
    const error = yield* reset.pipe(Effect.flip);
    expect(error._tag).toBe("ResetError");
    expect(error.cause).toEqual(new Error("Storage unavailable"));
    expect(reloaded).toBe(false);
    yield* reset;
    expect(reloaded).toBe(true);
  }),
);

it.effect("defers reset and waits for storage shutdown before deleting and reloading", () =>
  Effect.gen(function* () {
    const stopping = yield* Deferred.make<void>();
    const stopped = yield* Deferred.make<void>();
    const events: string[] = [];
    const db = new Dexie(DATABASE_NAME);
    db.version(1).stores({ records: "id" });
    yield* Effect.promise(() => db.open());
    const reset = resetSavedData({
      prepare: Effect.sync(() => {
        events.push("prepare");
      }),
      stop: Effect.gen(function* () {
        yield* Deferred.succeed(stopping, undefined);
        yield* Deferred.await(stopped);
        db.close();
        events.push("stop");
      }),
      reload: Effect.gen(function* () {
        expect(yield* Effect.promise(() => indexedDB.databases())).toEqual([]);
        events.push("reload");
      }),
    });
    expect(events).toEqual([]);
    const fiber = yield* reset.pipe(Effect.forkScoped);
    yield* Deferred.await(stopping);
    expect((yield* Effect.promise(() => indexedDB.databases())).map((db) => db.name)).toContain(DATABASE_NAME);
    yield* Deferred.succeed(stopped, undefined);
    yield* Fiber.join(fiber);
    expect(events).toEqual(["prepare", "stop", "reload"]);
  }),
);

it.effect("interruption during shutdown prevents deletion and reload", () =>
  Effect.gen(function* () {
    const started = yield* Deferred.make<void>();
    let reloaded = false;
    const deletion = vi.spyOn(indexedDB, "deleteDatabase");
    const fiber = yield* resetSavedData({
      prepare: Effect.void,
      stop: Deferred.succeed(started, undefined).pipe(Effect.andThen(Effect.never)),
      reload: Effect.sync(() => {
        reloaded = true;
      }),
    }).pipe(Effect.forkScoped);
    yield* Deferred.await(started);
    yield* Fiber.interrupt(fiber);
    const exit = yield* Fiber.await(fiber);
    expect(Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause)).toBe(true);
    expect(deletion).not.toHaveBeenCalled();
    expect(reloaded).toBe(false);
  }),
);

it("deletes all Guidepost records while preserving other databases on the same origin", async () => {
  const guidepost = new Dexie(DATABASE_NAME);
  guidepost.version(1).stores({ records: "id" });
  const other = new Dexie("guidepost-other-app");
  other.version(1).stores({ records: "id" });
  try {
    await guidepost.table("records").bulkPut([{ id: "guest" }, { id: "other-owner" }]);
    guidepost.close();
    await other.table("records").put({ id: "saved" });
    await Effect.runPromise(deleteSavedDatabase());
    expect(await indexedDB.databases()).toEqual([{ name: other.name, version: 10 }]);
    expect(await other.table("records").get("saved")).toEqual({ id: "saved" });
  } finally {
    guidepost.close();
    await other.delete();
  }
});

it("reports a blocked deletion and reloads when the original deletion finishes", async () => {
  const connection = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const blocked = Promise.withResolvers<void>();
  const deletion = vi.spyOn(indexedDB, "deleteDatabase");
  const reload = vi.fn();
  const reset = Effect.runPromise(
    resetSavedData({
      prepare: Effect.void,
      stop: Effect.void,
      reload: Effect.sync(reload),
      onBlocked: () => blocked.resolve(),
    }),
  );
  try {
    await Promise.race([blocked.promise, reset]);
    expect(reload).not.toHaveBeenCalled();
    expect(await indexedDB.databases()).toEqual([{ name: DATABASE_NAME, version: 1 }]);
  } finally {
    connection.close();
    await reset;
  }
  expect(await indexedDB.databases()).toEqual([]);
  expect(deletion).toHaveBeenCalledTimes(1);
  expect(reload).toHaveBeenCalledOnce();
});
