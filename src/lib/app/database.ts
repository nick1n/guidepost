import Dexie, { type Table } from "dexie";
import { Schema } from "effect";
import { EntryStateSchema } from "#lib/types/index.ts";

export const EntryRow = Schema.Struct({
  id: Schema.String,
  ownerId: Schema.String,
  contentId: Schema.NonEmptyString,
  editionId: Schema.NonEmptyString,
  state: EntryStateSchema,
});
export interface EntryRow extends Schema.Schema.Type<typeof EntryRow> {}

export const Metadata = Schema.Struct({
  ownerId: Schema.String,
  schemaVersion: Schema.Literal(1),
  revision: Schema.String,
});
export interface Metadata extends Schema.Schema.Type<typeof Metadata> {}

/** Temporary development reset. Inspect the installed schema before Dexie can patch it on open. */
export async function clearIncompatibleTestData(expected: Database) {
  const inspect = async () => {
    if (indexedDB.databases && !(await indexedDB.databases()).some(({ name }) => name === expected.name)) return;

    // Without a declared version Dexie reads the existing stores and indexes as-is.
    const installed = new Dexie(expected.name);
    try {
      await installed.open();
      // Dexie can finish opening after a failed schema inspection. Never reset on an incomplete read.
      if (installed.tables.length !== installed.backendDB().objectStoreNames.length) {
        throw new Error("Could not inspect all Guidepost tables");
      }
      const matches =
        installed.verno === expected.verno &&
        installed.tables.length === expected.tables.length &&
        expected.tables.every(({ name, schema }) => {
          const actual = installed.tables.find((table) => table.name === name)?.schema;
          return (
            actual?.primKey.src === schema.primKey.src &&
            actual.indexes.length === schema.indexes.length &&
            schema.indexes.every((index) =>
              actual.indexes.some((other) => other.name === index.name && other.keyPath === index.keyPath && other.src === index.src),
            )
          );
        });
      if (matches) return;
    } catch (cause) {
      if (cause instanceof Dexie.NoSuchDatabaseError) return;
      throw cause;
    } finally {
      installed.close();
    }
    await Dexie.delete(expected.name);
  };

  // Two tabs must not both decide to delete the same database before either resets it.
  if (navigator.locks) await navigator.locks.request(`guidepost-reset:${expected.name}`, inspect);
  else await inspect();
}

/** One schema per app database. Feature adapters own transaction boundaries. */
export class Database extends Dexie {
  readonly entries: Table<EntryRow, string>;
  readonly metadata: Table<Metadata, string>;
  readonly preferences: Table<unknown, string>;
  readonly referenceCardDrafts: Table<unknown, string>;
  readonly huntDecks: Table<unknown, string>;

  constructor(name = "guidepost") {
    super(name, { autoOpen: false });
    this.version(1).stores({
      entries: "id, ownerId",
      metadata: "ownerId",
      preferences: "",
      referenceCardDrafts: "",
      huntDecks: "",
    });
    this.huntDecks = this.table("huntDecks");
    this.entries = this.table("entries");
    this.metadata = this.table("metadata");
    this.preferences = this.table("preferences");
    this.referenceCardDrafts = this.table("referenceCardDrafts");
  }
}
