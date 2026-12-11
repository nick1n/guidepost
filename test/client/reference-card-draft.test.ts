import "fake-indexeddb/auto";
import { expect, it } from "@effect/vitest";
import Dexie from "dexie";
import { Effect } from "effect";
import { vi } from "vitest";
import { Database } from "#lib/app/database.ts";
import { createDraftStore } from "#lib/kdm/edit/state/dexie-draft.ts";
import { cardFromTemplate } from "#lib/kdm/edit/templates.ts";
import { databaseFixture } from "./fixtures/database.ts";

const database = databaseFixture();

it.effect("upgrades the existing database and restores the card and original upload across connections", () =>
  Effect.gen(function* () {
    const f = database();
    const legacy = f.track(new Dexie(f.name));
    legacy.version(1).stores({ entries: "id, ownerId", metadata: "ownerId", preferences: "" });
    yield* Effect.promise(() => legacy.table("preferences").put({ date: "iso" }, "app"));
    legacy.close();

    const first = f.track(createDraftStore(f.name));
    expect(yield* first.load()).toBeUndefined();
    const baseline = cardFromTemplate("analyze");
    const draft = {
      card: { ...baseline, background: "Custom" as const, title: "A local draft" },
      baseline,
      template: "analyze" as const,
      image: { source: new Blob(["art"], { type: "image/png" }), name: "art.png", x: 12, y: 3, scale: 120, opacity: 70 },
    };
    const revision = yield* first.save(draft, undefined);
    first.close();

    const second = f.track(createDraftStore(f.name));
    const reloaded = yield* second.load();
    expect(reloaded).toMatchObject({ version: 1, revision, draft: { card: draft.card, baseline, template: "analyze", image: { x: 12 } } });
    expect(yield* Effect.promise(() => reloaded!.draft.image!.source.text())).toBe("art");
    yield* Effect.promise(() => f.db.open());
    expect(yield* Effect.promise(() => f.db.preferences.get("app"))).toEqual({ date: "iso" });
  }),
);

it.effect("rejects a stale write from another connection without replacing the saved draft", () =>
  Effect.gen(function* () {
    const f = database();
    const first = f.track(createDraftStore(f.name));
    const second = f.track(createDraftStore(f.name));
    yield* first.load();
    yield* second.load();
    const baseline = cardFromTemplate("analyze");
    const original = { card: baseline, baseline, template: "analyze" as const };
    const revision = yield* first.save(original, undefined);
    const competing = { ...original, card: { ...baseline, title: "Other tab" } };
    expect((yield* Effect.flip(second.save(competing, undefined))).conflict).toBe(true);
    expect(yield* second.load()).toMatchObject({ revision, draft: original });
  }),
);

it.effect("replaces the current draft on adoption and checks that revision on later edits", () =>
  Effect.gen(function* () {
    const f = database();
    const local = f.track(createDraftStore(f.name));
    const shared = f.track(createDraftStore(f.name));
    yield* local.load();
    const baseline = cardFromTemplate("analyze");
    const original = { card: baseline, baseline, template: "analyze" as const };
    const oldRevision = yield* local.save(original, undefined);
    const adopted = { ...original, card: { ...baseline, title: "Edited shared card" } };
    const revision = yield* shared.replace(adopted);
    expect((yield* Effect.flip(local.save(original, oldRevision))).conflict).toBe(true);
    const next = { ...adopted, card: { ...adopted.card, subtitle: "New subtitle" } };
    const nextRevision = yield* shared.save(next, revision);
    expect(yield* local.load()).toMatchObject({ revision: nextRevision, draft: next });
  }),
);

it.effect("can retry a storage read failure without authorizing a reset", () =>
  Effect.gen(function* () {
    const f = database();
    const drafts = f.track(createDraftStore(f.name));
    const open = vi.spyOn(Database.prototype, "open").mockRejectedValueOnce(new Error("Storage unavailable"));
    try {
      expect((yield* Effect.flip(drafts.load())).unreadable).toBeUndefined();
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
    yield* Effect.promise(() => f.db.open());
    const rejected = { version: 1, draft: { image: { source: new Blob(["art"], { type: "image/png" }) } } };
    yield* Effect.promise(() => f.db.referenceCardDrafts.put(rejected, "current"));
    const drafts = f.track(createDraftStore(f.name));

    expect((yield* Effect.flip(drafts.load())).unreadable).toBe(true);
    expect(yield* Effect.promise(() => f.db.referenceCardDrafts.get("current"))).toEqual(rejected);
    yield* drafts.resetUnreadable();
    expect(yield* drafts.load()).toBeUndefined();

    const baseline = cardFromTemplate("analyze");
    const draft = { card: baseline, baseline, template: "analyze" as const };
    const revision = yield* drafts.save(draft, undefined);
    expect(yield* drafts.load()).toMatchObject({ revision, draft });
  }),
);

it.effect("does not reset a draft another tab replaced after the failed read", () =>
  Effect.gen(function* () {
    const f = database();
    yield* Effect.promise(() => f.db.open());
    yield* Effect.promise(() => f.db.referenceCardDrafts.put({ version: 1, revision: "old" }, "current"));
    const drafts = f.track(createDraftStore(f.name));
    expect((yield* Effect.flip(drafts.load())).unreadable).toBe(true);

    const baseline = cardFromTemplate("analyze");
    const draft = { card: baseline, baseline, template: "analyze" as const };
    const otherTab = f.track(createDraftStore(f.name));
    expect((yield* Effect.flip(otherTab.load())).unreadable).toBe(true);
    yield* otherTab.resetUnreadable();
    const revision = yield* otherTab.save(draft, undefined);

    expect((yield* Effect.flip(drafts.resetUnreadable())).conflict).toBe(true);
    expect(yield* drafts.load()).toMatchObject({ revision, draft });
  }),
);

it.effect("does not reset a replacement unreadable draft without a revision", () =>
  Effect.gen(function* () {
    const f = database();
    yield* Effect.promise(() => f.db.open());
    const record = (image: string) => ({ draft: { image: { source: new Blob([image], { type: "image/png" }) } } });
    yield* Effect.promise(() => f.db.referenceCardDrafts.put(record("art"), "current"));
    const drafts = f.track(createDraftStore(f.name));
    expect((yield* Effect.flip(drafts.load())).unreadable).toBe(true);

    yield* Effect.promise(() => f.db.referenceCardDrafts.put(record("new"), "current"));
    expect((yield* Effect.flip(drafts.resetUnreadable())).conflict).toBe(true);
    const current = (yield* Effect.promise(() => f.db.referenceCardDrafts.get("current"))) as ReturnType<typeof record>;
    expect(yield* Effect.promise(() => current.draft.image.source.text())).toBe("new");
  }),
);
