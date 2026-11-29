import "fake-indexeddb/auto";
import { expect, it } from "@effect/vitest";
import Dexie from "dexie";
import { Effect } from "effect";
import { createDraftStore } from "#routes/kdm/reference-card/dexie-draft.ts";
import { cardFromTemplate } from "#routes/kdm/reference-card/templates.ts";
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
