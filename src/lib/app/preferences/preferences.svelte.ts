import { Effect } from "effect";
import { createContext } from "svelte";
import type { Notice } from "#lib/app/notifications/notifications.ts";
import type { DatabaseSession } from "../database-session.ts";
import { PreferenceSession } from "./preference-session.svelte.ts";
import { appPreferenceRecord, type AppPreferenceStore, type AppStorageError, type AppValues } from "./preference-store.ts";

export class AppPreferences {
  #session: PreferenceSession<AppValues, AppStorageError>;

  constructor(record: (notice: Notice) => void = () => {}, open?: Effect.Effect<AppPreferenceStore, AppStorageError>) {
    this.#session = new PreferenceSession(appPreferenceRecord, record, open);
  }

  get dateFormat() {
    return this.#session.values.dateFormat;
  }

  get currency() {
    return this.#session.values.currency;
  }

  get glass() {
    return this.#session.values.glass;
  }

  get density() {
    return this.#session.values.density;
  }

  get ready() {
    return this.#session.ready;
  }

  get hasPendingChanges() {
    return this.#session.hasPendingChanges;
  }

  get loadError() {
    return this.#session.loadError;
  }

  get saveError() {
    return this.#session.saveError;
  }

  run = Effect.fn("AppPreferences.run")({ self: this }, function (database?: DatabaseSession) {
    return this.#session.run(database);
  });

  save(patch: Partial<AppValues>) {
    this.#session.save(patch);
  }
}

export const [getAppPreferences, setAppPreferences] = createContext<AppPreferences>();
