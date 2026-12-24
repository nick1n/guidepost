import "fake-indexeddb/auto";
import Dexie from "dexie";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { databaseFixture } from "../../fixtures/database.ts";

const database = databaseFixture();
const currentStores = {
  entries: "id, ownerId",
  metadata: "ownerId",
  preferences: "",
  referenceCardDrafts: "",
  huntDecks: "",
};
const savedPreference = { glass: false };

async function seed(name: string, version: number, stores: Record<string, string | null>) {
  const db = new Dexie(name);
  db.version(version).stores(stores);
  try {
    await db.open();
    await db.table("preferences").put(savedPreference, "app");
  } finally {
    db.close();
  }
}

it.each([
  { description: "version 2 with the current stores", version: 2, stores: currentStores },
  { description: "version 3 with the current stores", version: 3, stores: currentStores },
  { description: "version 1 missing the owner index", version: 1, stores: { ...currentStores, entries: "id" } },
  { description: "version 1 with a unique owner index", version: 1, stores: { ...currentStores, entries: "id, &ownerId" } },
  { description: "version 1 missing the hunt deck store", version: 1, stores: { ...currentStores, huntDecks: null } },
])("recreates an incompatible database with $description", async ({ version, stores }) => {
  const fixture = database();
  await seed(fixture.name, version, stores);

  const session = fixture.session();
  const db = await Effect.runPromise(session.open);
  expect(db.backendDB().version).toBe(10);
  expect(await db.preferences.get("app")).toBeUndefined();
  expect(await db.huntDecks.count()).toBe(0);

  const entry = { id: "entry", ownerId: "guest", contentId: "core", editionId: "item", state: { owned: true } };
  const second = { ...entry, id: "second", editionId: "sim" };
  await db.entries.bulkAdd([entry, second]);
  await Effect.runPromise(session.finalize);

  const reopened = await Effect.runPromise(fixture.session().open);
  expect(await reopened.entries.where("ownerId").equals("guest").toArray()).toEqual([entry, second]);
});

it("preserves records in a current database across reopen, including malformed values", async () => {
  const fixture = database();
  const session = fixture.session();
  const db = await Effect.runPromise(session.open);
  const malformed = { option: null };
  await db.preferences.put(savedPreference, "app");
  await db.preferences.put(malformed, "hunt");
  await Effect.runPromise(session.finalize);

  const reopened = await Effect.runPromise(fixture.session().open);
  expect(await reopened.preferences.get("app")).toEqual(savedPreference);
  expect(await reopened.preferences.get("hunt")).toEqual(malformed);
});

it("leaves other databases intact while recovering the session database", async () => {
  const fixture = database();
  const other = database();
  await seed(fixture.name, 3, currentStores);
  await seed(other.name, 3, currentStores);

  const db = await Effect.runPromise(fixture.session().open);
  expect(await db.preferences.get("app")).toBeUndefined();

  const untouched = new Dexie(other.name);
  try {
    await untouched.open();
    expect(untouched.verno).toBe(3);
    expect(await untouched.table("preferences").get("app")).toEqual(savedPreference);
  } finally {
    untouched.close();
  }
});

it("does not delete data when storage inspection fails", async () => {
  const fixture = database();
  await seed(fixture.name, 1, currentStores);
  const session = fixture.session();
  const inspect = vi.spyOn(indexedDB, "databases").mockRejectedValueOnce(new Error("Storage unavailable"));
  try {
    await expect(Effect.runPromise(session.open)).rejects.toThrow("Storage unavailable");
  } finally {
    inspect.mockRestore();
  }
  const db = await Effect.runPromise(session.open);
  expect(await db.preferences.get("app")).toEqual(savedPreference);
});

it("leaves a newer database version and its records intact", async () => {
  const fixture = database();
  await seed(fixture.name, 4, { ...currentStores, huntDecks: null, future: "id" });

  await expect(Effect.runPromise(fixture.session().open)).rejects.toThrow("Unsupported Guidepost database version 4");

  const newer = new Dexie(fixture.name);
  try {
    await newer.open();
    expect(newer.verno).toBe(4);
    expect(newer.tables.map(({ name }) => name)).toContain("future");
    expect(await newer.table("preferences").get("app")).toEqual(savedPreference);
  } finally {
    newer.close();
  }
});
