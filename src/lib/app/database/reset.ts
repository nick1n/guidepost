import { Effect, Schema } from "effect";
import { DATABASE_NAME } from "#lib/constants.ts";

export class ResetError extends Schema.TaggedError<ResetError>()("ResetError", {
  message: Schema.String,
  cause: Schema.Defect(),
}) {}

const storageError = (cause: unknown) =>
  new ResetError({ message: "Could not delete saved data. Try resetting again or reload Guidepost.", cause });

/** Called only after storage sessions stop. */
export const deleteSavedDatabase = Effect.fn("SavedData.deleteDatabase")(function* (onBlocked?: () => void) {
  yield* Effect.tryPromise({
    try: async (signal) => {
      const { default: Dexie } = await import("dexie");
      signal.throwIfAborted();
      const db = new Dexie(DATABASE_NAME);
      db.on("blocked", () => {
        if (!signal.aborted) onBlocked?.();
      });
      await db.delete();
    },
    catch: storageError,
  });
});

export const resetSavedData = Effect.fn("SavedData.reset")(function* (options: {
  prepare: Effect.Effect<void>;
  stop: Effect.Effect<void>;
  reload: Effect.Effect<void>;
  onBlocked?: () => void;
}) {
  yield* options.prepare;
  yield* options.stop;
  yield* deleteSavedDatabase(options.onBlocked);
  yield* options.reload;
});
