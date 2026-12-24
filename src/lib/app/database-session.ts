import { Effect, Fiber } from "effect";
import { createContext } from "svelte";
import type { Database } from "./database.ts";

/** One browser app owns the connection. Adapters borrow it and own their transactions. */
export class DatabaseSession {
  private connection?: Promise<Database>;
  private closed = false;
  private readonly pending = new Set<Promise<unknown>>();
  private stops: Set<() => void> | undefined = new Set();

  constructor(private readonly name?: string) {}

  /** Share the in-flight open even when a caller is interrupted. Only cache successful opens. */
  private getConnection() {
    if (this.closed) throw new Error("Database session has ended");
    return (this.connection ??= this.connect().catch((cause) => {
      this.connection = undefined;
      throw cause;
    }));
  }

  /** Long-lived observers own their subscription in a separate Effect scope. */
  readonly open = Effect.tryPromise({ try: () => this.getConnection(), catch: (cause) => cause });

  private async connect() {
    const { Database, clearIncompatibleTestData } = await import("./database.ts");
    const db = new Database(this.name);
    try {
      await clearIncompatibleTestData(db);
      await db.open();
      return db;
    } catch (cause) {
      db.close();
      throw cause;
    }
  }

  /** Cancellation can skip a queued operation. Once started, IndexedDB work must drain. */
  run<T, E>(operation: (db: Database) => Promise<T>, onError: (cause: unknown) => E) {
    return Effect.tryPromise({
      try: (signal) =>
        this.track(
          this.getConnection().then((db) => {
            signal.throwIfAborted();
            return operation(db);
          }),
        ),
      catch: onError,
    });
  }

  /** Dispose once, on route exit or app shutdown, whichever comes first. */
  registerWriter(dispose: () => void) {
    const stops = this.stops;
    const stop = () => {
      if (stops?.delete(stop)) dispose();
    };
    if (stops) stops.add(stop);
    else dispose();
    return stop;
  }

  /** Include debounce and lazy adapter loading before a writer starts its first transaction. */
  waitFor(writer: Fiber.Fiber<unknown, unknown>) {
    void this.track(Effect.runPromise(Fiber.await(writer)));
  }

  private async track<T>(work: Promise<T>) {
    this.pending.add(work);
    try {
      return await work;
    } finally {
      this.pending.delete(work);
    }
  }

  private readonly drain = Effect.promise(async () => {
    while (this.pending.size) await Promise.allSettled(this.pending);
    this.closed = true;
    const db = await this.connection?.catch(() => undefined);
    db?.close();
  });

  /** Reset and unmount share one uninterruptible finalizer, including any last queued save. */
  readonly finalize = Effect.gen({ self: this }, function* () {
    const stops = this.stops;
    this.stops = undefined;
    if (stops) yield* Effect.forEach(stops, (stop) => Effect.sync(stop), { discard: true });
  }).pipe(Effect.ensuring(this.drain), Effect.cached, Effect.runSync, Effect.uninterruptible);
}

export const [getDatabaseSession, setDatabaseSession] = createContext<DatabaseSession>();
