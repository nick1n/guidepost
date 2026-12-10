import { createContext, type Snippet } from "svelte";
import { Effect } from "effect";
import type { Notice } from "#lib/app/notifications/notifications.ts";
import { PreferenceSession } from "#lib/app/preferences/preference-session.svelte.ts";
import { showdownDefaults, ShowdownStorageError, type ShowdownPreferenceStore, type ShowdownValues } from "./preference-store.ts";

export type Density = ShowdownValues["density"];
export type Snap = ShowdownValues["snap"];

const openStore = Effect.fn("ShowdownDisplay.openStore")(function* () {
  const { DexieShowdownStore } = yield* Effect.tryPromise({
    try: () => import("./dexie-store.ts"),
    catch: (cause) => new ShowdownStorageError({ operation: "load", cause }),
  });
  return new DexieShowdownStore();
});

export class ShowdownDisplay {
  #session: PreferenceSession<ShowdownValues, ShowdownStorageError>;
  summary = $state.raw<Snippet>();
  #align: Noop = () => {};

  constructor(
    record: (notice: Notice) => void = () => {},
    open: Effect.Effect<ShowdownPreferenceStore, ShowdownStorageError> = openStore(),
  ) {
    this.#session = new PreferenceSession({
      defaults: showdownDefaults,
      open,
      record,
      name: "Showdown display preferences",
      closedError: () => new ShowdownStorageError({ operation: "save", cause: "Storage session is closed" }),
    });
  }

  get settings() {
    return this.#session.values;
  }

  get hasPendingChanges() {
    return this.#session.hasPendingChanges;
  }

  run = Effect.fn("ShowdownDisplay.run")({ self: this }, function () {
    return this.#session.run();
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
