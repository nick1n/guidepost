import { expect, it } from "@effect/vitest";
import { Effect, Latch } from "effect";
import { DatabaseSession } from "#lib/app/database/session.ts";
import { createPendingWrites } from "#lib/app/pending-writes.ts";

it("flushes debounced edits before checking whether a reload is safe", () => {
  let queued = true;
  const collection = {
    hasPendingChanges: false,
    flushPendingEdits() {
      if (!queued) return;
      queued = false;
      this.hasPendingChanges = true;
    },
  };
  const preferences = { hasPendingChanges: false };
  const tracks = { hasPendingChanges: false };
  const pendingWrites = createPendingWrites(collection, preferences, tracks);

  expect(pendingWrites.canReload()).toBe(false);
  expect(queued).toBe(false);
  collection.hasPendingChanges = false;
  preferences.hasPendingChanges = true;
  expect(pendingWrites.canReload()).toBe(false);
  preferences.hasPendingChanges = false;
  tracks.hasPendingChanges = true;
  expect(pendingWrites.canReload()).toBe(false);
  tracks.hasPendingChanges = false;
  expect(pendingWrites.canReload()).toBe(true);
});

it.effect("guards blocked draft edits and writes still draining after the editor leaves", () =>
  Effect.gen(function* () {
    const database = new DatabaseSession();
    const pendingWrites = createPendingWrites({
      get hasPendingChanges() {
        return database.hasPendingWrites;
      },
    });
    const draft = { hasPendingChanges: true };
    const unregister = pendingWrites.register(draft);

    expect(pendingWrites.canReload()).toBe(false);
    draft.hasPendingChanges = false;
    expect(pendingWrites.canReload()).toBe(true);

    const finishSave = yield* Latch.make();
    database.waitFor(yield* Effect.forkScoped(finishSave.await));
    unregister();
    expect(pendingWrites.canReload()).toBe(false);

    yield* finishSave.open;
    yield* database.finalize;
    expect(pendingWrites.canReload()).toBe(true);
  }).pipe(Effect.scoped),
);
