import { Schema } from "effect";
import {
  definePreferenceRecord,
  preferenceStorageErrorFields,
  preferenceStorageMessage,
  type PreferenceStoreFor,
} from "#lib/app/preferences/record.ts";
import { defaultHuntArtwork, HuntOptionSchema } from "./artwork.ts";
import { mapHuntExpansions } from "./expansions.ts";

const expansionPreference = Schema.NullOr(Schema.Boolean);

export class HuntStorageError extends Schema.TaggedError<HuntStorageError>()("HuntStorageError", preferenceStorageErrorFields) {
  get message() {
    return preferenceStorageMessage("Hunt", this.operation);
  }
}

export const huntPreferenceRecord = definePreferenceRecord({
  key: "hunt",
  name: "hunt preferences",
  schema: Schema.Struct({
    option: HuntOptionSchema,
    ...mapHuntExpansions(() => expansionPreference),
  }),
  // Null follows the collection. Both booleans are saved overrides.
  defaults: { option: defaultHuntArtwork, ...mapHuntExpansions(() => null) },
  error: (operation, cause) => new HuntStorageError({ operation, cause }),
});

export const huntDefaults = huntPreferenceRecord.defaults;
export type HuntValues = typeof huntDefaults;
export type HuntPreferenceStore = PreferenceStoreFor<typeof huntPreferenceRecord>;
