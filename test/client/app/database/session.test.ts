import "fake-indexeddb/auto";
import { Effect, Fiber } from "effect";
import { expect, it, vi } from "vitest";
import Dexie from "dexie";
import { DatabaseService, DatabaseSession } from "#lib/app/database/session.ts";
import { Database } from "#lib/app/database/schema.ts";
import { databaseFixture } from "../../fixtures/database.ts";

const database = databaseFixture();

it("drains a write queued while shutdown waits for a standalone open", async () => {
  const f = database();
  const session = f.session();
  const opening = Effect.runPromise(session.open);
  const closing = Effect.runPromise(session.finalize);
  const gate = Promise.withResolvers<void>();
  const saving = Effect.runPromise(
    session.run(
      async (db) => {
        await gate.promise;
        return db.preferences.put({ glass: false }, "app");
      },
      (cause) => cause,
    ),
  );
  const db = await opening;
  gate.resolve();
  await Promise.all([saving, closing]);
  expect(db.isOpen()).toBe(false);
  expect(session.hasPendingWrites).toBe(false);
  const reopened = await Effect.runPromise(f.inspect);
  expect(await reopened.preferences.get("app")).toEqual({ glass: false });
});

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
  await expect(Effect.runPromise(session.open)).rejects.toThrow("ended");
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

it("reconnects once after a dropped connection without losing saved data", async () => {
  const session = database().session();
  const db = await Effect.runPromise(session.open);
  await db.preferences.put({ glass: true }, "app");
  db.close();
  const [first, second] = await Promise.all([Effect.runPromise(session.open), Effect.runPromise(session.open)]);
  expect(first).not.toBe(db);
  expect(second).toBe(first);
  expect(await first.preferences.get("app")).toEqual({ glass: true });
});

it("rejects stale work after a disconnected tab misses a same-version reset", async () => {
  const f = database();
  const stale = f.session();
  const original = await Effect.runPromise(stale.open);
  original.close();
  await Dexie.delete(f.name);
  const replacement = await Effect.runPromise(f.session().open);
  const write = vi.fn((db: Database) => db.preferences.put({ glass: true }, "app"));
  await expect(Effect.runPromise(stale.run(write, (cause) => cause))).rejects.toThrow("Reload");
  expect(write).not.toHaveBeenCalled();
  expect(await replacement.preferences.get("app")).toBeUndefined();
  await expect(Effect.runPromise(stale.open)).rejects.toThrow("Reload");
});

it("does not create a missing identity when reconnecting", async () => {
  const f = database();
  const tab = f.session();
  const db = await Effect.runPromise(tab.open);
  const other = await Effect.runPromise(f.session().open);
  db.close();
  await other.preferences.clear();
  await expect(Effect.runPromise(tab.open)).rejects.toThrow("Reload");
  expect(await other.preferences.count()).toBe(0);
});

it("shares one identity across simultaneous first opens and independent reconnects", async () => {
  const f = database();
  const tabs = [f.session(), f.session()];
  const connections = await Promise.all(tabs.map((tab) => Effect.runPromise(tab.open)));
  for (const db of connections) db.close();
  const [first, second] = await Promise.all(tabs.map((tab) => Effect.runPromise(tab.open)));
  await first.preferences.put({ glass: true }, "app");
  expect(await second.preferences.get("app")).toEqual({ glass: true });
});

it.each(["delete", "upgrade", "delete while disconnected"])("requires reload after another tab performs %s", async (action) => {
  const f = database();
  const session = f.session();
  const db = await Effect.runPromise(session.open);
  if (action === "delete while disconnected") db.close();
  if (action === "upgrade") {
    const upgraded = new Dexie(f.name);
    upgraded.version(4).stores({ future: "id" });
    await upgraded.open();
    upgraded.close();
  } else await Dexie.delete(f.name);
  const write = vi.fn(async () => 1);
  await expect(Effect.runPromise(session.run(write, (cause) => cause))).rejects.toThrow("Reload");
  await expect(Effect.runPromise(session.open)).rejects.toThrow("Reload");
  expect(write).not.toHaveBeenCalled();
  expect((await indexedDB.databases()).find((entry) => entry.name === f.name)?.version).toBe(action === "upgrade" ? 40 : undefined);
});

it("shares the scoped service across workers and closes it on layer release", async () => {
  const session = database().session();
  const borrow = Effect.gen(function* () {
    const shared = yield* DatabaseService;
    expect(shared).toBe(session);
    return yield* shared.open;
  });
  const [first, second] = await Effect.runPromise(
    Effect.all([borrow, borrow], { concurrency: "unbounded" }).pipe(Effect.provide(DatabaseService.layer(session))),
  );
  expect(first).toBe(second);
  expect(first.isOpen()).toBe(false);
});

it("counts interrupted writes until they settle and excludes reads from reload guards", async () => {
  const session = database().session();
  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const read = Effect.runPromise(
    session.run(
      () => finish.promise,
      (cause) => cause,
      { readOnly: true },
    ),
  );
  expect(session.hasPendingWrites).toBe(false);
  const writer = Effect.runFork(
    session.run(
      () => {
        started.resolve();
        return finish.promise;
      },
      (cause) => cause,
    ),
  );
  await started.promise;
  await Effect.runPromise(Fiber.interrupt(writer));
  expect(session.hasPendingWrites).toBe(true);
  finish.resolve();
  await read;
  expect(session.hasPendingWrites).toBe(false);
});
