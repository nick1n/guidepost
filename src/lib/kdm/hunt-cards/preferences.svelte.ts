import { createContext } from "svelte";
import type { Effect } from "effect";
import type { Notice } from "#lib/app/notifications/notifications.ts";
import { PreferenceSession } from "#lib/app/preferences/preference-session.svelte.ts";
import type { Collection } from "#lib/kdm/collection/state/collection.svelte.ts";
import { isHuntOption } from "./artwork.ts";
import { huntPreferenceRecord, type HuntPreferenceStore, type HuntStorageError, type HuntValues } from "./preference-store.ts";
import { huntExpansionIds, huntExpansions, mapHuntExpansions, type HuntExpansionId } from "./expansions.ts";

export class HuntPreferences extends PreferenceSession<HuntValues, HuntStorageError> {
  constructor(
    record: (notice: Notice) => void = () => {},
    open?: Effect.Effect<HuntPreferenceStore, HuntStorageError>,
    private readonly collection?: Pick<Collection, "get">,
  ) {
    super(huntPreferenceRecord, record, open);
  }

  get option() {
    return this.values.option;
  }

  get expansions(): Readonly<Record<HuntExpansionId, boolean>> {
    const values = this.values;
    return mapHuntExpansions((id) => values[id] ?? this.ownsExpansion(id));
  }

  ownsExpansion(id: HuntExpansionId) {
    return huntExpansions[id].ownershipKeys.some((key) => this.collection?.get(key).owned === true);
  }

  setOption(value: string) {
    if (!isHuntOption(value)) return;
    this.save({ option: value });
    return value;
  }

  setExpansion(id: HuntExpansionId, value: boolean) {
    this.save({ [id]: value });
  }

  enableOwnedExpansions(keys: readonly string[]) {
    const patch: Partial<Record<HuntExpansionId, boolean>> = {};
    for (const id of huntExpansionIds) {
      if (huntExpansions[id].ownershipKeys.some((key) => keys.includes(key))) patch[id] = true;
    }
    this.saveIfNull(patch);
  }
}

export const [getHuntPreferences, setHuntPreferences] = createContext<HuntPreferences>();
