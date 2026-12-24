import { Context, Effect, Exit, Fiber, Layer, Scope } from "effect";
import { DatabaseInvalidated } from "./errors.ts";
import type { Database } from "./schema.ts";

type Disconnected = { status: "disconnected"; version: number; identity: string };

type Connection =
  | { status: "idle" | "invalidated" | "closed" }
  | { status: "opening"; promise: Promise<Database> }
  | { status: "ready"; db: Database }
  | Disconnected;

// Reserved app-wide key. Collection metadata is scoped to individual owners.
const identityKey = "guidepost:database-id";

async function databaseIdentity(db: Database, previous?: Disconnected) {
  if (previous) {
    if (db.backendDB().version !== previous.version || (await db.preferences.get(identityKey)) !== previous.identity) {
      throw new DatabaseInvalidated();
    }
    return previous.identity;
  }

  // Serialize first use across tabs, including existing version 1 installations.
  return db.transaction("rw", db.preferences, async () => {
    const saved = await db.preferences.get(identityKey);
    if (saved === undefined) {
      const identity = crypto.randomUUID();
      await db.preferences.add(identity, identityKey);
      return identity;
    }
    if (typeof saved !== "string" || !saved) throw new Error("Invalid database identity");
    return saved;
  });
}

/** One browser app owns the connection. Adapters borrow it and own their transactions. */
export class DatabaseSession {
  private connection: Connection = { status: "idle" };
  private readonly pending = new Set<Promise<unknown>>();
  private readonly writers = Scope.makeUnsafe();
  private writes = 0;
  private closing = false;

  get invalidated() {
    return this.connection.status === "invalidated";
  }

  get hasPendingWrites() {
    return this.writes > 0;
  }

  constructor(private readonly name?: string) {}

  private getConnection(): Promise<Database> {
    const current = this.connection;
    switch (current.status) {
      case "closed":
        throw new Error("Database session has ended");
      case "invalidated":
        throw new DatabaseInvalidated();
      case "opening":
        return current.promise;
      case "ready":
        return Promise.resolve(current.db);
    }
    const promise = this.connect(current.status === "disconnected" ? current : undefined).catch((cause) => {
      if (this.invalidated) throw new DatabaseInvalidated();
      this.connection = cause instanceof DatabaseInvalidated ? { status: "invalidated" } : current;
      throw cause;
    });
    this.connection = { status: "opening", promise };
    return promise;
  }

  /** Long-lived observers own their subscription in a separate Effect scope. */
  readonly open = Effect.tryPromise({
    try: () => {
      if (this.closing) throw new Error("Database session has ended");
      return this.track(this.getConnection(), false);
    },
    catch: (cause) => cause,
  });

  private async connect(previous?: Disconnected) {
    const { Database } = await import("./schema.ts");
    const db = new Database(this.name);
    try {
      if (!previous) {
        const { clearIncompatibleTestData } = await import("./recovery.ts");
        await clearIncompatibleTestData(db);
      } else {
        // A retry must never run development cleanup or recreate deleted data.
        if (!indexedDB.databases) throw new DatabaseInvalidated();
        const existing = await indexedDB.databases();
        if (!existing.some((entry) => entry.name === db.name && entry.version === previous.version)) throw new DatabaseInvalidated();
        db.on("populate", () => {
          throw new DatabaseInvalidated();
        });
      }
      await db.open();
      db.on("versionchange", () => {
        this.connection = { status: "invalidated" };
        db.close();
        return false;
      });
      const identity = await databaseIdentity(db, previous);
      if (!db.isOpen()) throw new Error("Database closed during startup");
      const version = db.backendDB().version;
      db.on("close", () => {
        if (this.connection.status === "ready" && this.connection.db === db) {
          this.connection = { status: "disconnected", version, identity };
        }
      });
      this.connection = { status: "ready", db };
      return db;
    } catch (cause) {
      db.close();
      throw cause;
    }
  }

  /** Cancellation can skip a queued operation. Once started, IndexedDB work must drain. */
  run<T, E>(operation: (db: Database) => Promise<T>, onError: (cause: unknown) => E, { readOnly = false } = {}) {
    return Effect.tryPromise({
      try: (signal) =>
        this.track(
          this.getConnection().then((db) => {
            signal.throwIfAborted();
            return operation(db);
          }),
          !readOnly,
        ),
      catch: (cause) => onError(this.invalidated ? new DatabaseInvalidated() : cause),
    });
  }

  /** Dispose once, on route exit or app shutdown, whichever comes first. */
  registerWriter(dispose: () => void) {
    const writer = Scope.forkUnsafe(this.writers);
    Effect.runSync(Scope.addFinalizer(writer, Effect.sync(dispose)));
    return () => Effect.runSync(Scope.close(writer, Exit.void));
  }

  /** Include debounce and lazy adapter loading before a writer starts its first transaction. */
  waitFor(writer: Fiber.Fiber<unknown, unknown>) {
    void this.track(Effect.runPromise(Fiber.await(writer)), true);
  }

  private async track<T>(work: Promise<T>, write: boolean) {
    if (write) this.writes++;
    this.pending.add(work);
    try {
      return await work;
    } finally {
      this.pending.delete(work);
      if (write) this.writes--;
    }
  }

  private readonly drain = Effect.promise(async () => {
    // Stop new observers. Flushes can still submit transactions while their writers drain.
    this.closing = true;
    while (this.pending.size) await Promise.allSettled(this.pending);
    const current = this.connection;
    this.connection = { status: "closed" };
    if (current.status === "ready") current.db.close();
  });

  private readonly shutdown = Scope.close(this.writers, Exit.void).pipe(Effect.ensuring(this.drain));

  /** Concurrent reset and unmount must both wait for the same drain to finish. */
  readonly finalize = Effect.uninterruptible(Effect.runSync(Effect.cached(this.shutdown)));
}

/** Provide once around the app's storage workers, never around individual actions. */
export class DatabaseService extends Context.Service<DatabaseService, DatabaseSession>()("guidepost/Database") {
  static layer(session: DatabaseSession) {
    return Layer.effect(
      DatabaseService,
      Effect.acquireRelease(Effect.succeed(session), (db) => db.finalize),
    );
  }
}
