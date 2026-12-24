import { liveQuery } from "dexie";
import { Cause, Effect, Queue, Result, Schema, Stream } from "effect";
import { DatabaseInvalidated, type DatabaseSession } from "#lib/app/database/session.ts";
import { type Database, EntryRow, Metadata } from "#lib/app/database/schema.ts";
import { assertRevision } from "#lib/app/database/revision.ts";
import {
  collectionKey,
  entryId,
  EntryStateSchema,
  parseCollectionKey,
  type CollectionSnapshot,
  type EntryState,
} from "#lib/types/index.ts";
import { acquisitionKey, SavedCollectionSchema } from "./collection-identity.ts";
import { StoreError, type CollectionStore } from "./collection-store";

const sameEntryState = Schema.toEquivalence(EntryStateSchema);

const storeError =
  (operation: StoreError["operation"], reason: StoreError["reason"] = "unavailable") =>
  (cause: unknown) =>
    cause instanceof StoreError
      ? cause
      : new StoreError({ operation, reason: cause instanceof DatabaseInvalidated ? "reload-required" : reason, cause });

/** Local collection snapshots with transactional revision checks against competing tabs. */
export class DexieStore implements CollectionStore {
  private revision: string | undefined;
  private pendingRevision: string | undefined;

  constructor(
    private readonly session: DatabaseSession,
    private readonly ownerId = "guest",
  ) {}

  readonly changes = Stream.unwrap(
    Effect.suspend(() => this.session.open).pipe(
      Effect.mapError(storeError("load")),
      Effect.map((db) =>
        Stream.callback<boolean, StoreError>((queue) =>
          Effect.acquireRelease(
            Effect.sync(() => {
              const fail = (cause: unknown) => Queue.failCauseUnsafe(queue, Cause.fail(storeError("load")(cause)));
              const subscription = liveQuery(() => db.metadata.get(this.ownerId)).subscribe({
                next: (metadata) => {
                  if (!metadata) {
                    Queue.offerUnsafe(queue, this.revision !== undefined);
                    return;
                  }
                  const decoded = Schema.decodeUnknownResult(Metadata)(metadata);
                  if (Result.isFailure(decoded) || decoded.success.ownerId !== this.ownerId) {
                    fail(new StoreError({ operation: "load", reason: "invalid-data", cause: metadata }));
                    return;
                  }
                  // A commit can notify observers before the writing Effect publishes its revision.
                  Queue.offerUnsafe(
                    queue,
                    this.revision !== undefined && metadata.revision !== this.revision && metadata.revision !== this.pendingRevision,
                  );
                },
                error: fail,
              });
              const closed = () => fail(this.session.invalidated ? new DatabaseInvalidated() : new Error("Database connection closed"));
              db.on("close", closed);
              return () => {
                db.on("close").unsubscribe(closed);
                subscription.unsubscribe();
              };
            }),
            (unsubscribe) => Effect.sync(unsubscribe),
          ),
        ),
      ),
    ),
  );

  load = Effect.fn("DexieStore.load")(
    { self: this },
    function* () {
      const snapshot = yield* this.session
        .run(async (db) => {
          const snapshot = await db.transaction("r", db.entries, db.metadata, async () => {
            const metadata = await db.metadata.get(this.ownerId);
            if (metadata === undefined) return;
            return { metadata, rows: await this.ownerEntries(db) };
          });
          if (snapshot !== undefined) return snapshot;
          return db.transaction("rw", db.entries, db.metadata, async () => {
            let metadata = await db.metadata.get(this.ownerId);
            if (!metadata) {
              metadata = { ownerId: this.ownerId, schemaVersion: 1, revision: crypto.randomUUID() };
              await db.metadata.add(metadata);
            }
            return { metadata, rows: await this.ownerEntries(db) };
          });
        }, storeError("load"))
        .pipe(Effect.uninterruptible);
      const metadata = yield* Schema.decodeUnknownEffect(Metadata)(snapshot.metadata).pipe(
        Effect.mapError(storeError("load", "invalid-data")),
      );
      const rows = yield* Effect.try({ try: () => this.decodeRows(snapshot.rows, "load"), catch: storeError("load", "invalid-data") });
      if (metadata.ownerId !== this.ownerId) {
        return yield* Effect.fail(new StoreError({ operation: "load", reason: "invalid-data", cause: "Collection owner is inconsistent" }));
      }
      const state: Record<string, EntryState> = {};
      for (const row of rows) {
        const key = collectionKey(row.contentId, row.editionId);
        state[key] = row.state;
      }
      this.revision = metadata.revision;
      return state;
    },
    (effect) =>
      effect.pipe(
        Effect.tapError(() =>
          Effect.sync(() => {
            this.revision = undefined;
          }),
        ),
      ),
  );

  private ownerEntries(db: Database) {
    return db.entries.where("ownerId").equals(this.ownerId).toArray();
  }

  private decodeRows(rows: unknown, operation: StoreError["operation"]) {
    const decoded = Schema.decodeUnknownResult(Schema.Array(EntryRow))(rows);
    if (Result.isFailure(decoded)) throw new StoreError({ operation, reason: "invalid-data", cause: decoded.failure });
    for (const row of decoded.success) {
      const key = collectionKey(row.contentId, row.editionId);
      if (key !== acquisitionKey(key) || row.ownerId !== this.ownerId || row.id !== entryId(this.ownerId, row.contentId, row.editionId)) {
        throw new StoreError({ operation, reason: "invalid-data", cause: "Collection row identity is inconsistent" });
      }
    }
    return decoded.success;
  }

  private rows(state: CollectionSnapshot): EntryRow[] {
    return Object.entries(state).map(([key, selection]) => {
      const decoded = parseCollectionKey(key);
      if (Result.isFailure(decoded)) throw new StoreError({ operation: "save", reason: "invalid-data", cause: decoded.failure });
      const [contentId, editionId] = decoded.success;
      return { id: entryId(this.ownerId, contentId, editionId), ownerId: this.ownerId, contentId, editionId, state: selection };
    });
  }

  private write = Effect.fn("DexieStore.write")({ self: this }, function* (state: CollectionSnapshot, operation: "save" | "clear") {
    const validated = yield* Schema.decodeUnknownEffect(SavedCollectionSchema)(state).pipe(
      Effect.mapError(storeError(operation, "invalid-data")),
    );
    const rows = yield* Effect.try({ try: () => this.rows(validated), catch: storeError(operation, "invalid-data") });
    const expectedRevision = this.revision;
    if (expectedRevision === undefined) {
      return yield* Effect.fail(new StoreError({ operation, reason: "stale", cause: "Load the collection before writing" }));
    }
    const nextRevision = crypto.randomUUID();
    // Settle the transaction before releasing the optimistic queue on cancellation.
    yield* this.session
      .run((db) => {
        this.pendingRevision = nextRevision;
        return db.transaction("rw", db.entries, db.metadata, async () => {
          const metadata = await db.metadata.get(this.ownerId);
          assertRevision(
            metadata,
            { expected: expectedRevision },
            () => new StoreError({ operation, reason: "stale", cause: "Another connection changed the collection" }),
          );
          const decoded = Schema.decodeUnknownResult(Metadata)(metadata);
          if (Result.isFailure(decoded)) {
            throw new StoreError({ operation, reason: "invalid-data", cause: decoded.failure });
          }
          const existing = this.decodeRows(await this.ownerEntries(db), operation);
          const byId = new Map(existing.map((row) => [row.id, row]));
          const nextIds = new Set(rows.map((row) => row.id));
          const removed = existing.filter((row) => !nextIds.has(row.id)).map((row) => row.id);
          const changed = rows.filter((row) => {
            const previous = byId.get(row.id)?.state;
            return previous === undefined || !sameEntryState(previous, row.state);
          });
          if (removed.length) await db.entries.bulkDelete(removed);
          if (changed.length) await db.entries.bulkPut(changed);
          await db.metadata.put({ ...decoded.success, revision: nextRevision });
        });
      }, storeError(operation))
      .pipe(
        Effect.tap(() =>
          Effect.sync(() => {
            this.revision = nextRevision;
          }),
        ),
        Effect.ensuring(
          Effect.sync(() => {
            this.pendingRevision = undefined;
          }),
        ),
        Effect.uninterruptible,
      );
  });

  save = Effect.fn("DexieStore.save")({ self: this }, function (state: CollectionSnapshot) {
    return this.write(state, "save");
  });

  clear = Effect.fn("DexieStore.clear")({ self: this }, function () {
    return this.write({}, "clear");
  });
}
