import { Effect, Schema } from "effect";
import { saveSchema, type Save } from "./decks.ts";

export class TracksError extends Schema.TaggedError<TracksError>()("TracksError", { message: Schema.String, cause: Schema.Defect() }) {}
const settlementKey = "settlement-v2";
const decode = Schema.decodeUnknownSync(saveSchema);
export function settlement(next?: Save, name = "guidepost") {
  return Effect.tryPromise({
    try: async () => {
      const { Database } = await import("#lib/app/database.ts");
      const db = new Database(name);
      try {
        await db.open();
        return await db.transaction(next ? "rw" : "r", db.huntDecks, async () => {
          const value = await db.huntDecks.get(settlementKey);
          const saved = value === undefined ? undefined : decode(value);
          if (!next) return saved;
          if ((saved?.revision ?? 0) !== next.revision)
            throw new TracksError({ message: "The decks changed in another tab. Reload to use the latest save.", cause: "revision" });
          const update = { ...next, revision: next.revision + 1 };
          await db.huntDecks.put(update, settlementKey);
          return update;
        });
      } finally {
        db.close();
      }
    },
    catch: (cause) =>
      cause instanceof TracksError
        ? cause
        : new TracksError({
            message: next ? "Could not save the decks. Reload and try again." : "Could not load the settlement on this device.",
            cause,
          }),
  });
}
