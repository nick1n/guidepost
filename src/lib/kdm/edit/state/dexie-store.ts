import Dexie from "dexie";
import { Effect, Equal, Schema } from "effect";
import { DatabaseInvalidated } from "#lib/app/database/errors.ts";
import type { DatabaseSession } from "#lib/app/database/session.ts";
import type { Database } from "#lib/app/database/schema.ts";
import { assertRevision } from "#lib/app/database/revision.ts";
import { DraftError, DraftRecord, type Draft } from "./draft-record";

const draftKey = "current";
const decode = Schema.decodeUnknownEffect(DraftRecord);
const saveError = draftError("Could not save the card draft.");
const revisionConflict = () =>
  new DraftError({ message: "Another tab saved a newer draft. Export your edits from the menu before reloading.", conflict: true });
const createRecord = (draft: Draft): typeof DraftRecord.Type => ({ version: 1, revision: crypto.randomUUID(), draft });

function draftError(message: string) {
  return (cause: unknown) =>
    cause instanceof DatabaseInvalidated || cause instanceof DraftError ? cause : new DraftError({ message, cause });
}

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

export function createDraftStore(session: DatabaseSession) {
  let unreadableDraft: unknown;

  async function saveDraft(db: Database, draft: Draft, expectedRevision: string | undefined) {
    const record = createRecord(draft);
    const table = db.referenceCardDrafts;
    if (expectedRevision === undefined) {
      await table.add(record, draftKey).catch(Dexie.errnames.Constraint, () => {
        throw revisionConflict();
      });
    } else {
      await db.transaction("rw", table, async () => {
        const current = await table.get(draftKey);
        assertRevision(current, { expected: expectedRevision }, revisionConflict);
        await table.put(record, draftKey);
      });
    }
    return record.revision;
  }

  async function discardUnreadable(db: Database, rejected: unknown) {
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
  }

  return {
    load: Effect.fn("ReferenceCards.loadDraft")(function* () {
      unreadableDraft = undefined;
      const saved = yield* session.run((db) => db.referenceCardDrafts.get(draftKey), draftError("Could not open the saved card draft."), {
        readOnly: true,
      });
      if (saved === undefined) return;
      return yield* decode(saved).pipe(
        Effect.mapError((cause) => {
          unreadableDraft = saved;
          return new DraftError({ message: "Unreadable saved draft.", cause, unreadable: true });
        }),
      );
    }),
    resetUnreadable: Effect.fn("ReferenceCards.resetUnreadableDraft")(function* () {
      const rejected = unreadableDraft;
      if (rejected === undefined) return yield* new DraftError({ message: "There is no unreadable card draft to discard." });

      yield* session.run((db) => discardUnreadable(db, rejected), draftError("Could not discard the unreadable card draft."));
    }),
    save: Effect.fn("ReferenceCards.saveDraft")((draft: Draft, expectedRevision: string | undefined) =>
      session.run((db) => saveDraft(db, draft, expectedRevision), saveError),
    ),
    replace: Effect.fn("ReferenceCards.replaceDraft")((draft: Draft) =>
      session.run(async (db) => {
        const record = createRecord(draft);
        await db.referenceCardDrafts.put(record, draftKey);
        return record.revision;
      }, saveError),
    ),
  };
}
