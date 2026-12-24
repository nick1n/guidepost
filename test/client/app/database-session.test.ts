import "fake-indexeddb/auto";
import { Effect, Fiber } from "effect";
import { expect, it, vi } from "vitest";
import { DatabaseSession } from "#lib/app/database-session.ts";
import { Database } from "#lib/app/database.ts";
import { databaseFixture } from "../fixtures/database.ts";

const database = databaseFixture();

it("coalesces concurrent opens and closes the connection once even during startup", async () => {
  const session = database().session();
  const first = Effect.runPromise(session.open);
  const second = Effect.runPromise(session.open);
  const closing = Effect.runPromise(session.finalize);
  const repeated = Effect.runPromise(session.finalize);
  const db = await first;
  expect(await second).toBe(db);
  await Promise.all([closing, repeated]);
  expect(db.isOpen()).toBe(false);
  await expect(Effect.runPromise(session.open)).rejects.toThrow("ended");
});

it("allows an explicit retry after a shared startup failure", async () => {
  const session = database().session();
  const open = vi.spyOn(Database.prototype, "open").mockRejectedValueOnce(new Error("unavailable"));
  try {
    await expect(Promise.all([Effect.runPromise(session.open), Effect.runPromise(session.open)])).rejects.toThrow("unavailable");
    expect(open).toHaveBeenCalledOnce();
    const db = await Effect.runPromise(session.open);
    expect(db.isOpen()).toBe(true);
    expect(db.verno).toBe(1);
    expect(await Effect.runPromise(session.open)).toBe(db);
    expect(open).toHaveBeenCalledTimes(2);
  } finally {
    open.mockRestore();
  }
});

it("releases every writer and closes the connection even if one writer fails", async () => {
  const session = new DatabaseSession(database().name);
  const db = await Effect.runPromise(session.open);
  const release = vi.fn();
  const unmount = session.registerWriter(release);
  session.registerWriter(() => {
    throw new Error("writer failure");
  });

  await expect(Effect.runPromise(session.finalize)).rejects.toThrow("writer failure");
  expect(db.isOpen()).toBe(false);
  expect(release).toHaveBeenCalledOnce();
  unmount();
  expect(release).toHaveBeenCalledOnce();
});

it("flushes registered writers and waits for work queued during shutdown", async () => {
  const fixture = database();
  const session = fixture.session();
  const sibling = fixture.session();
  const removed = vi.fn();
  const dispose = session.registerWriter(removed);
  dispose();
  dispose();
  const gate = Promise.withResolvers<void>();
  session.registerWriter(() => {
    session.waitFor(
      Effect.runFork(
        Effect.promise(() => gate.promise).pipe(
          Effect.andThen(
            session.run(
              (db) => db.preferences.put({ glass: true }, "app"),
              (cause) => cause,
            ),
          ),
        ),
      ),
    );
  });
  const closed = Effect.runPromise(session.finalize);
  const repeated = Effect.runFork(session.finalize);
  expect(repeated.pollUnsafe()).toBeUndefined();
  gate.resolve();
  await closed;
  await Effect.runPromise(Fiber.join(repeated));
  expect(removed).toHaveBeenCalledOnce();
  // Reopen from a separate app to verify the last write reached IndexedDB.
  const other = await Effect.runPromise(sibling.open);
  expect(await other.preferences.get("app")).toEqual({ glass: true });
});

it("interrupts the caller but drains its in-flight transaction before closing", async () => {
  const session = database().session();
  const started = Promise.withResolvers<Database>();
  const finish = Promise.withResolvers<void>();
  const draining = Promise.withResolvers<void>();
  session.registerWriter(() => draining.resolve());
  const write = session.run(
    async (db) => {
      started.resolve(db);
      await finish.promise;
      return db.preferences.put({ glass: true }, "app");
    },
    (cause) => cause,
  );
  const worker = Effect.runFork(write.pipe(Effect.ensuring(session.finalize)));
  const db = await started.promise;
  const stop = Effect.runPromise(Fiber.interrupt(worker));
  await draining.promise;
  expect(db.isOpen()).toBe(true);
  finish.resolve();
  await stop;
  expect(db.isOpen()).toBe(false);
});

it("skips a queued operation when interrupted before the connection is ready", async () => {
  const session = database().session();
  const operation = vi.fn(async () => 1);
  const worker = Effect.runFork(session.run(operation, (cause) => cause));
  await Effect.runPromise(Fiber.interrupt(worker));
  await Effect.runPromise(session.open);
  expect(operation).not.toHaveBeenCalled();
});

it("finishes a write submitted before shutdown even if opening is still pending", async () => {
  const f = database();
  const session = f.session();
  const write = Effect.runPromise(
    session.run(
      (db) => db.preferences.put({ glass: false }, "app"),
      (cause) => cause,
    ),
  );
  await Effect.runPromise(session.finalize);
  await write;
  const db = await Effect.runPromise(f.inspect);
  expect(await db.preferences.get("app")).toEqual({ glass: false });
});
