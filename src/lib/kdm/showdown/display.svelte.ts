import { createContext, type Snippet } from "svelte";
import type { Effect } from "effect";
import type { Notice } from "#lib/app/notifications/notifications.ts";
import { PreferenceSession } from "#lib/app/preferences/preference-session.svelte.ts";
import {
  showdownPreferenceRecord,
  type ShowdownPreferenceStore,
  type ShowdownStorageError,
  type ShowdownValues,
} from "./preference-store.ts";

export type Snap = ShowdownValues["snap"];

export class ShowdownDisplay extends PreferenceSession<ShowdownValues, ShowdownStorageError> {
  summary = $state.raw<Snippet>();
  #align: Noop = () => {};

  constructor(record: (notice: Notice) => void = () => {}, open?: Effect.Effect<ShowdownPreferenceStore, ShowdownStorageError>) {
    super(showdownPreferenceRecord, record, open);
  }

  get settings() {
    return this.values;
  }

  override save(patch: Partial<ShowdownValues>) {
    super.save(patch);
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
