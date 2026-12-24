import { Schema } from "effect";

export class DatabaseInvalidated extends Schema.TaggedError<DatabaseInvalidated>()("DatabaseInvalidated", {}) {
  get message() {
    return "Database changed. Reload this page.";
  }
}
