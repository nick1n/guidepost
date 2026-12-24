import { Cause, Clock, Effect, Queue, Result } from "effect";
import { SvelteSet } from "svelte/reactivity";
import type { Notice } from "#lib/app/notifications/notifications.ts";
import type { DatabaseSession } from "../database/session.ts";
import { fieldsWithNullValues, type PreferenceRecord, type PreferenceStore } from "./record.ts";

type StorageError = { readonly message: string };
type Update<T> = { patch: Partial<T>; onlyIfNull?: true };
const openStore = Effect.fn("Preferences.openStore")(function* <T extends object, E>(
  definition: PreferenceRecord<T, E>,
  database?: DatabaseSession,
) {
  if (!database) return yield* Effect.fail(definition.error("load", "No database session was supplied"));
  const { DexiePreferenceStore } = yield* Effect.tryPromise({
    try: () => import("./dexie-store.ts"),
    catch: (cause) => definition.error("load", cause),
  });
  return new DexiePreferenceStore(definition, database);
});

/** Device settings stay usable after failures and serialize writes. */
export abstract class PreferenceSession<T extends object, E extends StorageError> {
  #values: T;
  #ready = $state(false);
  #waiting = $state(0);
  #loadError = $state<string>();
  #saveError = $state<string>();
  #failedFields = new SvelteSet<string>();
  #pending: Update<T>[] = [];
  #updates?: Queue.Queue<Update<T>>;
  #started = false;
  #closed = false;

  protected constructor(
    private readonly definition: PreferenceRecord<T, E>,
    private readonly record: (notice: Notice) => void,
    private readonly open?: Effect.Effect<PreferenceStore<T, E>, E>,
  ) {
    this.#values = $state.raw({ ...definition.defaults });
  }

  protected get values(): Readonly<T> {
    return this.#values;
  }

  get ready() {
    return this.#ready;
  }

  get hasPendingChanges() {
    return this.#waiting > 0;
  }

  get loadError() {
    return this.#loadError;
  }

  get saveError() {
    return this.#saveError;
  }

  /** One owner starts this session and interrupts it on unmount. */
  run = Effect.fn("PreferenceSession.run")({ self: this }, function* (database?: DatabaseSession) {
    if (this.#started) return yield* Effect.die(new Error("Preference session has already started"));
    this.#started = true;
    yield* Effect.scoped(
      Effect.gen({ self: this }, function* () {
        const opened = yield* this.attempt(this.open ?? openStore(this.definition, database), "load");
        if (!opened.success) {
          this.#ready = true;
          return;
        }
        const store = opened.value;
        const updates = yield* Queue.make<Update<T>>();
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            this.#updates = undefined;
            Queue.shutdownUnsafe(updates);
          }),
        );
        const saved = yield* this.attempt(
          Effect.suspend(() => store.load()),
          "load",
        );
        // Merge manual startup edits before the worker evaluates automatic ones.
        this.#values = saved.success ? saved.value : this.#values;
        for (const update of this.#pending) {
          if (!update.onlyIfNull) this.#values = { ...this.#values, ...update.patch };
          Queue.offerUnsafe(updates, update);
        }
        this.#pending = [];
        this.#updates = updates;
        this.#ready = true;
        while (true) {
          const update = yield* Queue.take(updates);
          const patch = update.onlyIfNull ? fieldsWithNullValues(this.#values, update.patch) : update.patch;
          if (Object.keys(patch).length === 0) {
            this.#waiting -= 1;
            continue;
          }
          const saved = yield* this.attempt(
            Effect.suspend(() => {
              if (!update.onlyIfNull) return store.save(patch);
              return store.saveIfNull?.(patch) ?? Effect.die(new Error("Preference store does not support conditional saves"));
            }),
            "save",
          );
          if (saved.success && saved.value) {
            // A manual edit may have arrived while the automatic write was in flight.
            this.#values = { ...this.#values, ...fieldsWithNullValues(this.#values, saved.value) };
          }
          for (const field of Object.keys(patch)) {
            if (saved.success) this.#failedFields.delete(field);
            else this.#failedFields.add(field);
          }
          if (this.#failedFields.size === 0) this.#saveError = undefined;
          this.#waiting -= 1;
        }
      }),
    ).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          this.#closed = true;
          this.#pending = [];
          this.#waiting = 0;
        }),
      ),
    );
  });

  protected save(values: Partial<T>) {
    this.enqueue({ patch: { ...values } });
  }

  protected saveIfNull(values: Partial<T>) {
    this.enqueue({ patch: { ...values }, onlyIfNull: true });
  }

  private enqueue(update: Update<T>) {
    // Queue a snapshot so later caller mutations cannot alter an accepted edit.
    const patch = update.onlyIfNull && this.#ready ? fieldsWithNullValues(this.#values, update.patch) : update.patch;
    if (Object.keys(patch).length === 0) return;
    if (!update.onlyIfNull) this.#values = { ...this.#values, ...patch };
    if (this.#closed) {
      Effect.runFork(this.attempt(Effect.fail(this.definition.error("save", "Storage session is closed")), "save"));
      return;
    }
    this.#waiting += 1;
    if (this.#updates) Queue.offerUnsafe(this.#updates, update);
    else this.#pending.push(update);
  }

  private attempt<A, R>(action: Effect.Effect<A, E, R>, operation: "load" | "save") {
    return action.pipe(
      Effect.map((value) => ({ success: true as const, value })),
      Effect.catchCause((cause) => {
        if (Cause.hasInterrupts(cause)) return Effect.failCause(cause);
        const error = Cause.findError(cause);
        return Effect.gen({ self: this }, function* () {
          const expected = Result.isSuccess(error) && !Cause.hasDies(cause);
          const message = expected
            ? error.success.message
            : `Something unexpected prevented ${operation === "load" ? "loading" : "saving"} ${this.definition.name}. Please try again.`;
          if (operation === "load") this.#loadError = message;
          else this.#saveError = message;
          this.record({ kind: "error", message, timestamp: yield* Clock.currentTimeMillis });
          yield* Effect.logError(`${this.definition.name} storage failed`, cause);
          return { success: false as const };
        });
      }),
    );
  }
}
