import { Schema } from "effect";
import {
  definePreferenceRecord,
  preferenceStorageErrorFields,
  preferenceStorageMessage,
  type PreferenceStoreFor,
} from "#lib/app/preferences/record.ts";

const Lightness = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 }));

export class ShowdownStorageError extends Schema.TaggedError<ShowdownStorageError>()("ShowdownStorageError", preferenceStorageErrorFields) {
  get message() {
    return preferenceStorageMessage("Showdown display", this.operation);
  }
}

export const showdownPreferenceRecord = definePreferenceRecord({
  key: "showdown",
  name: "Showdown display preferences",
  schema: Schema.Struct({
    snap: Schema.Literals(["left", "center", "right", "free"]),
    borderLightness: Lightness,
    foregroundLightness: Lightness,
    backgroundLightness: Lightness,
    brightenZachary: Schema.Boolean,
  }),
  defaults: {
    snap: "free",
    borderLightness: 72,
    foregroundLightness: 95,
    backgroundLightness: 38,
    brightenZachary: false,
  },
  error: (operation, cause) => new ShowdownStorageError({ operation, cause }),
});

export const showdownDefaults = showdownPreferenceRecord.defaults;
export type ShowdownValues = typeof showdownDefaults;
export type ShowdownPreferenceStore = PreferenceStoreFor<typeof showdownPreferenceRecord>;
