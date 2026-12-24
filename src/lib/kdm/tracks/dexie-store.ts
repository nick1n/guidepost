import { Schema } from "effect";
import type { DatabaseSession } from "#lib/app/database/session.ts";
import { assertRevision } from "#lib/app/database/revision.ts";
import { saveSchema, type Save } from "./decks.ts";

export class TracksError extends Schema.TaggedError<TracksError>()("TracksError", { message: Schema.String, cause: Schema.Defect() }) {}
const settlementKey = "settlement-v2";
const decode = Schema.decodeUnknownSync(Schema.UndefinedOr(saveSchema));
export function settlement(session: DatabaseSession, next?: Save) {
  if (next === undefined) {
    return session.run(
      (db) => db.huntDecks.get(settlementKey).then(decode),
      (cause) => new TracksError({ message: "Could not load the settlement on this device.", cause }),
      { readOnly: true },
    );
  }
  return session.run(
    (db) =>
      db.transaction("rw", db.huntDecks, async () => {
        const saved = decode(await db.huntDecks.get(settlementKey));
        assertRevision(
          saved,
          { expected: next.revision, whenMissing: 0 },
          () => new TracksError({ message: "The decks changed in another tab. Reload to use the latest save.", cause: "revision" }),
        );
        const update = { ...next, revision: next.revision + 1 };
        await db.huntDecks.put(update, settlementKey);
        return update;
      }),
    (cause) =>
      cause instanceof TracksError ? cause : new TracksError({ message: "Could not save the decks. Reload and try again.", cause }),
  );
}
