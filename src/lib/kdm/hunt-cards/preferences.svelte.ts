import { createContext } from "svelte";
import { Effect } from "effect";
import type { DatabaseSession } from "#lib/app/database-session.ts";
import type { Notice } from "#lib/app/notifications/notifications.ts";
import { PreferenceSession } from "#lib/app/preferences/preference-session.svelte.ts";
import type { Collection } from "#lib/kdm/collection/state/collection.svelte.ts";
import { isHuntOption } from "./artwork.ts";
import { huntPreferenceRecord, type HuntPreferenceStore, type HuntStorageError, type HuntValues } from "./preference-store.ts";
import { huntExpansionIds, huntExpansions, mapHuntExpansions, type HuntExpansionId } from "./expansions.ts";

export class HuntPreferences {
  #session: PreferenceSession<HuntValues, HuntStorageError>;

  constructor(
    record: (notice: Notice) => void = () => {},
    open?: Effect.Effect<HuntPreferenceStore, HuntStorageError>,
    private readonly collection?: Pick<Collection, "get">,
  ) {
    this.#session = new PreferenceSession(huntPreferenceRecord, record, open);
  }

  get option() {
    return this.#session.values.option;
  }

  get expansions(): Readonly<Record<HuntExpansionId, boolean>> {
    const values = this.#session.values;
    return mapHuntExpansions((id) => values[id] ?? this.ownsExpansion(id));
  }

  ownsExpansion(id: HuntExpansionId) {
    return huntExpansions[id].ownershipKeys.some((key) => this.collection?.get(key).owned === true);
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

  run = Effect.fn("HuntPreferences.run")({ self: this }, function (database?: DatabaseSession) {
    return this.#session.run(database);
  });

  setOption(value: string) {
    if (!isHuntOption(value)) return;
    this.#session.save({ option: value });
    return value;
  }

  setExpansion(id: HuntExpansionId, value: boolean) {
    this.#session.save({ [id]: value });
  }

  enableOwnedExpansions(keys: readonly string[]) {
    const patch: Partial<Record<HuntExpansionId, boolean>> = {};
    for (const id of huntExpansionIds) {
      if (huntExpansions[id].ownershipKeys.some((key) => keys.includes(key))) patch[id] = true;
    }
    this.#session.saveIfNull(patch);
  }
}

export const [getHuntPreferences, setHuntPreferences] = createContext<HuntPreferences>();
