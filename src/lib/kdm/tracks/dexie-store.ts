import { type Effect, Schema } from "effect";
import type { DatabaseSession } from "#lib/app/database/session.ts";
import { DatabaseInvalidated } from "#lib/app/database/errors.ts";
import { assertRevision } from "#lib/app/database/revision.ts";
import { saveSchema, type Save } from "./decks.ts";

export class TracksError extends Schema.TaggedError<TracksError>()("TracksError", { message: Schema.String, cause: Schema.Defect() }) {}
type SettlementError = DatabaseInvalidated | TracksError;
const settlementKey = "settlement-v2";
const decode = Schema.decodeUnknownSync(Schema.UndefinedOr(saveSchema));

function settlementError(message: string) {
  return (cause: unknown) =>
    cause instanceof DatabaseInvalidated || cause instanceof TracksError ? cause : new TracksError({ message, cause });
}

export function settlement(session: DatabaseSession, next?: undefined): Effect.Effect<Save | undefined, SettlementError>;
export function settlement(session: DatabaseSession, next: Save): Effect.Effect<Save, SettlementError>;
export function settlement(session: DatabaseSession, next?: Save) {
  if (next === undefined) {
    return session.run(
      // IndexedDB reads provide an owned copy, and decoding validates its shape.
      (db) => db.huntDecks.get(settlementKey).then((value) => decode(value) as Save | undefined),
      settlementError("Could not load the settlement on this device."),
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
    settlementError("Could not save the decks. Reload and try again."),
  );
}
