import Dexie from "dexie";
import { Effect, Equal, Schema } from "effect";
import { Database } from "#lib/app/database.ts";
import { DraftError, DraftRecord, type Draft } from "./draft-record";

const draftKey = "current";
const decode = Schema.decodeUnknownEffect(DraftRecord);
const loadError = (cause: unknown) => new DraftError({ message: "Could not open the saved card draft.", cause });
const saveError = (cause: unknown) =>
  cause instanceof DraftError ? cause : new DraftError({ message: "Could not save the card draft.", cause });

function compareStoredDrafts(saved: unknown, current: unknown) {
  // Compare the raw record because a rejected draft might have no revision.
  const images: Array<[Blob, Blob]> = [];
  const savedObjects = new WeakMap<object, object>();
  const currentObjects = new WeakSet<object>();

  function matches(left: unknown, right: unknown): boolean {
    if (Object.is(left, right)) return true;
    if (typeof left !== "object" || left === null || typeof right !== "object" || right === null) return false;

    const matched = savedObjects.get(left);
    if (matched) return matched === right;
    if (currentObjects.has(right)) return false;
    savedObjects.set(left, right);
    currentObjects.add(right);

    if (left instanceof Blob && right instanceof Blob) {
      if (left.type !== right.type || left.size !== right.size) return false;
      if (left instanceof File || right instanceof File) {
        if (!(left instanceof File) || !(right instanceof File) || left.name !== right.name || left.lastModified !== right.lastModified) {
          return false;
        }
      }
      images.push([left, right]);
      return true;
    }

    if (Array.isArray(left) && Array.isArray(right)) {
      if (left.length !== right.length) return false;
    } else if (Object.getPrototypeOf(left) !== Object.prototype || Object.getPrototypeOf(right) !== Object.prototype) {
      return false;
    }

    const keys = Object.keys(left);
    return (
      keys.length === Object.keys(right).length &&
      keys.every((key) => Object.hasOwn(right, key) && matches(Reflect.get(left, key), Reflect.get(right, key)))
    );
  }

  return matches(saved, current) ? images : undefined;
}

export function createDraftStore(name?: string) {
  const db = new Database(name);
  let unreadableDraft: unknown;

  function write(draft: Draft, expected?: { revision: string | undefined }) {
    return db.transaction("rw", db.referenceCardDrafts, async () => {
      if (expected) {
        const current = await db.referenceCardDrafts.get(draftKey);
        const matches =
          current === undefined
            ? expected.revision === undefined
            : typeof current === "object" && current !== null && "revision" in current && current.revision === expected.revision;
        if (!matches) {
          throw new DraftError({
            message: "Another tab saved a newer draft. Export your edits from the menu before reloading.",
            conflict: true,
          });
        }
      }
      const revision = crypto.randomUUID();
      await db.referenceCardDrafts.put({ version: 1, revision, draft }, draftKey);
      return revision;
    });
  }

  return {
    load: Effect.fn("ReferenceCards.loadDraft")(function* () {
      unreadableDraft = undefined;
      const saved = yield* Effect.tryPromise({
        try: async () => {
          await db.open();
          return db.referenceCardDrafts.get(draftKey);
        },
        catch: loadError,
      });
      if (saved === undefined) return;
      return yield* decode(saved).pipe(
        Effect.mapError((cause) => {
          unreadableDraft = saved;
          return new DraftError({ message: "Unreadable saved draft.", cause, unreadable: true });
        }),
      );
    }),
    resetUnreadable: Effect.fn("ReferenceCards.resetUnreadableDraft")(() =>
      Effect.tryPromise({
        try: async () => {
          const rejected = unreadableDraft;
          if (rejected === undefined) throw new DraftError({ message: "There is no unreadable card draft to discard." });

          await db.transaction("rw", db.referenceCardDrafts, async () => {
            const current = await db.referenceCardDrafts.get(draftKey);
            const images = compareStoredDrafts(rejected, current);
            const imagesChanged =
              images?.length &&
              (
                await Dexie.waitFor(
                  Promise.all(images.map(async ([left, right]) => Equal.equals(await left.arrayBuffer(), await right.arrayBuffer()))),
                )
              ).includes(false);
            if (!images || imagesChanged) {
              throw new DraftError({
                message: "The saved draft changed or could not be verified.",
                conflict: true,
              });
            }
            await db.referenceCardDrafts.delete(draftKey);
          });
          if (unreadableDraft === rejected) unreadableDraft = undefined;
        },
        catch: (cause) =>
          cause instanceof DraftError ? cause : new DraftError({ message: "Could not discard the unreadable card draft.", cause }),
      }),
    ),
    save: Effect.fn("ReferenceCards.saveDraft")((draft: Draft, expectedRevision: string | undefined) =>
      Effect.tryPromise({
        try: () => write(draft, { revision: expectedRevision }),
        catch: saveError,
      }),
    ),
    replace: Effect.fn("ReferenceCards.replaceDraft")((draft: Draft) =>
      Effect.tryPromise({
        try: async () => {
          await db.open();
          return write(draft);
        },
        catch: saveError,
      }),
    ),
    close: () => db.close(),
  };
}
