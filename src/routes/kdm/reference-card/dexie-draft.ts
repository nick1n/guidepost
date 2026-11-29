import { Effect, Schema } from "effect";
import { Database } from "#lib/app/database.ts";
import { DraftError, DraftRecord, type Draft } from "./draft-record";

const draftKey = "current";
const decode = Schema.decodeUnknownEffect(DraftRecord);
const loadError = (cause: unknown) => new DraftError({ message: "Could not open the saved card draft.", cause });

export function createDraftStore(name?: string) {
  const db = new Database(name);
  return {
    load: Effect.fn("ReferenceCards.loadDraft")(function* () {
      const saved = yield* Effect.tryPromise({
        try: async () => {
          await db.open();
          return db.referenceCardDrafts.get(draftKey);
        },
        catch: loadError,
      });
      if (saved !== undefined) return yield* decode(saved).pipe(Effect.mapError(loadError));
    }),
    save: Effect.fn("ReferenceCards.saveDraft")((draft: Draft, expectedRevision: string | undefined) =>
      Effect.tryPromise({
        try: () =>
          db.transaction("rw", db.referenceCardDrafts, async () => {
            const current = await db.referenceCardDrafts.get(draftKey);
            if (
              (current !== undefined &&
                (typeof current !== "object" || current === null || !("revision" in current) || current.revision !== expectedRevision)) ||
              (current === undefined && expectedRevision !== undefined)
            ) {
              throw new DraftError({ message: "The saved card changed in another tab. Reload to continue autosaving.", conflict: true });
            }
            const revision = crypto.randomUUID();
            await db.referenceCardDrafts.put({ version: 1, revision, draft }, draftKey);
            return revision;
          }),
        catch: (cause) => (cause instanceof DraftError ? cause : new DraftError({ message: "Could not save the card draft.", cause })),
      }),
    ),
    close: () => db.close(),
  };
}
