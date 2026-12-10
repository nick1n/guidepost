import { Schema } from "effect";
import { definePreferenceRecord, type PreferenceStore } from "#lib/app/preferences/record.ts";

const Lightness = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 }));

export class ShowdownStorageError extends Schema.TaggedError<ShowdownStorageError>()("ShowdownStorageError", {
  operation: Schema.Literals(["load", "save"]),
  cause: Schema.Defect(),
}) {
  get message() {
    return this.operation === "load"
      ? "Showdown display preferences could not be loaded on this device."
      : "Showdown display preference changed, but could not be saved on this device.";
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
export type ShowdownPreferenceStore = PreferenceStore<ShowdownValues, ShowdownStorageError>;
