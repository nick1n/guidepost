import "fake-indexeddb/auto";
import Dexie from "dexie";
import { IDBObjectStore } from "fake-indexeddb";
import { afterEach, vi } from "vitest";
import { it, expect } from "@effect/vitest";
import { Deferred, Effect, Fiber, Queue, Stream } from "effect";
import { TestClock } from "effect/testing";
import type { EntryRow } from "#lib/app/database/schema.ts";
import { DexieStore } from "#lib/kdm/collection/state/dexie-store.ts";
import { OptimisticStore } from "#lib/kdm/collection/state/optimistic-store.ts";
import { StoreError } from "#lib/kdm/collection/state/collection-store.ts";
import catalogJson from "#static/kdm/catalog/data.json";
import { collectionKey, entryId, type Catalog } from "#lib/types/index.ts";
import { databaseFixture } from "../fixtures/database.ts";

const data = catalogJson as Catalog;

const database = databaseFixture();
afterEach(() => vi.restoreAllMocks());

function fixture() {
  const f = database();
  const make = (ownerId = "guest", session = f.session()) => new DexieStore(session, ownerId);
  return { ...f, make };
}

const coreEdition = data.content.core.editions?.find((edition) => edition.label === "1.6");
if (!coreEdition) throw new Error("Core 1.6 edition is missing from the catalog");
const core = collectionKey("core", coreEdition.id);
const resin = collectionKey("core", "test-resin-edition-id");

it.effect("rejects a display key as a separate acquisition", () =>
  Effect.gen(function* () {
    const f = fixture();
    const store = f.make();
    yield* store.load();
    const key = collectionKey("kingdom-death-simulator", "dwelling-key");
    expect((yield* Effect.flip(store.save({ [key]: { owned: true } }))).reason).toBe("invalid-data");
    expect(yield* store.load()).toEqual({});
  }),
);

it.effect("writes only changed entries and removes only entries absent from the next snapshot", () =>
  Effect.gen(function* () {
    const f = fixture();
    const store = f.make();
    yield* store.load();
    yield* store.save({ [core]: { owned: true }, [resin]: { wished: true } });
    const puts: EntryRow[] = [];
    const deletes: (IDBValidKey | IDBKeyRange)[] = [];
    const originalPut = IDBObjectStore.prototype.put;
    const originalDelete = IDBObjectStore.prototype.delete;
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, value, key) {
      if (this.name === "entries") puts.push(value);
      return originalPut.call(this, value, key);
    });
    vi.spyOn(IDBObjectStore.prototype, "delete").mockImplementation(function (this: IDBObjectStore, key) {
      if (this.name === "entries") deletes.push(key);
      return originalDelete.call(this, key);
    });
    yield* store.save({ [core]: { owned: true }, [resin]: { wished: true } });
    expect(puts).toEqual([]);
    expect(deletes).toEqual([]);
    yield* store.save({ [core]: { owned: true }, [resin]: { wished: true, copyNumber: 15 } });
    expect(puts).toEqual([
      expect.objectContaining({ id: entryId("guest", "core", "test-resin-edition-id"), state: { wished: true, copyNumber: 15 } }),
    ]);
    expect(deletes).toEqual([]);
    puts.length = 0;
    yield* store.save({ [core]: { owned: true } });
    expect(puts).toEqual([]);
    expect(deletes).toEqual([entryId("guest", "core", "test-resin-edition-id")]);
    expect(yield* store.load()).toEqual({ [core]: { owned: true } });
    const db = yield* f.inspect;
    expect(db.table("entries").schema.indexes.map((index) => index.name)).toEqual(["ownerId"]);
  }),
);

// Dexie's observable uses real IndexedDB callbacks and timers.
it.live("observes remote revisions while accepting local saves and isolating other owners", () =>
  Effect.gen(function* () {
    const f = fixture();
    const local = f.make();
    const remote = f.make();
    const account = f.make("account");
    yield* local.load();
    yield* remote.load();
    yield* account.load();
    const changes = yield* Queue.make<boolean>();
    const watcher = yield* Effect.forkChild(local.changes.pipe(Stream.runForEach((stale) => Queue.offer(changes, stale))));
    expect(yield* Queue.take(changes)).toBe(false);
    yield* local.save({ [core]: { owned: true } });
    expect(yield* Queue.take(changes)).toBe(false);
    yield* account.save({ [core]: { wished: true } });
    yield* local.save({ [core]: { owned: true, copyNumber: 1 } });
    expect(yield* Queue.take(changes)).toBe(false);
    yield* remote.load();
    yield* remote.save({ [core]: { owned: true, copyNumber: 2 } });
    expect(yield* Queue.take(changes)).toBe(true);
    expect((yield* Effect.flip(local.save({}))).reason).toBe("stale");
    expect(yield* local.load()).toEqual({ [core]: { owned: true, copyNumber: 2 } });
    yield* local.save({ [core]: { owned: true, copyNumber: 3 } });
    expect(yield* Queue.take(changes)).toBe(false);
    yield* Fiber.interrupt(watcher);
  }),
);

it.effect("reconnects observation after each disconnect and rechecks revisions missed while closed", () =>
  Effect.gen(function* () {
    const f = fixture();
    const session = f.session();
    const local = f.make("guest", session);
    const remote = f.make();
    yield* local.load();
    yield* remote.load();
    const original = yield* session.open;
    const unsubscribe = vi.spyOn(original.on("close"), "unsubscribe");
    const changes = yield* Queue.make<boolean>();
    const watcher = yield* Effect.forkChild(local.changes.pipe(Stream.runForEach((stale) => Queue.offer(changes, stale))));

    expect(yield* Queue.take(changes)).toBe(false);
    const reconnect = vi.spyOn(indexedDB, "databases").mockRejectedValueOnce(new Error("Temporary database enumeration failure"));
    original.close();
    yield* remote.save({ [core]: { owned: true } });
    yield* TestClock.adjust("150 millis");
    expect(yield* Queue.take(changes)).toBe(true);
    expect(reconnect).toHaveBeenCalledTimes(2);
    expect(unsubscribe).toHaveBeenCalledOnce();

    expect(yield* local.load()).toEqual({ [core]: { owned: true } });
    const reopened = yield* session.open;
    expect(reopened).not.toBe(original);
    reopened.close();
    yield* TestClock.adjust("50 millis");
    expect(yield* Queue.take(changes)).toBe(false);
    const current = yield* session.open;
    expect(current).not.toBe(reopened);
    const stopWatching = vi.spyOn(current.on("close"), "unsubscribe");
    yield* Fiber.interrupt(watcher);
    expect(stopWatching).toHaveBeenCalledOnce();
  }),
);

it.effect("reports unavailable storage after the observer exhausts reconnection attempts", () =>
  Effect.gen(function* () {
    const f = fixture();
    const session = f.session();
    const store = f.make("guest", session);
    yield* store.load();
    const db = yield* session.open;
    const ready = yield* Deferred.make<void>();
    const watcher = yield* Effect.forkChild(
      store.changes.pipe(
        Stream.runForEach(() => Deferred.succeed(ready, undefined)),
        Effect.flip,
      ),
    );
    yield* Deferred.await(ready);
    const failure = new Error("Unable to list databases");
    const reconnect = vi.spyOn(indexedDB, "databases").mockRejectedValue(failure);
    db.close();
    yield* TestClock.adjust("350 millis");
    expect(yield* Fiber.join(watcher)).toMatchObject({ reason: "unavailable", cause: failure });
    expect(reconnect).toHaveBeenCalledTimes(3);
  }),
);

it.effect("persists edition ownership, wishlist, and copy numbers across connections", () =>
  Effect.gen(function* () {
    const f = fixture();
    const session = f.session();
    const first = f.make("guest", session);
    expect(yield* first.load()).toEqual({});
    const state = { [core]: { owned: true, wished: false, copyNumber: 0 }, [resin]: { wished: true, copyNumber: 9999 } };
    const { save } = first;
    yield* save(state);
    yield* session.finalize;
    const reopened = f.make();
    expect(yield* reopened.load()).toEqual(state);
    yield* reopened.save({ [resin]: { owned: true } });
    expect(yield* reopened.load()).toEqual({ [resin]: { owned: true } });
    yield* reopened.clear();
    expect(yield* reopened.load()).toEqual({});
  }),
);

it.effect("persists a missing-only edition override across connections", () =>
  Effect.gen(function* () {
    const f = fixture();
    const session = f.session();
    const first = f.make("guest", session);
    yield* first.load();
    yield* first.save({ [core]: { missing: true } });
    yield* session.finalize;

    const reopened = f.make();
    expect(yield* reopened.load()).toEqual({ [core]: { missing: true } });
    yield* reopened.save({ [core]: { missing: false } });
    expect(yield* reopened.load()).toEqual({ [core]: { missing: false } });
  }),
);

it.effect("sparse optimistic edits remove rows through the snapshot deletion path", () =>
  Effect.gen(function* () {
    const f = fixture();
    const store = f.make();
    yield* store.load();
    yield* store.save({ [core]: { owned: true }, [resin]: { missing: true } });
    const writer = new OptimisticStore(store, yield* store.load(), () => {});
    yield* writer.saveMany({ [core]: { owned: false }, [resin]: { missing: false } });
    expect(yield* store.load()).toEqual({});
    const db = yield* f.inspect;
    expect(yield* Effect.promise(() => db.table("entries").count())).toBe(0);
    const reopened = f.make();
    expect(yield* reopened.load()).toEqual({});
  }),
);

it.effect("isolates owners and retains stable entry identities when selections change", () =>
  Effect.gen(function* () {
    const f = fixture();
    const guest = f.make();
    const account = f.make("account");
    yield* guest.load();
    yield* account.load();
    yield* guest.save({ [core]: { owned: true } });
    yield* account.save({ [core]: { wished: true } });
    const db = yield* f.inspect;
    const firstIds = yield* Effect.promise(() => db.table("entries").toCollection().primaryKeys());
    expect(firstIds.sort()).toEqual([entryId("guest", "core", coreEdition.id), entryId("account", "core", coreEdition.id)].sort());
    expect(yield* Effect.promise(() => db.table("entries").get(entryId("guest", "core", coreEdition.id)))).toMatchObject({
      contentId: "core",
      editionId: coreEdition.id,
    });
    yield* guest.save({ [core]: { owned: false, copyNumber: 15 } });
    expect(yield* Effect.promise(() => db.table("entries").toCollection().primaryKeys())).toEqual(firstIds);
    yield* guest.clear();
    expect(yield* account.load()).toEqual({ [core]: { wished: true } });
  }),
);

it.effect("rejects stale saves and clears from another connection until a fresh load", () =>
  Effect.gen(function* () {
    const f = fixture();
    const first = f.make();
    const second = f.make();
    yield* first.load();
    yield* second.load();
    yield* first.save({ [core]: { owned: true } });
    for (const action of [second.save({ [resin]: { wished: true } }), second.clear()]) {
      const error = yield* Effect.flip(action);
      expect(error).toBeInstanceOf(StoreError);
      expect(error.reason).toBe("stale");
    }
    expect(yield* second.load()).toEqual({ [core]: { owned: true } });
    yield* second.save({ [core]: { owned: true }, [resin]: { wished: true } });
    expect(yield* first.load()).toEqual({ [core]: { owned: true }, [resin]: { wished: true } });
  }),
);

it.effect("initializes one metadata row when concurrent connections first load", () =>
  Effect.gen(function* () {
    const f = fixture();
    const first = f.make();
    const second = f.make();
    expect(yield* Effect.all([first.load(), second.load()], { concurrency: "unbounded" })).toEqual([{}, {}]);
    const db = yield* f.inspect;
    expect(yield* Effect.promise(() => db.table("metadata").toArray())).toEqual([
      expect.objectContaining({ ownerId: "guest", schemaVersion: 1, revision: expect.any(String) }),
    ]);
  }),
);

it.effect("tracks pending writes when a collection load creates metadata", () =>
  Effect.gen(function* () {
    const f = fixture();
    const session = f.session();
    const store = f.make("guest", session);
    const db = yield* session.open;
    const pendingWrites: boolean[] = [];
    db.metadata.hook("creating", () => {
      pendingWrites.push(session.hasPendingWrites);
    });
    expect(yield* store.load()).toEqual({});
    const snapshot = { [core]: { owned: true } };
    yield* store.save(snapshot);
    db.entries.hook("reading", (entry) => {
      pendingWrites.push(session.hasPendingWrites);
      return entry;
    });
    expect(yield* store.load()).toEqual(snapshot);
    expect(pendingWrites).toEqual([true, false]);
  }),
);

it.effect("rejects writes after metadata disappears and reads retained entries once on reload", () =>
  Effect.gen(function* () {
    const f = fixture();
    const first = f.make();
    yield* first.load();
    yield* first.save({ [core]: { owned: false, copyNumber: 15 } });
    const db = yield* f.inspect;
    yield* Effect.promise(() => db.table("metadata").delete("guest"));
    expect((yield* Effect.flip(first.clear())).reason).toBe("stale");
    const session = f.session();
    const reopened = f.make("guest", session);
    const reopenedDb = yield* session.open;
    const read = vi.fn((entry: EntryRow) => entry);
    reopenedDb.entries.hook("reading", read);
    expect(yield* reopened.load()).toEqual({ [core]: { owned: false, copyNumber: 15 } });
    expect(read).toHaveBeenCalledTimes(1);
    expect(yield* Effect.promise(() => db.table("metadata").get("guest"))).toMatchObject({ ownerId: "guest", schemaVersion: 1 });
  }),
);

it.effect("aborts entry replacement and revision changes together when metadata writes fail", () =>
  Effect.gen(function* () {
    const f = fixture();
    const store = f.make();
    yield* store.load();
    const state = { [core]: { owned: true } };
    yield* store.save(state);
    const db = yield* f.inspect;
    const before = yield* Effect.promise(() => db.table("metadata").get("guest"));
    const originalPut = IDBObjectStore.prototype.put;
    const failure = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, value, key) {
      if (this.name === "metadata") throw new Error("Simulated quota failure");
      return originalPut.call(this, value, key);
    });
    const error = yield* Effect.flip(store.save({ [resin]: { wished: true } }));
    failure.mockRestore();
    expect(error.reason).toBe("unavailable");
    expect(yield* Effect.promise(() => db.table("metadata").get("guest"))).toEqual(before);
    const reopened = f.make();
    expect(yield* reopened.load()).toEqual(state);
    yield* store.save({ [core]: { owned: false } });
  }),
);

it.effect("fails invalid snapshots before replacing persisted entries", () =>
  Effect.gen(function* () {
    const f = fixture();
    const store = f.make();
    yield* store.load();
    const snapshot = { [collectionKey('item:"id', "First Run:2")]: { copyNumber: 0 } };
    yield* store.save(snapshot);
    const error = yield* Effect.flip(store.save({ "old-item-key": { owned: false } }));
    expect(error.reason).toBe("invalid-data");
    const noncanonical = yield* Effect.flip(store.save({ '[ "core", "sim" ]': { owned: true } }));
    expect(noncanonical.reason).toBe("invalid-data");
    expect(yield* store.load()).toEqual(snapshot);
  }),
);

it.effect("rejects invalid copy numbers before changing rows or revision", () =>
  Effect.gen(function* () {
    const f = fixture();
    const store = f.make();
    yield* store.load();
    yield* store.save({ [core]: { owned: true, copyNumber: 42 } });
    const db = yield* f.inspect;
    const before = yield* Effect.promise(() => db.table("metadata").get("guest"));
    for (const invalid of ["42", -1, 1.5, 10000, Number.NaN]) {
      const entry = { owned: false, copyNumber: 42 };
      Object.assign(entry, { copyNumber: invalid });
      const error = yield* Effect.flip(store.save({ [core]: entry }));
      expect(error.reason).toBe("invalid-data");
    }
    expect(yield* Effect.promise(() => db.table("metadata").get("guest"))).toEqual(before);
    expect(yield* store.load()).toEqual({ [core]: { owned: true, copyNumber: 42 } });
    yield* store.save({ [core]: { owned: true } });
    expect(yield* store.load()).toEqual({ [core]: { owned: true } });
  }),
);

it.effect("rejects inconsistent persisted row identities", () =>
  Effect.gen(function* () {
    const f = fixture();
    const store = f.make();
    yield* store.load();
    yield* store.save({ [core]: { owned: true } });
    const db = yield* f.inspect;
    yield* Effect.promise(() => db.table("entries").update(entryId("guest", "core", coreEdition.id), { editionId: "wrong-edition" }));
    expect((yield* Effect.flip(store.save({ [core]: { owned: false } }))).reason).toBe("invalid-data");
    expect((yield* Effect.flip(store.load())).reason).toBe("invalid-data");
    expect((yield* Effect.flip(store.clear())).reason).toBe("stale");
  }),
);

it.effect("rejects unsupported metadata versions on read and write", () =>
  Effect.gen(function* () {
    const f = fixture();
    const store = f.make();
    yield* store.load();
    const db = yield* f.inspect;
    yield* Effect.promise(() => db.table("metadata").update("guest", { schemaVersion: 2 }));
    expect((yield* Effect.flip(store.save({}))).reason).toBe("invalid-data");
    expect((yield* Effect.flip(store.load())).reason).toBe("invalid-data");
    expect((yield* Effect.flip(store.clear())).reason).toBe("stale");
  }),
);

it.effect("settles an interrupted write and publishes its revision before a later save", () =>
  Effect.gen(function* () {
    const f = fixture();
    const store = f.make();
    yield* store.load();
    const started = yield* Deferred.make<void>();
    const originalPut = IDBObjectStore.prototype.put;
    const observe = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (this: IDBObjectStore, value, key) {
      const request = originalPut.call(this, value, key);
      Effect.runSync(Deferred.succeed(started, undefined));
      return request;
    });
    const write = yield* Effect.forkChild(store.save({ [core]: { owned: true } }));
    yield* Deferred.await(started);
    yield* Fiber.interrupt(write);
    observe.mockRestore();
    const reopened = f.make();
    expect(yield* reopened.load()).toEqual({ [core]: { owned: true } });
    yield* store.save({ [core]: { owned: true, copyNumber: 15 } });
    expect(yield* reopened.load()).toEqual({ [core]: { owned: true, copyNumber: 15 } });
  }),
);

it.effect("ends monitoring and rejects retries after another tab deletes the database", () =>
  Effect.gen(function* () {
    const f = fixture();
    const store = f.make();
    yield* store.load();
    const ready = yield* Deferred.make<void>();
    const observer = yield* Effect.forkChild(
      store.changes.pipe(
        Stream.runForEach(() => Deferred.succeed(ready, undefined)),
        Effect.flip,
      ),
    );
    yield* Deferred.await(ready);
    yield* Effect.promise(() => Dexie.delete(f.name));
    expect((yield* Fiber.join(observer)).reason).toBe("reload-required");
    expect((yield* Effect.flip(store.load())).reason).toBe("reload-required");
    expect(yield* Effect.promise(() => Dexie.exists(f.name))).toBe(false);
  }),
);
