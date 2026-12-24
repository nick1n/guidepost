import { liveQuery } from "dexie";
import { Cause, Effect, Queue, Result, Schedule, Schema, Stream } from "effect";
import { DatabaseInvalidated } from "#lib/app/database/errors.ts";
import type { DatabaseSession } from "#lib/app/database/session.ts";
import { type Database, EntryRow, Metadata } from "#lib/app/database/schema.ts";
import { assertRevision } from "#lib/app/database/revision.ts";
import {
  CollectionEntryStatesSchema,
  collectionKey,
  entryId,
  EntryStateSchema,
  parseCollectionKey,
  type CollectionSnapshot,
  type EntryState,
} from "#lib/types/index.ts";
import { acquisitionKey } from "./collection-identity.ts";
import { StoreError, type CollectionStore } from "./collection-store";

const sameEntryState = Schema.toEquivalence(EntryStateSchema);
const decodeEntryRows = Schema.decodeUnknownResult(Schema.Array(EntryRow));
const decodeMetadata = Schema.decodeUnknownResult(Metadata);
const decodeEntryStates = Schema.decodeUnknownEffect(CollectionEntryStatesSchema);

class MonitorDisconnected extends Schema.TaggedError<MonitorDisconnected>()("MonitorDisconnected", {
  cause: Schema.Defect(),
}) {}

const reconnect = Schedule.exponential("50 millis").pipe(
  Schedule.upTo({ times: 3 }),
  Schedule.while(({ input }) => input instanceof MonitorDisconnected),
);

const storeError =
  (operation: StoreError["operation"], reason: StoreError["reason"] = "unavailable") =>
  (cause: unknown) =>
    cause instanceof StoreError
      ? cause
      : new StoreError({ operation, reason: cause instanceof DatabaseInvalidated ? "reload-required" : reason, cause });

const loadError = storeError("load");

/** Local collection snapshots with transactional revision checks against competing tabs. */
export class DexieStore implements CollectionStore {
  private revision: string | undefined;
  private pendingRevision: string | undefined;

  constructor(
    private readonly session: DatabaseSession,
    private readonly ownerId = "guest",
  ) {}

  private readonly openObservation = Effect.gen({ self: this }, function* () {
    const retry = yield* Schedule.CurrentMetadata;
    return yield* this.session.open.pipe(
      Effect.mapError((cause) => {
        // A failed reopen can use the remaining attempts from the same disconnect.
        if (retry.input instanceof MonitorDisconnected && !(cause instanceof DatabaseInvalidated)) {
          return new MonitorDisconnected({ cause });
        }
        return loadError(cause);
      }),
    );
  });

  readonly changes = Stream.unwrap(
    this.openObservation.pipe(
      Effect.map((db) =>
        Stream.callback<boolean, StoreError | MonitorDisconnected>((queue) =>
          Effect.acquireRelease(
            Effect.sync(() => {
              const fail = (cause: StoreError | MonitorDisconnected) => Queue.failCauseUnsafe(queue, Cause.fail(cause));
              const closed = () =>
                fail(
                  this.session.invalidated
                    ? loadError(new DatabaseInvalidated())
                    : new MonitorDisconnected({ cause: new Error("Database connection closed") }),
                );
              db.on("close", closed);
              if (!db.isOpen()) {
                closed();
                return () => db.on("close").unsubscribe(closed);
              }
              // Each subscription reads the current revision, including changes made during a disconnect.
              const subscription = liveQuery(() => db.metadata.get(this.ownerId)).subscribe({
                next: (metadata) => {
                  if (!metadata) {
                    Queue.offerUnsafe(queue, this.revision !== undefined);
                    return;
                  }
                  const decoded = decodeMetadata(metadata);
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
                error: (cause) => fail(loadError(cause)),
              });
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
  ).pipe(
    Stream.retry(reconnect),
    Stream.mapError((error) => (error instanceof MonitorDisconnected ? loadError(error.cause) : error)),
  );

  load = Effect.fn("DexieStore.load")(
    { self: this },
    function* () {
      let snapshot = yield* this.session
        .run(
          (db) =>
            db.transaction("r", db.entries, db.metadata, async () => {
              const metadata = await db.metadata.get(this.ownerId);
              if (metadata === undefined) return;
              return { metadata, rows: await this.ownerEntries(db) };
            }),
          loadError,
          { readOnly: true },
        )
        .pipe(Effect.uninterruptible);
      if (snapshot === undefined) {
        snapshot = yield* this.session
          .run(
            (db) =>
              db.transaction("rw", db.entries, db.metadata, async () => {
                let metadata = await db.metadata.get(this.ownerId);
                if (metadata === undefined) {
                  metadata = { ownerId: this.ownerId, schemaVersion: 1, revision: crypto.randomUUID() };
                  await db.metadata.add(metadata);
                }
                return { metadata, rows: await this.ownerEntries(db) };
              }),
            loadError,
          )
          .pipe(Effect.uninterruptible);
      }
      const metadata = yield* Schema.decodeUnknownEffect(Metadata)(snapshot.metadata).pipe(
        Effect.mapError(storeError("load", "invalid-data")),
      );
      const rows = yield* Effect.try({ try: () => this.decodeRows(snapshot.rows, "load"), catch: storeError("load", "invalid-data") });
      if (metadata.ownerId !== this.ownerId) {
        return yield* new StoreError({ operation: "load", reason: "invalid-data", cause: "Collection owner is inconsistent" });
      }
      const state: Record<string, EntryState> = {};
      for (const row of rows) {
        const key = collectionKey(row.contentId, row.editionId);
        state[key] = row.state;
      }
      this.revision = metadata.revision;
      return state;
    },
    Effect.tapError(() =>
      Effect.sync(() => {
        this.revision = undefined;
      }),
    ),
  );

  private ownerEntries(db: Database) {
    return db.entries.where("ownerId").equals(this.ownerId).toArray();
  }

  private decodeRows(rows: readonly EntryRow[], operation: StoreError["operation"]) {
    const decoded = decodeEntryRows(rows);
    if (Result.isFailure(decoded)) throw new StoreError({ operation, reason: "invalid-data", cause: decoded.failure });
    for (const row of decoded.success) {
      const key = collectionKey(row.contentId, row.editionId);
      if (key !== acquisitionKey(key) || row.ownerId !== this.ownerId || row.id !== entryId(this.ownerId, row.contentId, row.editionId)) {
        throw new StoreError({ operation, reason: "invalid-data", cause: "Collection row identity is inconsistent" });
      }
    }
    return decoded.success;
  }

  private write = Effect.fn("DexieStore.write")({ self: this }, function* (state: CollectionSnapshot, operation: "save" | "clear") {
    const invalidData = storeError(operation, "invalid-data");
    const entries = yield* decodeEntryStates(state).pipe(Effect.mapError(invalidData));
    const rows: EntryRow[] = [];
    for (const [key, selection] of Object.entries(entries)) {
      const decoded = parseCollectionKey(key);
      if (Result.isFailure(decoded)) return yield* invalidData(decoded.failure);
      if (acquisitionKey(key) !== key) return yield* invalidData("Saved entries must use acquisition keys.");
      const [contentId, editionId] = decoded.success;
      rows.push({ id: entryId(this.ownerId, contentId, editionId), ownerId: this.ownerId, contentId, editionId, state: selection });
    }
    const expectedRevision = this.revision;
    if (expectedRevision === undefined) {
      return yield* new StoreError({ operation, reason: "stale", cause: "Load the collection before writing" });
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
          const decoded = decodeMetadata(metadata);
          if (Result.isFailure(decoded)) {
            throw new StoreError({ operation, reason: "invalid-data", cause: decoded.failure });
          }
          const remaining = new Map<string, EntryState>();
          for (const row of this.decodeRows(await this.ownerEntries(db), operation)) remaining.set(row.id, row.state);
          const changed: EntryRow[] = [];
          for (const row of rows) {
            const previous = remaining.get(row.id);
            remaining.delete(row.id);
            if (previous === undefined || !sameEntryState(previous, row.state)) changed.push(row);
          }
          if (remaining.size) await db.entries.bulkDelete([...remaining.keys()]);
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
