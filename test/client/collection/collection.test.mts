import { it, expect } from "@effect/vitest";
import { Cause, Deferred, Effect, Exit, Fiber, Layer, Queue, Stream } from "effect";
import { reportAction } from "#lib/app/actions.ts";
import { Notifications } from "#lib/app/notifications/notifications.ts";
import { NotificationLog } from "#lib/app/notifications/notification-log.svelte.ts";
import { Collection } from "#lib/kdm/collection/state/collection.svelte.ts";
import { CollectionError } from "#lib/kdm/collection/state/collection-errors.ts";
import { StoreError } from "#lib/kdm/collection/state/collection-store.ts";
import { collectionKey, type Catalog } from "#lib/types/index.ts";
import { normalizeSnapshot } from "#lib/types/collection.ts";
import { vi } from "vitest";
import { makeStore } from "./test-store.ts";
import { FetchHttpClient } from "effect/http";
import catalogJson from "#static/kdm/catalog/data.json";
import { mapping as workbookMap } from "#lib/kdm/collection/workbook/file.ts";

vi.mock("$app/paths", () => ({ asset: (path: string) => `https://guidepost.test/test-base/${path}` }));
const workbookFetch: typeof globalThis.fetch = async () => Response.json(workbookMap);

const data = catalogJson as Catalog;
const core = collectionKey("core", "1.6");
const expansion = collectionKey("dragon-king", "1.6");
const dice = collectionKey("dice", "1.6");

it.effect("the Digital Dwelling Key and Core Sim record one acquisition", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const store = makeStore();
    const key = collectionKey("kingdom-death-simulator", "dwelling-key");
    const sim = collectionKey("core", "sim");
    const illusionist = collectionKey("kingdom-death-simulator", "illusionist-key");
    yield* collection.setStore(store);

    yield* collection.toggleOwned(key, true);
    expect(collection.get(sim).owned).toBe(true);
    expect(collection.get(key).owned).toBe(true);
    expect(collection.ownedCount).toBe(1);
    expect(collection.totals).toEqual({ USD: 2000 });

    yield* collection.toggleOwned(illusionist, true);
    yield* collection.toggleOwned(illusionist, false);
    expect(collection.get(sim).owned).toBe(true);

    yield* collection.toggleOwned(sim, false);
    expect(collection.get(key).owned).toBeUndefined();
    expect(collection.get(sim).owned).toBeUndefined();
    expect(store.state).toEqual({});

    yield* collection.toggleOwned(illusionist, true);
    expect(collection.coverage.edition("core", "sim").covered).toBe(true);
    expect(collection.get(key).owned).toBeUndefined();
    yield* collection.toggleIncludedOwned(sim, false);
    expect(collection.coverage.edition("core", "sim").covered).toBe(false);
    expect(store.state[sim]).toEqual({ missing: true });
    yield* collection.toggleIncludedOwned(sim, true);
    expect(collection.coverage.edition("core", "sim").covered).toBe(true);
    expect(store.state[sim]).toBeUndefined();
    expect(store.state[illusionist]).toEqual({ owned: true });
  }),
);

it.effect("Core Sim ownership round-trips through the Dwelling Key workbook row", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const dwelling = collectionKey("kingdom-death-simulator", "dwelling-key");
    const sim = collectionKey("core", "sim");
    const store = makeStore({ [sim]: { owned: true } });
    yield* collection.setStore(store);
    yield* collection.refresh();
    expect(collection.get(dwelling)).toEqual({ owned: true });
    expect(collection.get(sim)).toEqual({ owned: true });
    expect(store.writes).toBe(0);
    expect(JSON.parse(yield* collection.exportBackup()).entries).toEqual({ [sim]: { owned: true } });

    const rows = yield* collection.exportMappedWorkbook(workbookMap);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ editionId: "dwelling-key", owned: true });
    yield* collection.toggleOwned(dwelling, false);
    expect(store.state).toEqual({});
    yield* collection.importWorkbook(rows, workbookMap);
    expect(store.state).toEqual({ [sim]: { owned: true } });
  }),
);

it.effect("bulk Core ownership clears and restores shared Sim access without acquiring it separately", () =>
  Effect.gen(function* () {
    const master = collectionKey("kingdom-death-simulator", "master-dwelling-key");
    const sim = collectionKey("core", "sim");
    const physical = collectionKey("core", "1-6");
    const collection = new Collection(data);
    const store = makeStore({ [master]: { owned: true }, [physical]: { owned: true } });
    yield* collection.setStore(store);
    const item = collection.catalog.byId.get("core")!;
    const targets = item.editions!.filter(({ id }) => id === "sim" || id === "1-6").map((edition) => ({ item, edition }));

    yield* collection.setEditionsOwned(targets, false);
    expect(store.writes).toBe(1);
    expect(store.state[sim]).toEqual({ missing: true });
    expect(store.state[physical]).toBeUndefined();
    expect(collection.coverage.edition("core", "sim").covered).toBe(false);

    yield* collection.setEditionsOwned(targets, true);
    expect(store.writes).toBe(2);
    expect(store.state[master]).toEqual({ owned: true });
    expect(store.state[sim]).toBeUndefined();
    expect(store.state[physical]).toEqual({ owned: true });
    expect(collection.coverage.edition("core", "sim").covered).toBe(true);
  }),
);

it.effect("bulk ownership shares the included state of the exact physical edition", () =>
  Effect.gen(function* () {
    const box = collectionKey("box", "item");
    const plastic = collectionKey("part", "plastic");
    const resin = collectionKey("part", "resin");
    const collection = new Collection({
      content: {
        box: { name: "Box", tags: [], price: 2000, includes: [{ item: "part", editionId: "plastic" }] },
        part: {
          name: "Part",
          tags: [],
          editions: [
            { id: "plastic", label: "Plastic", format: "physical", prices: [500] },
            { id: "resin", label: "Resin", format: "physical", prices: [1000] },
          ],
        },
      },
      accessories: {},
      bundles: {},
      homebrew: {},
      "included-only": {},
    });
    const store = makeStore({ [box]: { owned: true }, [plastic]: { wished: true }, [resin]: { wished: true } });
    yield* collection.setStore(store);
    const item = collection.catalog.byId.get("part")!;
    const targets = [{ item, edition: item.editions![0] }];

    expect(collection.wishlistCount).toBe(1);
    yield* collection.setEditionsOwned(targets, false);
    expect(collection.coverage.contents("box", "item").children[0]?.exactCovered).toBe(false);
    expect(store.state[plastic]?.missing).toBe(true);
    yield* collection.setEditionsOwned(targets, true);
    expect(collection.coverage.contents("box", "item").children[0]?.exactCovered).toBe(true);
    expect(store.state[plastic]).toBeUndefined();
    expect(store.state[resin]).toEqual({ wished: true });
    expect(collection.totals).toEqual({ USD: 2000 });
  }),
);

it.effect.each([
  { order: "set first", targets: ["set", "part", "other"] },
  { order: "set last", targets: ["other", "part", "set"] },
])("bulk ownership records the acquisition over coverage restoration with the $order", ({ targets }) =>
  Effect.gen(function* () {
    const collection = new Collection({
      content: {
        box: { name: "Box", tags: [], includes: ["part", "other"] },
        set: { name: "Set", tags: [], kind: "set", includes: ["part"] },
        part: { name: "Part", tags: [], includes: ["nested"] },
        nested: { name: "Nested part", tags: [] },
        other: { name: "Other part", tags: [] },
      },
      accessories: {},
      bundles: {},
      homebrew: {},
      "included-only": {},
    });
    const key = (itemId: string) => collectionKey(itemId, "item");
    const store = makeStore({
      [key("box")]: { owned: true },
      [key("part")]: { wished: true, missing: true, copyNumber: 42 },
      [key("other")]: { wished: true, missing: true, copyNumber: 7 },
    });
    yield* collection.setStore(store);
    const selections = targets.map((id) => {
      const item = collection.catalog.byId.get(id)!;
      return { item, edition: item.editions![0] };
    });

    expect(yield* collection.setEditionsOwned(selections, true)).toBe(true);
    expect(store.writes).toBe(1);
    expect(store.state).toEqual({
      [key("box")]: { owned: true },
      [key("set")]: { owned: true },
      [key("part")]: { owned: true, copyNumber: 42 },
      [key("nested")]: { owned: true },
      [key("other")]: { copyNumber: 7 },
    });
    expect(collection.state).toEqual(store.state);
    expect(collection.coverage.edition("other", "item")).toMatchObject({ covered: true, source: "included" });
  }),
);

it.effect.each([
  { order: "bundle first", targets: ["set", "model"] },
  { order: "bundle last", targets: ["model", "set"] },
])("bulk removal blocks an included product only if a source remains with the $order", ({ targets }) =>
  Effect.gen(function* () {
    const catalog = bundleCatalog();
    catalog.content.model.includes = [{ item: "part", parentEditionIds: ["plastic"] }];
    catalog["included-only"].part = { name: "Part", tags: [] };
    catalog.bundles.spare = { name: "Spare bundle", tags: [], includes: [{ item: "model", editionId: "plastic" }] };
    const box = collectionKey("set", "bundle");
    const model = collectionKey("model", "plastic");
    const part = collectionKey("part", "item");
    const spare = collectionKey("spare", "bundle");

    for (const spareOwned of [false, true]) {
      const collection = new Collection(catalog);
      const store = makeStore({
        [box]: { owned: true },
        [model]: { owned: true, copyNumber: 42 },
        [part]: { owned: true, wished: true },
        ...(spareOwned ? { [spare]: { owned: true } } : {}),
      });
      yield* collection.setStore(store);
      const selections = targets.map((id) => {
        const item = collection.catalog.byId.get(id)!;
        return { item, edition: item.editions![0] };
      });

      expect(yield* collection.setEditionsOwned(selections, false)).toBe(true);
      expect(store.writes).toBe(1);
      expect(store.state).toEqual({
        [model]: { copyNumber: 42, ...(spareOwned ? { missing: true } : {}) },
        [part]: { wished: true },
        ...(spareOwned ? { [spare]: { owned: true } } : {}),
      });
      expect(collection.coverage.edition("model", "plastic").covered).toBe(false);
      expect(collection.coverage.edition("part", "item").covered).toBe(false);
    }
  }),
);

it.effect("marking a product owned signals the menu activity pulse after saving", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const store = makeStore();
    const log = new NotificationLog();
    const notifications = Notifications.layerWith(log.record);
    yield* collection.setStore(store);
    expect(log.unread).toBeUndefined();

    yield* reportAction(collection.toggleOwned(core, true), { success: "Core marked as owned." }).pipe(Effect.provide(notifications));

    expect(store.state[core]?.owned).toBe(true);
    expect(log.notices[0]).toMatchObject({ kind: "success", message: "Core marked as owned." });
    expect(log.unread?.id).toBe(log.notices[0].id);
    const pulse = log.unread;

    yield* reportAction(collection.toggleOwned(core, true), { success: "Core marked as owned." }).pipe(Effect.provide(notifications));

    expect(log.notices).toHaveLength(1);
    expect(log.unread).toBe(pulse);
    expect(log.unreadKind).toBe("success");
  }),
);

it.effect("Naked Disciples set repeatedly acquires the five canonical Plastic models", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const store = makeStore();
    yield* collection.setStore(store);
    const parent = collectionKey("set-disciples-of-the-witch", "naked");
    const child = collectionKey("disciple-of-the-witch-1", "plastic");
    yield* collection.setCopyNumber(child, 42);
    yield* collection.toggleWish(child);
    yield* collection.setMissing(child, true);
    const before = collection.state;
    const acquire = collection.toggleOwned(parent, true);
    expect(collection.state).toBe(before);
    store.failNextSave("unavailable");
    expect(Exit.isFailure(yield* Effect.exit(acquire))).toBe(true);
    expect(collection.state).toEqual(before);
    expect(store.state).toEqual(before);
    for (const owned of [true, false, true]) {
      const writes = store.writes;
      yield* collection.toggleOwned(parent, owned);
      expect(store.writes).toBe(writes + 1);
      expect(collection.get(child)).toEqual(owned ? { owned: true, copyNumber: 42 } : { copyNumber: 42 });
      for (const suffix of ["1", "2", "3", "4", "6"]) {
        const id = `disciple-of-the-witch-${suffix}`;
        expect(collection.getEdition(id, "plastic").owned === true).toBe(owned);
        expect(collection.coverage.edition(id, "plastic").covered).toBe(owned);
      }
    }
    expect(collection.getEdition("disciple-of-the-witch-1", "first-run")).toEqual({});
    expect(store.state).toEqual(collection.state);
  }),
);

for (const [itemId, editionId] of [
  ["set-disciples-of-the-witch", "naked"],
  ["halloween-trick-or-treat-bag", "plastic"],
]) {
  it.effect(`rechecking a Disciple inside ${itemId} restores the individual acquisition`, () =>
    Effect.gen(function* () {
      const collection = new Collection(data);
      const store = makeStore();
      yield* collection.setStore(store);
      const parent = collectionKey(itemId, editionId);
      const child = collectionKey("disciple-of-the-witch-6", "plastic");
      yield* collection.setCopyNumber(child, 42);
      yield* collection.toggleOwned(parent, true);
      for (let cycle = 0; cycle < 2; cycle++) {
        yield* collection.toggleIncludedOwned(child, false);
        expect(collection.get(parent).owned).toBe(true);
        expect(collection.get(child)).toEqual({ missing: true, copyNumber: 42 });
        yield* collection.toggleWish(child);
        const before = collection.state;
        const restore = collection.toggleIncludedOwned(child, true);
        expect(collection.state).toBe(before);
        store.failNextSave("unavailable");
        expect(Exit.isFailure(yield* Effect.exit(restore))).toBe(true);
        expect(collection.state).toEqual(before);
        expect(store.state).toEqual(before);
        const writes = store.writes;
        yield* collection.toggleIncludedOwned(child, true);
        expect(store.writes).toBe(writes + 1);
        expect(collection.coverage.edition("disciple-of-the-witch-6", "plastic").covered).toBe(true);
        expect(collection.get(child)).toEqual({ owned: true, copyNumber: 42 });
      }
      yield* collection.refresh();
      expect(collection.get(child)).toEqual({ owned: true, copyNumber: 42 });
      expect(store.state).toEqual(collection.state);
    }),
  );
}

it("catalog readiness distinguishes an absent source from an installed empty catalog", () => {
  const empty: Catalog = { content: {}, "included-only": {}, accessories: {}, bundles: {}, homebrew: {} };
  const collection = new Collection();
  expect(collection.hasCatalog).toBe(false);
  expect(collection.shopUpdated).toBeUndefined();
  expect(collection.catalog.entries).toEqual([]);
  collection.setCatalog({ ...empty, shopUpdated: "2026-10-29" });
  expect(collection.hasCatalog).toBe(true);
  expect(collection.shopUpdated).toBe("2026-10-29");
  expect(collection.catalog.entries).toEqual([]);
  expect(new Collection(empty).hasCatalog).toBe(true);
});

function bundleCatalog(): Catalog {
  return {
    content: {
      model: {
        name: "Model",
        tags: [],
        editions: [
          { id: "plastic", label: "Plastic", format: "physical", includedOnly: true, prices: [0] },
          { id: "resin", label: "Resin", format: "physical", prices: [1250] },
        ],
      },
    },
    bundles: {
      set: { name: "Set", tags: [], price: 2000, includes: [{ item: "model", editionId: "plastic" }] },
    },
    accessories: {},
    homebrew: {},
    "included-only": {},
  };
}

it("pending edits are independent registrations with idempotent cleanup", () => {
  const collection = new Collection();
  let flushes = 0;
  const flush = () => flushes++;
  const first = collection.registerPendingEdit(flush);
  const second = collection.registerPendingEdit(flush);
  expect(collection.hasPendingChanges).toBe(true);
  expect(collection.isSaving).toBe(false);
  first();
  first();
  collection.flushPendingEdits();
  expect(flushes).toBe(1);
  expect(collection.hasPendingChanges).toBe(true);
  second();
  expect(collection.hasPendingChanges).toBe(false);
});

it("flushing skips discarded edits and leaves newly registered edits for the next batch", () => {
  const collection = new Collection();
  const flushed: string[] = [];
  let discard = () => {};
  let releaseNext = () => {};
  const releaseFirst = collection.registerPendingEdit(() => {
    flushed.push("first");
    discard();
    releaseFirst();
    releaseNext = collection.registerPendingEdit(() => flushed.push("next"));
  });
  discard = collection.registerPendingEdit(() => flushed.push("discarded"));
  collection.flushPendingEdits();
  expect(flushed).toEqual(["first"]);
  collection.flushPendingEdits();
  expect(flushed).toEqual(["first", "next"]);
  releaseNext();
  expect(collection.hasPendingChanges).toBe(false);
});

it.effect("superseded registrations cannot clear a new session's pending edits", () =>
  Effect.gen(function* () {
    const collection = new Collection();
    const unregister = collection.registerPendingEdit(() => {});
    collection.setUser("next-owner");
    expect(collection.hasPendingChanges).toBe(false);
    const next = collection.registerPendingEdit(() => {});
    unregister();
    expect(collection.hasPendingChanges).toBe(true);
    next();
    collection.registerPendingEdit(() => {});
    yield* collection.setStore(makeStore());
    expect(collection.hasPendingChanges).toBe(false);
    collection.registerPendingEdit(() => {});
    yield* collection.refresh();
    expect(collection.hasPendingChanges).toBe(false);
  }),
);

it.effect("a prepared copy-number save stays lazy and saves in its captured session", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const f = makeStore({ [core]: { owned: true } });
    yield* collection.setStore(f);
    const save = collection.forSession(collection.setCopyNumber(core, 123));
    expect(f.writes).toBe(0);
    expect(collection.get(core).copyNumber).toBeUndefined();
    yield* save;
    expect(f.state[core].copyNumber).toBe(123);
    expect(f.writes).toBe(1);
  }),
);

for (const switchOwner of [false, true]) {
  it.effect(`a prepared copy-number save cannot write after ${switchOwner ? "an owner" : "a store"} change`, () =>
    Effect.gen(function* () {
      const collection = new Collection(data);
      const first = makeStore({ [core]: { owned: true } });
      yield* collection.setStore(first);
      const save = collection.forSession(collection.setCopyNumber(core, 123));
      if (switchOwner) collection.setUser("next-owner");
      const next = makeStore({ [core]: { owned: true, copyNumber: 42 } });
      yield* collection.setStore(next);
      const result = yield* Effect.exit(save);
      expect(Exit.isFailure(result) && Cause.hasInterrupts(result.cause)).toBe(true);
      expect(first.writes).toBe(0);
      expect(next.writes).toBe(0);
      expect(collection.get(core).copyNumber).toBe(42);
    }),
  );
}

it.effect("backup replacement validates first, saves once, and rolls back on failure", () =>
  Effect.gen(function* () {
    const collection = new Collection(bundleCatalog());
    const plastic = collectionKey("model", "plastic");
    const resin = collectionKey("model", "resin");
    const initial = { [plastic]: { owned: true, copyNumber: 5000 } };
    const f = makeStore(initial);
    yield* collection.setStore(f);
    const json = yield* collection.exportBackup();
    expect(JSON.parse(json).entries).toEqual(initial);
    yield* Effect.flip(collection.restoreBackup("{}"));
    expect(f.writes).toBe(0);
    const replacement = { [resin]: { wished: true, copyNumber: 9999 } };
    const backup = JSON.stringify({ formatVersion: 1, entries: replacement });
    f.failNextSave("unavailable");
    yield* Effect.flip(collection.restoreBackup(backup));
    expect(collection.state).toEqual(initial);
    expect(collection.isSaving).toBe(false);
    yield* collection.restoreBackup(backup);
    expect(collection.state).toEqual(replacement);
    expect(f.state).toEqual(replacement);
    expect(f.writes).toBe(2);
    expect(collection.saveError).toBeUndefined();
  }),
);

it.effect("workbook preview is read-only and a validated import merges one batch", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const unrelated = collectionKey("core", "unrelated-fixture");
    const f = makeStore({ [unrelated]: { owned: true } });
    yield* collection.setStore(f);
    const mapped = workbookMap.rows[0];
    const rows = [{ sheet: mapped.sheet, row: mapped.row, name: mapped.name, wished: true, copyNumber: 5000 }];
    const preview = yield* collection.previewWorkbook(rows);
    expect(f.writes).toBe(0);
    expect(collection.state).toEqual({ [unrelated]: { owned: true } });
    yield* Effect.flip(collection.importWorkbook([...rows, { ...rows[0], name: "Wrong name", row: -1 }]));
    expect(f.writes).toBe(0);
    yield* collection.importWorkbook(rows);
    expect(collection.state).toEqual({ [unrelated]: { owned: true }, ...normalizeSnapshot(preview) });
    expect(f.writes).toBe(1);
  }).pipe(Effect.provideService(FetchHttpClient.Fetch, workbookFetch)),
);

it.effect("a prepared workbook previews against live ownership and commits the reviewed patch", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const mapped = workbookMap.rows.find((row) => row.ownershipScope !== "source-row")!;
    const key = collectionKey(mapped.primary.contentId, mapped.primary.editionId);
    const store = makeStore({ [key]: { owned: true, copyNumber: 7 } });
    yield* collection.setStore(store);
    const fetch = vi.fn(workbookFetch);
    const prepare = collection.prepareWorkbook([{ sheet: mapped.sheet, row: mapped.row, name: mapped.name, wished: true }]);
    expect(fetch).not.toHaveBeenCalled();
    const prepared = yield* prepare.pipe(Effect.provideService(FetchHttpClient.Fetch, fetch));
    expect(prepared.preview()?.patch).toEqual({ [key]: { wished: false } });
    expect(store.writes).toBe(0);

    yield* collection.setOwned(key, false);
    const reviewed = prepared.preview()!;
    expect(reviewed.patch).toEqual({ [key]: { wished: true } });
    expect(store.writes).toBe(1);
    yield* reviewed.commit;
    expect(store.state).toEqual({ [key]: { wished: true, copyNumber: 7 } });
    expect(store.writes).toBe(2);
    expect(fetch).toHaveBeenCalledTimes(1);
  }),
);

it.effect.each(["refresh", "owner change"])("a reviewed workbook expires on %s", (invalidation) =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    collection.setUser("first-owner");
    const first = makeStore();
    yield* collection.setStore(first);
    const row = workbookMap.rows[0];
    const prepared = yield* collection.prepareWorkbook([{ sheet: row.sheet, row: row.row, name: row.name, owned: true }], workbookMap);
    const reviewed = prepared.preview()!;
    const second = makeStore();
    if (invalidation === "refresh") yield* collection.refresh();
    else {
      collection.setUser("second-owner");
      yield* collection.setStore(second);
    }

    expect(prepared.preview()).toBeUndefined();
    const result = yield* Effect.exit(reviewed.commit);
    expect(Exit.isFailure(result) && Cause.hasInterrupts(result.cause)).toBe(true);
    expect(first.writes).toBe(0);
    expect(second.writes).toBe(0);
    expect(collection.state).toEqual({});
  }),
);

it.effect("collection instances stay isolated and copy numbers accept zero through 9999 regardless of run size", () =>
  Effect.gen(function* () {
    const catalog = bundleCatalog();
    catalog.content.model.editions![0].runSize = 5000;
    const first = new Collection(catalog);
    const second = new Collection(catalog);
    const f = makeStore();
    yield* first.setStore(f);
    yield* second.setStore(makeStore());
    const key = collectionKey("model", "plastic");
    for (const value of [0, 5001, 9999]) {
      yield* first.setCopyNumber(key, value);
      expect(first.get(key).copyNumber).toBe(value);
    }
    expect(second.state).toEqual({});
    for (const value of [-1, 10000, NaN, 1.5]) yield* Effect.flip(first.setCopyNumber(key, value));
    expect(first.get(key).copyNumber).toBe(9999);
    expect(f.writes).toBe(3);
    yield* first.setCopyNumber(key, undefined);
    expect(first.get(key)).toEqual({});
    expect(first.pendingSaves).toBe(0);
  }),
);

it.effect("workbook omissions preserve existing fields while explicit false values remove them", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const mapped = workbookMap.rows.find((row) => row.ownershipScope !== "source-row")!;
    const key = collectionKey(mapped.primary.contentId, mapped.primary.editionId);
    const f = makeStore({ [key]: { wished: true, copyNumber: 7 } });
    yield* collection.setStore(f);
    const locator = { sheet: mapped.sheet, row: mapped.row, name: mapped.name };
    yield* collection.importWorkbook([{ ...locator, copyNumber: 9 }]);
    expect(collection.get(key)).toEqual({ wished: true, copyNumber: 9 });
    yield* collection.importWorkbook([{ ...locator, wished: false }]);
    expect(collection.get(key)).toEqual({ copyNumber: 9 });
    yield* collection.setCopyNumber(key, undefined);
    expect(collection.state[key]).toBeUndefined();
    expect(f.state).toEqual({});
  }).pipe(Effect.provideService(FetchHttpClient.Fetch, workbookFetch)),
);

it.effect("switching catalogs refreshes the index without changing snapshots or queued saves", () =>
  Effect.gen(function* () {
    const collection = new Collection();
    const core = collectionKey("core", "1-6");
    const initial = { [core]: { owned: false }, [expansion]: { wished: true } };
    const f = makeStore(initial);
    const saveStarted = yield* Deferred.make<void>();
    const releaseSave = yield* Deferred.make<void>();
    f.onSaveStarted(() => Deferred.succeed(saveStarted, undefined));
    f.waitForSave(Deferred.await(releaseSave));
    yield* collection.setStore(f);

    expect(collection.catalog.entries).toEqual([]);
    const ownership = yield* Effect.forkChild(collection.setManyOwned([core], true), { startImmediately: true });
    yield* Deferred.await(saveStarted);
    const wishlist = yield* Effect.forkChild(collection.toggleWish(dice), { startImmediately: true });
    expect(collection.pendingSaves).toBe(2);
    expect(collection.isSaving).toBe(true);
    const optimisticSnapshot = collection.state;
    expect(f.state).toEqual(initial);

    collection.setCatalog(data);

    expect(collection.catalog.byId.has("white-lion")).toBe(true);
    expect(collection.state).toBe(optimisticSnapshot);
    expect(collection.ownedCount).toBe(1);
    expect(collection.pendingSaves).toBe(2);
    expect(f.writes).toBe(1);
    yield* Deferred.succeed(releaseSave, undefined);
    yield* Fiber.join(ownership);
    yield* Fiber.join(wishlist);
    expect(collection.isSaving).toBe(false);

    expect(collection.state).toEqual({
      [core]: { owned: true },
      [expansion]: { wished: true },
      [dice]: { wished: true },
    });
    expect(f.state).toEqual(collection.state);
    expect(f.writes).toBe(2);
  }),
);

it.effect("workbook ownership records a bundle directly and cannot wish an owned edition", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const source = workbookMap.rows.find(
      (row) =>
        row.primary.category === "bundles" && collection.catalog.includedEditions(row.primary.contentId, row.primary.editionId).length,
    )!;
    const child = collection.catalog.includedEditions(source.primary.contentId, source.primary.editionId)[0];
    const childKey = collectionKey(child.item.id, child.edition.id);
    const parentKey = collectionKey(source.primary.contentId, source.primary.editionId);
    const f = makeStore({ [childKey]: { wished: true } });
    yield* collection.setStore(f);
    const row = { sheet: source.sheet, row: source.row, name: source.name, owned: true };
    const preview = yield* collection.previewWorkbook([row]);
    expect(preview).toEqual({ [parentKey]: { owned: true, wished: false, missing: false } });
    expect(f.writes).toBe(0);
    yield* collection.importWorkbook([row]);
    expect(collection.get(parentKey)).toEqual({ owned: true });
    expect(collection.get(childKey)).toEqual({ wished: true });
    expect(f.writes).toBe(1);
    yield* collection.importWorkbook([{ sheet: source.sheet, row: source.row, name: source.name, wished: true }]);
    expect(collection.getEdition(source.primary.contentId, source.primary.editionId).wished).toBeUndefined();
  }).pipe(Effect.provideService(FetchHttpClient.Fetch, workbookFetch)),
);

it.effect("owning only the 2025 Ultimate Starting Survivor Set counts its price once", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    yield* collection.setStore(makeStore());
    const bundle = collectionKey("starting-survivor-set-kingdom-death-monster-1-6-and-gamblers-chest", "2025");
    yield* collection.toggleOwned(bundle, true);

    expect(collection.totals).toEqual({ USD: 333000 });

    const reloaded = new Collection(data);
    const store = makeStore(collection.state);
    yield* reloaded.setStore(store);
    expect(reloaded.totals).toEqual({ USD: 333000 });
    expect(store.writes).toBe(0);

    yield* reloaded.toggleOwned(collectionKey("core", "1-5"), true);
    expect(reloaded.totals).toEqual({ USD: 358000 });
    yield* reloaded.toggleOwned(bundle, false);
    expect(reloaded.totals).toEqual({ USD: 25000 });
  }),
);

it.effect("bundle commands own included editions and clear their wishes in one save", () =>
  Effect.gen(function* () {
    const collection = new Collection(bundleCatalog());
    const plastic = collectionKey("model", "plastic");
    const resin = collectionKey("model", "resin");
    const f = makeStore({ [plastic]: { wished: true, copyNumber: 9 }, [resin]: { wished: true } });
    yield* collection.setStore(f);
    const item = collection.catalog.byId.get("set");
    const edition = item?.editions?.[0];
    if (!item || !edition) throw new Error("Missing bundle fixture");
    const { setEditionsOwned } = collection;
    const save = setEditionsOwned(
      [
        { item, edition },
        { item, edition },
      ],
      true,
    );
    expect(f.writes).toBe(0);
    expect(collection.wishlistCount).toBe(2);
    yield* save;
    expect(f.writes).toBe(1);
    expect(Object.keys(f.state)).toHaveLength(3);
    expect(f.state[collectionKey("set", "bundle")]).toEqual({ owned: true });
    expect(collection.getEdition("model", "plastic")).toEqual({ owned: true, copyNumber: 9 });
    expect(collection.ownedCount).toBe(0);
    expect(collection.wishlistCount).toBe(1);
    expect(collection.totals).toEqual({ USD: 2000 });
    expect(collection.coverage.edition("model", "plastic")).toMatchObject({ covered: true, source: "owned" });
    expect(collection.coverage.contents("set", "bundle").exactCount).toBe(1);
    expect(collection.coverage.edition("model", "resin").covered).toBe(false);
    yield* collection.reset();
    expect(collection.ownedCount).toBe(0);
    expect(collection.wishlistCount).toBe(0);
    expect(collection.totals).toEqual({});
    expect(collection.coverage.edition("model", "plastic").covered).toBe(false);
  }),
);

it.effect("bundle ownership clears included product wishes and removal clears their ownership", () =>
  Effect.gen(function* () {
    const catalog = bundleCatalog();
    delete catalog.content.model.editions![0]!.includedOnly;
    catalog.content.model.editions![0]!.prices = [500];
    const collection = new Collection(catalog);
    const childKey = collectionKey("model", "plastic");
    const f = makeStore({ [childKey]: { wished: true } });
    yield* collection.setStore(f);
    const set = collection.catalog.byId.get("set")!;
    const edition = set.editions![0]!;

    expect(collection.wishlistCount).toBe(1);
    yield* collection.setEditionsOwned([{ item: set, edition }], true);
    expect(collection.get(childKey)).toEqual({ owned: true });
    expect(collection.wishlistCount).toBe(0);
    expect(collection.ownedCount).toBe(1);
    expect(collection.totals).toEqual({ USD: 2000 });

    yield* collection.setEditionsOwned([{ item: set, edition }], false);
    expect(collection.get(childKey)).toEqual({});
    expect(collection.wishlistCount).toBe(0);
    expect(collection.ownedCount).toBe(0);
  }),
);

it.effect("failed bundle saves restore selections, totals, and coverage together", () =>
  Effect.gen(function* () {
    const collection = new Collection(bundleCatalog());
    const initial = { [collectionKey("model", "plastic")]: { wished: true, missing: true, copyNumber: 9 } };
    const f = makeStore(initial);
    yield* collection.setStore(f);
    const item = collection.catalog.byId.get("set");
    const edition = item?.editions?.[0];
    if (!item || !edition) throw new Error("Missing bundle fixture");
    f.failNextSave("unavailable");
    yield* Effect.flip(collection.setEditionsOwned([{ item, edition }], true));
    expect(collection.state).toEqual(initial);
    expect(f.state).toEqual(initial);
    expect(f.writes).toBe(1);
    expect(collection.ownedCount).toBe(0);
    expect(collection.wishlistCount).toBe(1);
    expect(collection.totals).toEqual({});
    expect(collection.coverage.edition("model", "plastic").covered).toBe(false);
  }),
);

it.effect("removing one bundle unchecks shared components while keeping the other bundle owned", () =>
  Effect.gen(function* () {
    const catalog: Catalog = {
      content: {
        component: { name: "Component", tags: [], editions: [{ id: "plastic", label: "Plastic", format: "physical" }] },
      },
      bundles: {
        first: { name: "First box", tags: [], includes: [{ item: "component", editionId: "plastic" }] },
        second: { name: "Second box", tags: [], includes: [{ item: "component", editionId: "plastic" }] },
      },
      accessories: {},
      homebrew: {},
      "included-only": {},
    };
    const collection = new Collection(catalog);
    yield* collection.setStore(makeStore());
    const first = collection.catalog.byId.get("first")!;
    const second = collection.catalog.byId.get("second")!;
    const component = collection.catalog.byId.get("component")!;
    const targets = [
      { item: first, edition: first.editions![0]! },
      { item: second, edition: second.editions![0]! },
      { item: component, edition: component.editions![0]! },
    ];
    yield* collection.setEditionsOwned(targets, true);
    const firstKey = collectionKey("first", "bundle");
    const secondKey = collectionKey("second", "bundle");
    const componentKey = collectionKey("component", "plastic");
    expect(collection.state).toEqual({
      [firstKey]: { owned: true },
      [secondKey]: { owned: true },
      [componentKey]: { owned: true },
    });
    expect(collection.catalog.coverage(collection.state).edition("component", "plastic").covered).toBe(true);

    yield* collection.setEditionsOwned([{ item: first, edition: first.editions![0]! }], false);
    expect(collection.state[firstKey]).toBeUndefined();
    expect(collection.state[secondKey]).toEqual({ owned: true });
    expect(collection.state[componentKey]).toEqual({ missing: true });
    expect(collection.catalog.coverage(collection.state).edition("component", "plastic").covered).toBe(false);
  }),
);

// This checks the real scheduling boundary before synchronous persistence runs.
it.live("collection commands stay lazy and update optimistically with bound methods", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    collection.setUser("lazy-test");
    const f = makeStore();
    const { setStore, toggleOwned: toggleEditionOwned } = collection;
    const initialize = setStore(f);
    expect(collection.loadStatus).toBe("pending");
    yield* initialize;
    const action = toggleEditionOwned(core);
    expect(collection.get(core)).toEqual({});
    const fiber = yield* Effect.forkChild(action, { startImmediately: true });
    expect(collection.get(core)).toEqual({ owned: true });
    expect(f.state).toEqual({});
    yield* Fiber.join(fiber);
    expect(f.state).toEqual(collection.state);
  }),
);

it.effect("initializing loads a store without writing or migrating snapshots", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const f = makeStore({ [core]: { owned: true }, [dice]: { wished: true } });
    yield* collection.setStore(f);
    expect(collection.state).toEqual(f.state);
    expect(f.writes).toBe(0);
  }),
);

it.effect("load failures stay typed and a retry clears the load error", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    collection.setUser("retry-test");
    const f = makeStore({ [core]: { owned: true } });
    f.failLoad(true);
    const error = yield* Effect.flip(collection.setStore(f));
    expect(error).toBeInstanceOf(CollectionError);
    expect(collection.loadError).toBe(error);
    expect(collection.loadStatus).toBe("error");
    f.failLoad(false);
    yield* collection.refresh();
    expect(collection.loadError).toBeUndefined();
    expect(collection.loadStatus).toBe("ready");
    expect(collection.state).toEqual(f.state);
  }),
);

for (const operation of ["initialize", "refresh"] as const) {
  for (const fails of [false, true]) {
    it.effect(`superseded ${operation} ${fails ? "failure" : "success"} cancels without notifications`, () =>
      Effect.gen(function* () {
        const collection = new Collection(data);
        const started = yield* Deferred.make<void>();
        const release = yield* Deferred.make<void>();
        const slow = makeStore({ [core]: { owned: true } });
        if (operation === "refresh") yield* collection.setStore(slow);
        slow.onLoadStarted(() => Deferred.succeed(started, undefined));
        slow.waitForLoad(Deferred.await(release));
        slow.failLoad(fails);
        const messages: string[] = [];
        const notifications = Layer.succeed(Notifications, {
          success: (message) =>
            Effect.sync(() => {
              messages.push(message);
            }),
          error: (message) =>
            Effect.sync(() => {
              messages.push(message);
            }),
        });
        const action = operation === "initialize" ? collection.setStore(slow) : collection.refresh();
        const first = yield* Effect.forkChild(
          Effect.exit(reportAction(action).pipe(Effect.provide(notifications), Effect.provideService(FetchHttpClient.Fetch, fetch))),
        );
        yield* Deferred.await(started);
        collection.setUser("new-user");
        const fast = makeStore({ [dice]: { wished: true } });
        yield* collection.setStore(fast);
        yield* Deferred.succeed(release, undefined);
        const result = yield* Fiber.join(first);

        expect(Exit.isFailure(result) && Cause.hasInterrupts(result.cause)).toBe(true);
        expect(messages).toEqual([]);
        expect(collection.state).toEqual(fast.state);
        expect(collection.loadStatus).toBe("ready");
        expect(collection.loadError).toBeUndefined();
      }),
    );
  }
}

it.effect("a newer initialization supersedes an older load for the same user", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const started = yield* Deferred.make<void>();
    const release = yield* Deferred.make<void>();
    const slow = makeStore({ [core]: { owned: true } });
    slow.onLoadStarted(() => Deferred.succeed(started, undefined));
    slow.waitForLoad(Deferred.await(release));
    const fast = makeStore({ [dice]: { wished: true } });

    const first = yield* Effect.forkChild(Effect.exit(collection.setStore(slow)));
    yield* Deferred.await(started);
    yield* collection.setStore(fast);
    yield* Deferred.succeed(release, undefined);
    const result = yield* Fiber.join(first);
    expect(Exit.isFailure(result) && Cause.hasInterrupts(result.cause)).toBe(true);

    expect(collection.state).toEqual(fast.state);
    expect(collection.loadStatus).toBe("ready");
    expect(collection.loadError).toBeUndefined();
  }),
);

it.effect("bulk ownership writes dedupe keys, clear wishes when owning, and preserve details when unowning", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const f = makeStore({
      [core]: { owned: true, wished: true, copyNumber: 11 },
      [expansion]: { owned: true, copyNumber: 22 },
      [dice]: { owned: true },
    });
    yield* collection.setStore(f);
    yield* collection.setManyOwned([core, expansion, core], false);
    expect(f.writes).toBe(1);
    expect(collection.get(core)).toEqual({ wished: true, copyNumber: 11 });
    expect(collection.get(expansion)).toEqual({ copyNumber: 22 });
    yield* collection.setManyOwned([core, expansion, core], true);
    expect(f.writes).toBe(2);
    expect(collection.get(core)).toEqual({ owned: true, copyNumber: 11 });
    expect(collection.get(expansion)).toEqual({ owned: true, copyNumber: 22 });
    expect(collection.get(dice)).toEqual({ owned: true });
    expect(f.state).toEqual(collection.state);
  }),
);

it.effect("included checkboxes mark supplied contents missing and restore them without an acquisition", () =>
  Effect.gen(function* () {
    const catalog = bundleCatalog();
    catalog.content.set = {
      ...catalog.bundles.set,
      kind: "box",
      editions: [{ id: "bundle", label: "Box", format: "physical" }],
    };
    delete catalog.bundles.set;
    const collection = new Collection(catalog);
    const parent = collectionKey("set", "bundle");
    const child = collectionKey("model", "plastic");
    const f = makeStore({ [parent]: { owned: true } });
    yield* collection.setStore(f);

    yield* collection.toggleIncludedOwned(child);
    expect(collection.get(child)).toMatchObject({ missing: true });
    expect(collection.state[child]?.owned).not.toBe(true);
    expect(collection.get(parent)).toEqual({ owned: true });
    yield* collection.toggleIncludedOwned(child);
    expect(collection.state[child]).toBeUndefined();
    expect(collection.state[child]?.owned).not.toBe(true);
    expect(collection.catalog.coverage(collection.state).edition("model", "plastic").covered).toBe(true);
    expect(f.state).toEqual(collection.state);
  }),
);

it.effect("unchecking an included product only marks descendants missing when independent coverage remains", () =>
  Effect.gen(function* () {
    const collection = new Collection({
      content: {
        outer: { name: "Outer box", tags: [], includes: ["inner"] },
        inner: { name: "Inner box", tags: [], includes: ["part", "shared"] },
        spare: { name: "Spare box", tags: [], includes: ["shared"] },
        part: { name: "Part", tags: [] },
        shared: { name: "Shared part", tags: [] },
      },
      accessories: {},
      bundles: {},
      homebrew: {},
      "included-only": {},
    });
    const outer = collectionKey("outer", "item");
    const inner = collectionKey("inner", "item");
    const spare = collectionKey("spare", "item");
    const part = collectionKey("part", "item");
    const shared = collectionKey("shared", "item");
    const store = makeStore({ [outer]: { owned: true }, [spare]: { owned: true }, [part]: { wished: true, copyNumber: 42 } });
    yield* collection.setStore(store);

    yield* collection.toggleIncludedOwned(inner, false);
    expect(store.writes).toBe(1);
    expect(store.state).toEqual({
      [outer]: { owned: true },
      [spare]: { owned: true },
      [inner]: { missing: true },
      [part]: { wished: true, copyNumber: 42 },
      [shared]: { missing: true },
    });
    expect(collection.coverage.edition("part", "item").covered).toBe(false);
    expect(collection.coverage.edition("shared", "item").covered).toBe(false);
  }),
);

it.effect("bundle checkboxes restore included contents and clear included acquisitions on removal", () =>
  Effect.gen(function* () {
    const collection = new Collection(bundleCatalog());
    const parent = collectionKey("set", "bundle");
    const child = collectionKey("model", "plastic");
    const f = makeStore({ [parent]: { owned: true, missing: true, copyNumber: 4 }, [child]: { owned: true } });
    yield* collection.setStore(f);

    yield* collection.toggleOwned(parent);
    expect(collection.get(parent)).toEqual({ copyNumber: 4 });
    expect(f.state[parent]?.owned).toBeUndefined();
    expect(collection.get(child)).toEqual({});
    expect(collection.ownedCount).toBe(0);
    expect(collection.coverage.edition("set", "bundle").covered).toBe(false);
    expect(collection.coverage.edition("model", "plastic").covered).toBe(false);
    yield* collection.toggleOwned(parent, false);
    expect(collection.get(parent).owned).toBeUndefined();
    yield* collection.toggleOwned(parent, true);
    yield* collection.setMissing(child, true);
    const writes = f.writes;
    yield* collection.toggleOwned(parent, true);
    expect(f.writes).toBe(writes + 1);
    expect(collection.get(parent)).toEqual({ owned: true, copyNumber: 4 });
    expect(collection.get(child)).toEqual({ owned: true });
    expect(collection.catalog.coverage(collection.state).edition("set", "bundle").covered).toBe(true);

    yield* collection.setOwned(parent, false);
    expect(collection.get(parent)).toEqual({ copyNumber: 4 });
    yield* collection.setMissing(parent, true);
    yield* collection.setOwned(parent, true);
    expect(collection.get(parent)).toEqual({ owned: true, copyNumber: 4 });
    expect(f.state).toEqual(collection.state);
  }),
);

it.effect("bundle ownership changes apply to exact nested contents without changing other editions", () =>
  Effect.gen(function* () {
    const catalog = bundleCatalog();
    catalog.content.model.includes = [{ item: "part", editionId: "item", parentEditionIds: ["plastic"] }];
    catalog.content.part = { name: "Part", tags: [] };
    const collection = new Collection(catalog);
    const parent = collectionKey("set", "bundle");
    const child = collectionKey("model", "plastic");
    const other = collectionKey("model", "resin");
    const part = collectionKey("part", "item");
    const f = makeStore({ [child]: { missing: true, copyNumber: 4 }, [other]: { missing: true }, [part]: { missing: true } });
    yield* collection.setStore(f);
    yield* collection.toggleOwned(parent, true);
    expect(f.writes).toBe(1);
    expect(collection.state).toEqual({
      [parent]: { owned: true },
      [child]: { owned: true, copyNumber: 4 },
      [other]: { missing: true },
      [part]: { owned: true },
    });
    expect(collection.coverage.edition("part", "item").covered).toBe(true);
    yield* collection.toggleIncludedOwned(child, false);
    expect(collection.get(parent).owned).toBe(true);
    expect(collection.get(child).missing).toBe(true);
    yield* collection.toggleWish(child);
    const writes = f.writes;
    yield* collection.toggleOwned(parent, false);
    expect(f.writes).toBe(writes + 1);
    expect(collection.state).toEqual({ [child]: { wished: true, copyNumber: 4 }, [other]: { missing: true } });
    expect(collection.coverage.edition("part", "item").covered).toBe(false);
    expect(f.state).toEqual(collection.state);
  }),
);

it.effect("unchecking any physical expansion from Expansions of Death removes its contents and keeps the bundle", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const store = makeStore();
    yield* collection.setStore(store);
    const bundleId = "expansion-of-death-vol-1-6";
    for (const [bundleEdition, expansionCount] of [
      ["1-6", 12],
      ["1-6-2026", 7],
    ] as const) {
      const bundle = collectionKey(bundleId, bundleEdition);
      const expansions = collection.catalog
        .includedEditions(bundleId, bundleEdition, false)
        .filter(({ item }) => item.id.startsWith("expansion-"));
      expect(expansions).toHaveLength(expansionCount);
      yield* collection.toggleOwned(bundle, true);
      const acquired = collection.state;

      for (const { item, edition } of expansions) {
        const key = collectionKey(item.id, edition.id);
        const { children, count } = collection.coverage.contents(item.id, edition.id);
        expect(count, item.name).toBe(children.length);
        yield* collection.toggleOwned(key, false);
        yield* collection.refresh();
        expect(collection.get(key).owned, item.name).toBeUndefined();
        const remaining = collection.coverage.contents(item.id, edition.id).children.filter((child) => child.covered);
        expect(
          remaining.map((child) => child.name),
          item.name,
        ).toEqual([]);
        expect(collection.get(bundle).owned).toBe(true);
        for (const sibling of expansions) {
          if (sibling.item.id !== item.id) expect(collection.getEdition(sibling.item.id, sibling.edition.id).owned).toBe(true);
        }
        yield* collection.toggleOwned(key, true);
        expect(collection.state, item.name).toEqual(acquired);
      }
      yield* collection.toggleOwned(bundle, false);
    }
  }),
);

it.effect("unchecking Gambler's Chest clears the matching Satan Pledge rewards", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    yield* collection.setStore(makeStore());
    const pledge = collectionKey("satan-pledge", "pledge");
    const chest = collectionKey("expansion-gamblers-chest", "box");
    const model = collectionKey("anna-the-gourmet-hunter", "plastic");
    yield* collection.toggleOwned(pledge, true);
    yield* collection.toggleOwned(chest, true);
    yield* collection.toggleOwned(chest, false);
    yield* collection.refresh();
    expect(collection.get(model).owned).toBeUndefined();
    expect(collection.coverage.contents("expansion-gamblers-chest", "box").exactCount).toBe(0);
    expect(collection.get(pledge).owned).toBe(true);
    expect(collection.getEdition("wanderer-aeneas", "box").owned).toBe(true);
    yield* collection.toggleOwned(chest, true);
    expect(collection.coverage.edition("anna-the-gourmet-hunter", "plastic").covered).toBe(true);
  }),
);

it.effect("ordinary product ownership restores included coverage without acquiring components", () =>
  Effect.gen(function* () {
    const catalog = bundleCatalog();
    catalog.content.model.includes = [{ item: "part", editionId: "item", parentEditionIds: ["resin"] }];
    catalog["included-only"].part = { name: "Part", tags: [] };
    const collection = new Collection(catalog);
    const parent = collectionKey("model", "resin");
    const child = collectionKey("part", "item");
    const f = makeStore({ [child]: { missing: true } });
    yield* collection.setStore(f);
    yield* collection.toggleOwned(parent);
    expect(collection.state).toEqual({ [parent]: { owned: true } });
    expect(collection.coverage.edition("part", "item").covered).toBe(true);
    expect(f.writes).toBe(1);
    expect(f.state).toEqual(collection.state);
  }),
);

it.effect("included controls keep missing overrides only while another source supplies the content", () =>
  Effect.gen(function* () {
    const collection = new Collection(bundleCatalog());
    const parent = collectionKey("set", "bundle");
    const child = collectionKey("model", "plastic");
    const f = makeStore({ [parent]: { owned: true }, [child]: { owned: true } });
    yield* collection.setStore(f);

    yield* collection.toggleIncludedOwned(child, false);
    expect(collection.get(child)).toEqual({ missing: true });
    expect(collection.get(parent)).toEqual({ owned: true });
    yield* collection.toggleOwned(parent, false);
    yield* collection.toggleIncludedOwned(child, false);
    expect(collection.state).toEqual({});
    yield* collection.toggleIncludedOwned(child, true);
    expect(collection.get(child)).toEqual({ owned: true });
    yield* collection.toggleIncludedOwned(child, false);
    expect(collection.state).toEqual({});
    expect(f.state).toEqual({});
  }),
);

it.effect("product ownership is independent of covered contents and clears its own wish and missing state", () =>
  Effect.gen(function* () {
    const collection = new Collection(bundleCatalog());
    const parent = collectionKey("set", "bundle");
    const child = collectionKey("model", "plastic");
    const f = makeStore({ [parent]: { owned: true }, [child]: { wished: true, missing: true } });
    yield* collection.setStore(f);
    yield* collection.toggleOwned(child);
    expect(collection.get(child)).toEqual({ owned: true });
    yield* collection.toggleOwned(child);
    expect(collection.state[child]).toBeUndefined();
    expect(collection.coverage.edition("model", "plastic").covered).toBe(true);
    expect(collection.get(parent)).toEqual({ owned: true });
  }),
);

it.effect("Core 1.5 with upgrades supplies Core 1.6 contents without owning the Core 1.6 product", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const previous = collectionKey("core", "1-5");
    const current = collectionKey("core", "1-6");
    const gameplay = collectionKey("core-upgrade", "1-6");
    const rulebook = collectionKey("core-rulebook-upgrade", "1-6");
    const f = makeStore();
    yield* collection.setStore(f);
    yield* collection.toggleOwned(previous, true);
    expect(collection.coverage.edition("core", "1-6").covered).toBe(false);
    yield* collection.toggleOwned(gameplay, true);
    yield* collection.toggleOwned(rulebook, true);
    expect(collection.coverage.edition("core", "1-6").covered).toBe(false);
    expect(collection.coverage.edition("core-gameplay", "1-6").covered).toBe(true);
    expect(collection.coverage.edition("kingdom-death-monster-rulebook", "1-6").covered).toBe(true);
    expect(collection.get(current).owned).toBeUndefined();
    expect(collection.owned.some(({ item, edition }) => item.id === "core" && edition.id === "1-6")).toBe(false);
    yield* collection.toggleOwned(current, true);
    expect(collection.get(current).owned).toBe(true);

    const writes = f.writes;
    yield* collection.toggleOwned(current, false);
    expect(f.writes).toBe(writes + 1);
    expect(collection.state[current]).toBeUndefined();
    expect(collection.get(gameplay).owned).toBe(true);
    expect(collection.get(rulebook).owned).toBe(true);
    expect(collection.coverage.edition("core-gameplay", "1-6").covered).toBe(false);
    expect(collection.coverage.edition("kingdom-death-monster-rulebook", "1-6").covered).toBe(false);
    expect(collection.coverage.edition("core", "1-6").covered).toBe(false);
    expect(collection.get(previous).owned).toBe(true);
    expect(collection.coverage.edition("core", "1-5").covered).toBe(true);
    expect(collection.coverage.edition("butcher", "plastic").covered).toBe(false);
    expect(f.state).toEqual(collection.state);
  }),
);

it.effect("a failed bundle removal restores ownership of the bundle and its included editions", () =>
  Effect.gen(function* () {
    const collection = new Collection(bundleCatalog());
    const parent = collectionKey("set", "bundle");
    const child = collectionKey("model", "plastic");
    const initial = { [parent]: { owned: true }, [child]: { owned: true, copyNumber: 4 } };
    const f = makeStore(initial);
    yield* collection.setStore(f);
    f.failNextSave("unavailable");
    yield* Effect.flip(collection.toggleOwned(parent, false));
    expect(f.writes).toBe(1);
    expect(collection.state).toEqual(initial);
    expect(f.state).toEqual(initial);
  }),
);

it.effect("a failed included restoration preserves the missing override and direct product ownership", () =>
  Effect.gen(function* () {
    const collection = new Collection(bundleCatalog());
    const parent = collectionKey("set", "bundle");
    const child = collectionKey("model", "plastic");
    const initial = { [parent]: { owned: true }, [child]: { missing: true } };
    const f = makeStore(initial);
    yield* collection.setStore(f);
    f.failNextSave("unavailable");
    yield* Effect.flip(collection.toggleIncludedOwned(child));
    expect(f.writes).toBe(1);
    expect(collection.state).toEqual(initial);
    expect(f.state).toEqual(initial);
  }),
);

it.effect("edition missing marks toggle without changing the ownership choice", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const key = collectionKey("core", "1.6");
    const f = makeStore({ [key]: { owned: true, copyNumber: 4 } });
    yield* collection.setStore(f);

    yield* collection.setMissing(key, true);
    expect(collection.get(key)).toEqual({ owned: true, copyNumber: 4, missing: true });
    yield* collection.setMissing(key, false);
    expect(collection.get(key)).toEqual({ owned: true, copyNumber: 4 });
    expect(f.state).toEqual(collection.state);
    expect(f.writes).toBe(2);
  }),
);

it.effect("a failed save records the error and rolls back only its patch", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const initial = { [core]: { owned: false, copyNumber: 7 }, [dice]: { wished: true } };
    const f = makeStore(initial);
    yield* collection.setStore(f);
    f.failNextSave("unavailable");

    const error = yield* Effect.flip(collection.toggleOwned(core));
    expect(error).toBeInstanceOf(CollectionError);
    expect(collection.saveError).toBe(error);
    expect(collection.canWrite).toBe(true);
    expect(collection.state).toEqual(initial);
    expect(f.state).toEqual(collection.state);
  }),
);

it.effect("a stale save blocks edits until refresh succeeds", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const initial = { [core]: { owned: false, copyNumber: 13 } };
    const f = makeStore(initial);
    yield* collection.setStore(f);
    f.failNextSave("stale");

    const stale = yield* Effect.flip(collection.toggleOwned(core));
    expect(stale).toBeInstanceOf(CollectionError);
    expect(collection.saveError).toBe(stale);
    expect(collection.needsRefresh).toBe(true);
    expect(collection.canWrite).toBe(false);
    expect(collection.state).toEqual(initial);

    const guarded = yield* Effect.flip(collection.setCopyNumber(dice, 99));
    expect(guarded).toBeInstanceOf(CollectionError);
    expect(f.writes).toBe(1);
    expect(collection.state).toEqual(initial);

    f.failLoad(true);
    const refreshError = yield* Effect.flip(collection.refresh());
    expect(refreshError).toBeInstanceOf(CollectionError);
    expect(collection.needsRefresh).toBe(true);
    expect(collection.canWrite).toBe(false);

    const remote = { [core]: { owned: true, copyNumber: 27 }, [dice]: { wished: true } };
    f.replaceState(remote);
    f.failLoad(false);
    yield* collection.refresh();
    expect(collection.needsRefresh).toBe(false);
    expect(collection.canWrite).toBe(true);
    expect(collection.saveError).toBeUndefined();
    expect(collection.state).toEqual(remote);
    yield* collection.setCopyNumber(dice, 42);
    expect(collection.get(dice)).toEqual({ wished: true, copyNumber: 42 });
  }),
);

it.effect("change notices block edits without replacing state, survive refresh races, and release their subscription", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const f = makeStore({ [core]: { owned: true } });
    const events = yield* Queue.make<boolean>();
    const delivered = yield* Queue.make<void>();
    const released = yield* Deferred.make<void>();
    const changes = Stream.fromQueue(events).pipe(Stream.ensuring(Deferred.succeed(released, undefined)));
    // An acknowledgement after each stream element makes these race checks deterministic.
    const watched = { ...f, changes: changes.pipe(Stream.tap(() => Queue.offer(delivered, undefined))) };
    yield* collection.setStore(watched);
    const active = yield* Effect.forkChild(collection.observeChanges());
    yield* Queue.offer(events, true);
    yield* Queue.take(delivered);
    yield* Effect.yieldNow;
    expect(collection.needsRefresh).toBe(true);
    expect(collection.canWrite).toBe(false);
    expect(collection.state).toEqual({ [core]: { owned: true } });
    expect(collection.saveError).toBeUndefined();
    expect((yield* Effect.flip(collection.toggleWish(dice))).operation).toBe("save");
    expect(f.writes).toBe(0);
    f.replaceState({ [dice]: { wished: true } });
    yield* collection.refresh();
    expect(collection.needsRefresh).toBe(false);
    expect(collection.state).toEqual({ [dice]: { wished: true } });
    const started = yield* Deferred.make<void>();
    const finish = yield* Deferred.make<void>();
    f.onLoadStarted(() => Deferred.succeed(started, undefined));
    f.waitForLoad(Deferred.await(finish));
    const refresh = yield* Effect.forkChild(collection.refresh());
    yield* Deferred.await(started);
    expect(collection.canObserve).toBe(true);
    yield* Queue.offer(events, true);
    yield* Queue.take(delivered);
    yield* Effect.yieldNow;
    yield* Deferred.succeed(finish, undefined);
    yield* Fiber.join(refresh);
    expect(collection.needsRefresh).toBe(true);
    yield* collection.setStore(makeStore());
    yield* Queue.offer(events, true);
    yield* Queue.take(delivered);
    yield* Effect.yieldNow;
    expect(collection.needsRefresh).toBe(false);
    yield* Fiber.interrupt(active);
    yield* Deferred.await(released);
  }),
);

it.effect("an observer failure blocks editing, preserves the snapshot, and allows resubscription after refresh", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const f = makeStore({ [core]: { owned: true } });
    const released = yield* Deferred.make<void>();
    let subscriptions = 0;
    const changes = Stream.unwrap(
      Effect.sync(() => {
        subscriptions += 1;
        return subscriptions === 1
          ? Stream.fail(new StoreError({ operation: "load", reason: "unavailable", cause: "Observer failed" }))
          : Stream.succeed(true);
      }),
    ).pipe(Stream.ensuring(Deferred.succeed(released, undefined)));
    yield* collection.setStore({ ...f, changes });
    const error = yield* Effect.flip(collection.observeChanges());
    expect(collection.loadError).toBe(error);
    expect(collection.loadStatus).toBe("error");
    expect(collection.canWrite).toBe(false);
    expect(collection.canObserve).toBe(false);
    expect(collection.state).toEqual(f.state);
    expect(yield* Deferred.isDone(released)).toBe(true);
    yield* Effect.flip(collection.toggleOwned(core));
    expect(f.writes).toBe(0);
    const loading = yield* Deferred.make<void>();
    const release = yield* Deferred.make<void>();
    f.onLoadStarted(() => Deferred.succeed(loading, undefined));
    f.waitForLoad(Deferred.await(release));
    const retry = yield* Effect.forkChild(collection.refresh());
    yield* Deferred.await(loading);
    expect(collection.canObserve).toBe(false);
    yield* Deferred.succeed(release, undefined);
    yield* Fiber.join(retry);
    expect(collection.loadError).toBeUndefined();
    expect(collection.canWrite).toBe(true);
    yield* collection.observeChanges();
    expect(subscriptions).toBe(2);
    expect(collection.needsRefresh).toBe(true);
  }),
);

it.effect("observer defects block edits without turning cancellation into a load failure", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const f = makeStore({ [core]: { owned: true } });
    yield* collection.setStore({ ...f, changes: Stream.die("Observer defect") });
    const result = yield* Effect.exit(collection.observeChanges());
    expect(Exit.isFailure(result)).toBe(true);
    expect(collection.loadError?.cause).toSatisfy(Cause.isCause);
    expect(collection.canWrite).toBe(false);
    yield* collection.setStore({ ...f, changes: Stream.fromEffect(Effect.interrupt) });
    yield* Effect.exit(collection.observeChanges());
    expect(collection.loadStatus).toBe("ready");
    expect(collection.loadError).toBeUndefined();
  }),
);

for (const operation of ["import", "export"] as const) {
  for (const fails of [false, true]) {
    it.effect(`a superseded workbook ${operation} download ${fails ? "failure" : "success"} cannot affect the next owner`, () =>
      Effect.gen(function* () {
        const collection = new Collection(data);
        collection.setUser("first-owner");
        const first = makeStore();
        yield* collection.setStore(first);
        const started = yield* Deferred.make<void>();
        const download = Promise.withResolvers<Response>();
        const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(() => {
          Effect.runSync(Deferred.succeed(started, undefined));
          return download.promise;
        });
        const messages: string[] = [];
        const notify = (message: string) =>
          Effect.sync(() => {
            messages.push(message);
          });
        const notifications = Layer.succeed(Notifications, { success: notify, error: notify });
        const row = workbookMap.rows[0];
        const action =
          operation === "import"
            ? collection.importWorkbook([{ sheet: row.sheet, row: row.row, name: row.name, owned: true }])
            : collection.exportMappedWorkbook();
        const active = yield* Effect.forkChild(
          Effect.exit(
            reportAction<Effect.Success<typeof action>>(action).pipe(
              Effect.provide(notifications),
              Effect.provideService(FetchHttpClient.Fetch, fetch),
            ),
          ),
        );
        yield* Deferred.await(started);
        collection.setUser("second-owner");
        const second = makeStore();
        yield* collection.setStore(second);
        if (fails) download.reject(new TypeError("Failed to fetch"));
        else download.resolve(Response.json(workbookMap));
        const result = yield* Fiber.join(active);
        expect(Exit.isFailure(result) && Cause.hasInterrupts(result.cause)).toBe(true);
        expect(collection.state).toEqual({});
        expect(first.writes).toBe(0);
        expect(second.writes).toBe(0);
        expect(collection.loadError).toBeUndefined();
        expect(collection.saveError).toBeUndefined();
        expect(messages).toEqual([]);
      }).pipe(Effect.provideService(FetchHttpClient.Fetch, workbookFetch)),
    );
  }
}

it.effect("invalid command keys fail without defects or optimistic writes", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const storage = makeStore();
    yield* collection.setStore(storage);
    const invalid = '[ "core", "1.6" ]';
    const commands = [
      collection.setManyOwned([core, invalid], true),
      collection.toggleIncludedOwned(invalid),
      collection.toggleWish(invalid),
      collection.setMissing(invalid, true),
      collection.setCopyNumber(invalid, 1),
      collection.setCopyNumber(invalid, undefined),
    ];
    for (const command of commands) {
      expect(yield* command.pipe(Effect.flip)).toMatchObject({
        _tag: "CollectionError",
        operation: "save",
        itemIds: [invalid],
        message: "Collection entry has an invalid key.",
      });
      expect(collection.state).toEqual({});
      expect(storage.writes).toBe(0);
    }
  }),
);
