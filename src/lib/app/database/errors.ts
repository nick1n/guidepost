export class DatabaseInvalidated extends Error {
  readonly _tag = "DatabaseInvalidated";

  constructor() {
    super("Database changed. Reload this page.");
  }
}
