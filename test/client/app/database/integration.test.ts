import "fake-indexeddb/auto";
import Dexie from "dexie";
import { expect, it } from "@effect/vitest";
import { Effect, Fiber, Queue, Stream } from "effect";
import { afterEach, vi } from "vitest";
import { Database } from "#lib/app/database/schema.ts";
import { DexiePreferenceStore } from "#lib/app/preferences/dexie-store.ts";
import { DexieStore } from "#lib/kdm/collection/state/dexie-store.ts";
import { appPreferenceRecord } from "#lib/app/preferences/preference-store.ts";
import { huntPreferenceRecord } from "#lib/kdm/hunt-cards/preference-store.ts";
import { cardFromTemplate } from "#lib/kdm/edit/model/templates.ts";
import { createDraftStore } from "#lib/kdm/edit/state/dexie-store.ts";
import { emptyConfig, fresh, type Save } from "#lib/kdm/tracks/decks.ts";
import { settlement } from "#lib/kdm/tracks/dexie-store.ts";
import { collectionKey } from "#lib/types/index.ts";
import { databaseFixture } from "../../fixtures/database.ts";

const database = databaseFixture();
const core = collectionKey("core", "item");
afterEach(() => vi.restoreAllMocks());

it.effect.each(["app", "hunt", "collection", "all features"] as const)("shares one connection when %s opens first", (first) =>
  Effect.gen(function* () {
    const f = database("guidepost");
    const session = f.session();
    const open = vi.spyOn(Database.prototype, "open");
    const app = new DexiePreferenceStore(appPreferenceRecord, session);
    const hunt = new DexiePreferenceStore(huntPreferenceRecord, session);
    const collection = new DexieStore(session);
    const drafts = createDraftStore(session);

    if (first === "app") yield* app.load();
    else if (first === "hunt") yield* hunt.load();
    else if (first === "collection") yield* collection.load();

    expect(
      yield* Effect.all([app.load(), hunt.load(), collection.load(), drafts.load(), settlement(session)], { concurrency: "unbounded" }),
    ).toEqual([expect.any(Object), expect.any(Object), {}, undefined, undefined]);

    const baseline = cardFromTemplate("a");
    const draft = { card: { ...baseline, title: "A local draft" }, baseline, template: "a" as const };
    const deck: Save = { version: 1, revision: 0, name: "Ashfall", current: fresh(emptyConfig()), undo: [] };
    yield* Effect.all(
      [
        app.save({ glass: false }),
        hunt.save({ option: "ccg" }),
        collection.save({ [core]: { owned: true } }),
        drafts.save(draft, undefined),
        settlement(session, deck),
      ],
      { concurrency: "unbounded" },
    );
    const db = yield* session.open;
    expect(open).toHaveBeenCalledOnce();
    expect(yield* Effect.promise(() => Dexie.getDatabaseNames())).toEqual(["guidepost"]);
    expect(db.verno).toBe(1);
    expect(db.tables.map((table) => table.name).sort()).toEqual(["entries", "huntDecks", "metadata", "preferences", "referenceCardDrafts"]);

    yield* session.finalize;
    const reopened = f.session();
    const reopenedCollection = new DexieStore(reopened);
    expect(yield* reopenedCollection.load()).toEqual({ [core]: { owned: true } });
    yield* reopenedCollection.clear();
    expect(yield* reopenedCollection.load()).toEqual({});
    expect(yield* new DexiePreferenceStore(appPreferenceRecord, reopened).load()).toMatchObject({ glass: false });
    expect(yield* new DexiePreferenceStore(huntPreferenceRecord, reopened).load()).toMatchObject({ option: "ccg" });
    expect(yield* createDraftStore(reopened).load()).toMatchObject({ draft });
    expect(yield* settlement(reopened)).toEqual({ ...deck, revision: 1 });
  }),
);

// Dexie's observable uses real IndexedDB callbacks and timers.
it.live("keeps collection monitoring active across feature writes and another tab's shutdown", () =>
  Effect.gen(function* () {
    const f = database();
    const localSession = f.session();
    const remoteSession = f.session();
    const app = new DexiePreferenceStore(appPreferenceRecord, localSession);
    const hunt = new DexiePreferenceStore(huntPreferenceRecord, remoteSession);
    const local = new DexieStore(localSession);
    const remote = new DexieStore(remoteSession);
    yield* local.load();
    yield* remote.load();
    const localDb = yield* localSession.open;
    const remoteDb = yield* remoteSession.open;
    expect(localDb).not.toBe(remoteDb);

    const changes = yield* Queue.make<boolean>();
    const watcher = yield* Effect.forkChild(local.changes.pipe(Stream.runForEach((stale) => Queue.offer(changes, stale))));
    expect(yield* Queue.take(changes)).toBe(false);

    yield* app.save({ glass: false });
    yield* hunt.save({ option: "ccg" });
    yield* local.save({ [core]: { owned: true } });
    expect(yield* Queue.take(changes)).toBe(false);

    yield* remote.load();
    yield* remote.save({ [core]: { wished: true } });
    yield* remoteSession.finalize;
    expect(remoteDb.isOpen()).toBe(false);
    expect(localDb.isOpen()).toBe(true);
    expect(yield* Queue.take(changes)).toBe(true);
    expect((yield* Effect.flip(local.save({}))).reason).toBe("stale");
    expect(yield* local.load()).toEqual({ [core]: { wished: true } });
    yield* local.save({ [core]: { owned: true } });
    expect(yield* Queue.take(changes)).toBe(false);
    yield* Fiber.interrupt(watcher);
  }),
);
