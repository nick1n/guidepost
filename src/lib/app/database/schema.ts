import Dexie, { type Table } from "dexie";
import { Schema } from "effect";
import { EntryStateSchema } from "#lib/types/index.ts";
import { DATABASE_NAME } from "#lib/constants.ts";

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

/** One schema per app database. Feature adapters own transaction boundaries. */
export class Database extends Dexie {
  declare readonly entries: Table<EntryRow, string>;
  declare readonly metadata: Table<Metadata, string>;
  declare readonly preferences: Table<unknown, string>;
  declare readonly referenceCardDrafts: Table<unknown, string>;
  declare readonly huntDecks: Table<unknown, string>;

  constructor(name: string = DATABASE_NAME) {
    super(name, { autoOpen: false });
    this.version(1).stores({
      entries: "id, ownerId",
      metadata: "ownerId",
      preferences: "",
      referenceCardDrafts: "",
      huntDecks: "",
    });
  }
}
