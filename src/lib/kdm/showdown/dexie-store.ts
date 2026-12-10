import { DexieStore } from "#lib/app/preferences/dexie-store.ts";
import {
  decodeShowdownRecord,
  showdownDefaults,
  ShowdownStorageError,
  type ShowdownPreferenceStore,
  type ShowdownValues,
} from "./preference-store.ts";

export class DexieShowdownStore extends DexieStore<ShowdownValues, ShowdownStorageError> implements ShowdownPreferenceStore {
  constructor(name?: string) {
    super(
      {
        key: "showdown",
        defaults: showdownDefaults,
        decode: decodeShowdownRecord,
        error: (operation, cause) => new ShowdownStorageError({ operation, cause }),
      },
      name,
    );
  }
}
