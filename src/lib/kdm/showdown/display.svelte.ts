import { createContext, type Snippet } from "svelte";
import { Effect } from "effect";
import type { DatabaseSession } from "#lib/app/database-session.ts";
import type { Notice } from "#lib/app/notifications/notifications.ts";
import { PreferenceSession } from "#lib/app/preferences/preference-session.svelte.ts";
import {
  showdownPreferenceRecord,
  type ShowdownPreferenceStore,
  type ShowdownStorageError,
  type ShowdownValues,
} from "./preference-store.ts";

export type Snap = ShowdownValues["snap"];

export class ShowdownDisplay {
  #session: PreferenceSession<ShowdownValues, ShowdownStorageError>;
  summary = $state.raw<Snippet>();
  #align: Noop = () => {};

  constructor(record: (notice: Notice) => void = () => {}, open?: Effect.Effect<ShowdownPreferenceStore, ShowdownStorageError>) {
    this.#session = new PreferenceSession(showdownPreferenceRecord, record, open);
  }

  get settings() {
    return this.#session.values;
  }

  get hasPendingChanges() {
    return this.#session.hasPendingChanges;
  }

  run = Effect.fn("ShowdownDisplay.run")({ self: this }, function (database?: DatabaseSession) {
    return this.#session.run(database);
  });

  save(patch: Partial<ShowdownValues>) {
    this.#session.save(patch);
  }

  register(summary: Snippet, align: Noop) {
    this.summary = summary;
    this.#align = align;
    return () => {
      if (this.#align !== align) return;
      this.summary = undefined;
      this.#align = () => {};
    };
  }

  alignDashboard() {
    this.#align();
  }

  setSnap(value: Snap) {
    this.save({ snap: value });
    requestAnimationFrame(() => this.alignDashboard());
  }
}

export const [getShowdownDisplay, setShowdownDisplay] = createContext<ShowdownDisplay>();
