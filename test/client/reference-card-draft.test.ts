import "fake-indexeddb/auto";
import { expect, it } from "@effect/vitest";
import Dexie from "dexie";
import { Deferred, Effect, Fiber } from "effect";
import { vi } from "vitest";
import { createActions, type Actions } from "#lib/app/actions.ts";
import { DatabaseInvalidated } from "#lib/app/database/errors.ts";
import { Database } from "#lib/app/database/schema.ts";
import { Notifications } from "#lib/app/notifications/notifications.ts";
import * as draftStorage from "#lib/kdm/edit/state/dexie-store.ts";
import { draftSession } from "#lib/kdm/edit/state/draft-session.ts";
import { createPendingWrites } from "#lib/app/pending-writes.ts";
import { createEditorStore } from "#lib/kdm/edit/state/editor-store.svelte.ts";
import { cardFromTemplate } from "#lib/kdm/edit/model/templates.ts";
import { databaseFixture } from "./fixtures/database.ts";

const database = databaseFixture();
const { createDraftStore } = draftStorage;

it.effect("requires reload for all draft storage operations after another tab deletes the database", () =>
  Effect.gen(function* () {
    const f = database();
    const db = yield* f.inspect;
    yield* Effect.promise(() => db.referenceCardDrafts.put({ draft: null }, "current"));
    const drafts = createDraftStore(f.session());
    expect(yield* Effect.flip(drafts.load())).toMatchObject({ unreadable: true });

    yield* Effect.promise(() => Dexie.delete(f.name));

    const baseline = cardFromTemplate("a");
    const draft = { card: baseline, baseline, template: "a" as const };
    expect(yield* Effect.flip(drafts.resetUnreadable())).toBeInstanceOf(DatabaseInvalidated);
    expect(yield* Effect.flip(drafts.load())).toBeInstanceOf(DatabaseInvalidated);
    expect(yield* Effect.flip(drafts.save(draft, undefined))).toBeInstanceOf(DatabaseInvalidated);
    expect(yield* Effect.flip(drafts.replace(draft))).toBeInstanceOf(DatabaseInvalidated);
    const databases = yield* Effect.promise(() => indexedDB.databases());
    expect(databases.some(({ name }) => name === f.name)).toBe(false);
  }),
);

function editorActions() {
  const fibers: ReturnType<Actions["run"]>[] = [];
  const appActions = createActions(Notifications.layer);
  const actions: Actions = {
    run(effect, options) {
      const fiber = appActions.run(effect, options);
      fibers.push(fiber);
      return fiber;
    },
  };
  return { actions, settle: () => Effect.forEach(fibers.splice(0), Fiber.await), fibers };
}

it.effect("waits for the departing editor's final save before reading the draft", () =>
  Effect.gen(function* () {
    const session = database().session();
    const { actions, settle, fibers } = editorActions();
    const gate = Deferred.makeUnsafe<void>();
    yield* Effect.addFinalizer(() => Deferred.succeed(gate, undefined));
    const first = createEditorStore(
      {
        run: (effect, options) => actions.run(Deferred.await(gate).pipe(Effect.andThen(effect)), options),
      },
      session,
      () => {},
    );
    const stop = first.mount(cardFromTemplate("a"));
    first.card.title = "Leaving";
    stop();
    const writer = fibers[0];
    if (!writer) throw new Error("The departing editor did not start its save.");
    const waitForWriter = vi.spyOn(writer, "addObserver");
    yield* Effect.addFinalizer(() => Effect.sync(() => waitForWriter.mockRestore()));
    const next = createEditorStore(actions, session, () => {});
    const close = next.mount();
    yield* Effect.addFinalizer(() => Effect.sync(close));
    expect(waitForWriter).toHaveBeenCalledOnce();
    expect(next.ready).toBe(false);
    yield* Deferred.succeed(gate, undefined);
    yield* settle();
    expect(next.card.title).toBe("Leaving");
    next.card.title = "Returned";
    next.flushPendingEdits();
    yield* settle();
    expect(yield* createDraftStore(session).load()).toMatchObject({ draft: { card: { title: "Returned" } } });
  }),
);

it.effect("recovers a failed final save before opening the storage adapter on return", () =>
  Effect.gen(function* () {
    const session = database().session();
    const { actions, settle } = editorActions();
    const first = createEditorStore(actions, session, () => {});
    const stop = first.mount();
    yield* settle();
    const add = vi.spyOn(IDBObjectStore.prototype, "add").mockImplementationOnce(() => {
      throw new Error("Storage full");
    });
    yield* Effect.addFinalizer(() => Effect.sync(() => add.mockRestore()));
    first.card.title = "Recover me";
    stop();
    yield* settle();
    const pending = createPendingWrites(draftSession(session));
    expect(pending.canReload()).toBe(false);
    const adapter = vi.spyOn(draftStorage, "createDraftStore");
    yield* Effect.addFinalizer(() => Effect.sync(() => adapter.mockRestore()));
    const next = createEditorStore(actions, session, () => {});
    pending.register(next);
    const close = next.mount();
    yield* Effect.addFinalizer(() => Effect.sync(close));
    yield* settle();
    expect(next).toMatchObject({ ready: true, canRetry: true, hasBlockedEdits: true, card: { title: "Recover me" } });
    expect(adapter).not.toHaveBeenCalled();
    expect(pending.canReload()).toBe(false);
    next.retry();
    yield* settle();
    expect(adapter).toHaveBeenCalledOnce();
    expect(next.hasPendingChanges).toBe(false);
    expect(pending.canReload()).toBe(true);
    expect(yield* createDraftStore(session).load()).toMatchObject({ draft: { card: { title: "Recover me" } } });
  }),
);

it.effect("keeps a failed shared-card adoption when visiting another shared preview", () =>
  Effect.gen(function* () {
    const session = database().session();
    const local = createDraftStore(session);
    const baseline = cardFromTemplate("a");
    const saved = { card: { ...baseline, title: "Local card" }, baseline, template: "a" as const };
    yield* local.save(saved, undefined);

    const { actions, settle } = editorActions();
    const first = createEditorStore(actions, session, () => {});
    const stop = first.mount(baseline);
    const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementationOnce(() => {
      throw new Error("Storage full");
    });
    yield* Effect.addFinalizer(() => Effect.sync(() => put.mockRestore()));
    first.card.title = "Edited shared card";
    stop();
    yield* settle();

    const preview = createEditorStore(actions, session, () => {});
    const closePreview = preview.mount({ ...baseline, title: "Another shared card" });
    yield* Effect.addFinalizer(() => Effect.sync(closePreview));
    expect(preview).toMatchObject({ ready: true, sharedPreview: true, card: { title: "Another shared card" } });
    closePreview();
    expect(yield* local.load()).toMatchObject({ draft: saved });

    const next = createEditorStore(actions, session, () => {});
    const close = next.mount();
    yield* Effect.addFinalizer(() => Effect.sync(close));
    yield* settle();
    expect(next).toMatchObject({ ready: true, sharedPreview: true, canRetry: true, card: { title: "Edited shared card" } });
    next.retry();
    yield* settle();
    expect(next.sharedPreview).toBe(false);
    expect(yield* local.load()).toMatchObject({ draft: { card: { title: "Edited shared card" } } });
  }),
);

it.effect("keeps the edited snapshot and navigation guards after autosave requires a reload", () =>
  Effect.gen(function* () {
    const f = database();
    const { actions, fibers } = editorActions();
    const editor = createEditorStore(actions, f.session(), () => {});
    const stop = editor.mount();
    yield* Effect.addFinalizer(() => Effect.sync(stop));
    yield* Effect.forEach(fibers.splice(0), Fiber.await);
    expect(editor.ready).toBe(true);
    yield* Effect.promise(() => Dexie.delete(f.name));

    editor.card.title = "Unsaved title";
    editor.flushPendingEdits();
    yield* Effect.forEach(fibers.splice(0), Fiber.await);
    expect(editor).toMatchObject({
      ready: true,
      canRetry: false,
      hasPendingChanges: true,
      hasBlockedEdits: true,
      error: "Database changed. Export your edits from the menu, then reload this page.",
    });
    expect(editor.snapshot().card.title).toBe("Unsaved title");
    editor.retry();
    editor.start();
    expect(fibers).toHaveLength(0);
    expect(editor.snapshot().card.title).toBe("Unsaved title");
  }),
);

it.effect("restores the card and original upload across connections", () =>
  Effect.gen(function* () {
    const f = database();
    const session = f.session();
    const first = createDraftStore(session);
    expect(yield* first.load()).toBeUndefined();
    const baseline = cardFromTemplate("a");
    const draft = {
      card: { ...baseline, background: "Custom" as const, title: "A local draft" },
      baseline,
      template: "a" as const,
      image: { source: new Blob(["art"], { type: "image/png" }), name: "art.png", x: 12, y: 3, scale: 120, opacity: 70 },
    };
    const revision = yield* first.save(draft, undefined);
    yield* session.finalize;

    const second = createDraftStore(f.session());
    const reloaded = yield* second.load();
    expect(reloaded).toMatchObject({ version: 1, revision, draft: { card: draft.card, baseline, template: "a", image: { x: 12 } } });
    expect(yield* Effect.promise(() => reloaded!.draft.image!.source.text())).toBe("art");
  }),
);

it.effect("rejects a stale write from another connection without replacing the saved draft", () =>
  Effect.gen(function* () {
    const f = database();
    const first = createDraftStore(f.session());
    const second = createDraftStore(f.session());
    yield* first.load();
    yield* second.load();
    const baseline = cardFromTemplate("a");
    const original = { card: baseline, baseline, template: "a" as const };
    const revision = yield* first.save(original, undefined);
    const competing = { ...original, card: { ...baseline, title: "Other tab" } };
    expect(yield* Effect.flip(second.save(competing, undefined))).toMatchObject({ conflict: true });
    expect(yield* second.load()).toMatchObject({ revision, draft: original });
  }),
);

it.effect("replaces the current draft on adoption and checks that revision on later edits", () =>
  Effect.gen(function* () {
    const f = database();
    const local = createDraftStore(f.session());
    const shared = createDraftStore(f.session());
    yield* local.load();
    const baseline = cardFromTemplate("a");
    const original = { card: baseline, baseline, template: "a" as const };
    const oldRevision = yield* local.save(original, undefined);
    const adopted = { ...original, card: { ...baseline, title: "Edited shared card" } };
    const revision = yield* shared.replace(adopted);
    expect(yield* Effect.flip(local.save(original, oldRevision))).toMatchObject({ conflict: true });
    const next = { ...adopted, card: { ...adopted.card, subtitle: "New subtitle" } };
    const nextRevision = yield* shared.save(next, revision);
    expect(yield* local.load()).toMatchObject({ revision: nextRevision, draft: next });
  }),
);

it.effect("can retry a storage read failure without authorizing a reset", () =>
  Effect.gen(function* () {
    const f = database();
    const drafts = createDraftStore(f.session());
    const open = vi.spyOn(Database.prototype, "open").mockRejectedValueOnce(new Error("Storage unavailable"));
    try {
      expect(yield* Effect.flip(drafts.load())).toMatchObject({ message: "Could not open the saved card draft." });
    } finally {
      open.mockRestore();
    }

    expect(yield* Effect.flip(drafts.resetUnreadable())).toMatchObject({ message: "There is no unreadable card draft to discard." });
    expect(yield* drafts.load()).toBeUndefined();
  }),
);

it.effect("preserves an unreadable draft until an explicit reset and accepts a new save afterward", () =>
  Effect.gen(function* () {
    const f = database();
    const db = yield* f.inspect;
    const rejected = { version: 1, draft: { image: { source: new Blob(["art"], { type: "image/png" }) } } };
    yield* Effect.promise(() => db.referenceCardDrafts.put(rejected, "current"));
    const drafts = createDraftStore(f.session());
    const baseline = cardFromTemplate("a");
    const draft = { card: baseline, baseline, template: "a" as const };

    expect(yield* Effect.flip(drafts.load())).toMatchObject({ unreadable: true });
    expect(yield* Effect.flip(drafts.save(draft, undefined))).toMatchObject({ conflict: true });
    expect(yield* Effect.promise(() => db.referenceCardDrafts.get("current"))).toEqual(rejected);
    yield* drafts.resetUnreadable();
    expect(yield* drafts.load()).toBeUndefined();

    const revision = yield* drafts.save(draft, undefined);
    expect(yield* drafts.load()).toMatchObject({ revision, draft });
  }),
);

it.effect("rejects creating a draft when the saved revision is explicitly undefined", () =>
  Effect.gen(function* () {
    const f = database();
    const db = yield* f.inspect;
    const baseline = cardFromTemplate("a");
    const draft = { card: baseline, baseline, template: "a" as const };
    const rejected = { version: 1, revision: undefined, draft };
    yield* Effect.promise(() => db.referenceCardDrafts.put(rejected, "current"));

    const drafts = createDraftStore(f.session());
    expect(yield* Effect.flip(drafts.save(draft, undefined))).toMatchObject({ conflict: true });
    expect(yield* Effect.promise(() => db.referenceCardDrafts.get("current"))).toStrictEqual(rejected);
  }),
);

it.effect("does not reset a draft another tab replaced after the failed read", () =>
  Effect.gen(function* () {
    const f = database();
    const db = yield* f.inspect;
    yield* Effect.promise(() => db.referenceCardDrafts.put({ version: 1, revision: "old" }, "current"));
    const drafts = createDraftStore(f.session());
    expect(yield* Effect.flip(drafts.load())).toMatchObject({ unreadable: true });

    const baseline = cardFromTemplate("a");
    const draft = { card: baseline, baseline, template: "a" as const };
    const otherTab = createDraftStore(f.session());
    expect(yield* Effect.flip(otherTab.load())).toMatchObject({ unreadable: true });
    yield* otherTab.resetUnreadable();
    const revision = yield* otherTab.save(draft, undefined);

    expect(yield* Effect.flip(drafts.resetUnreadable())).toMatchObject({ conflict: true });
    expect(yield* drafts.load()).toMatchObject({ revision, draft });
  }),
);

it.effect("does not reset a replacement unreadable draft without a revision", () =>
  Effect.gen(function* () {
    const f = database();
    const db = yield* f.inspect;
    const record = (image: string) => ({ draft: { image: { source: new Blob([image], { type: "image/png" }) } } });
    yield* Effect.promise(() => db.referenceCardDrafts.put(record("art"), "current"));
    const drafts = createDraftStore(f.session());
    expect(yield* Effect.flip(drafts.load())).toMatchObject({ unreadable: true });

    yield* Effect.promise(() => db.referenceCardDrafts.put(record("new"), "current"));
    expect(yield* Effect.flip(drafts.resetUnreadable())).toMatchObject({ conflict: true });
    const current = (yield* Effect.promise(() => db.referenceCardDrafts.get("current"))) as ReturnType<typeof record>;
    expect(yield* Effect.promise(() => current.draft.image.source.text())).toBe("new");
  }),
);
