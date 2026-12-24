import { Effect, Result, Struct } from "effect";
import type { DatabaseSession } from "../database/session.ts";
import { fieldsWithNullValues, type PreferenceRecord, type PreferenceStore } from "./record.ts";

/** Named preference records with transactional field patches and feature-owned errors. */
export class DexiePreferenceStore<T extends object, E> implements PreferenceStore<T, E> {
  constructor(
    private readonly options: PreferenceRecord<T, E>,
    private readonly session: DatabaseSession,
  ) {}

  load = Effect.fn("Preferences.load")({ self: this }, function* () {
    const saved = yield* this.session.run(
      (db) => db.preferences.get(this.options.key),
      (cause) => this.options.error("load", cause),
      { readOnly: true },
    );
    return saved === undefined
      ? { ...this.options.defaults }
      : yield* Effect.fromResult(this.options.decode(saved)).pipe(Effect.mapError((cause) => this.options.error("load", cause)));
  });

  save = (patch: Partial<T>) => this.write(patch).pipe(Effect.asVoid);

  saveIfNull = (patch: Partial<T>) =>
    this.write(patch, true).pipe(Effect.map((current) => Struct.pick(current, Object.keys(patch) as (keyof T)[])));

  private write = Effect.fn("Preferences.write")({ self: this }, function (patch: Partial<T>, onlyIfNull?: true) {
    return this.session.run(
      (db) =>
        db.transaction("rw", db.preferences, async () => {
          const saved = await db.preferences.get(this.options.key);
          const current = saved === undefined ? this.options.defaults : this.decode(saved);
          const changes = onlyIfNull ? fieldsWithNullValues(current, patch) : patch;
          if (onlyIfNull && Object.keys(changes).length === 0) return current;
          // Merge only changed fields so another tab's unrelated preferences survive.
          const next = this.decode({ ...current, ...changes });
          await db.preferences.put(next, this.options.key);
          return next;
        }),
      (cause) => this.options.error("save", cause),
    );
  });

  // Validation stays synchronous so unrelated async work cannot close the Dexie transaction.
  private decode(input: unknown) {
    const result = this.options.decode(input);
    if (Result.isFailure(result)) throw this.options.error("save", result.failure);
    return result.success;
  }
}
