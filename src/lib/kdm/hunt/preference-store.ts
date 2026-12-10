import { Schema } from "effect";
import { definePreferenceRecord, type PreferenceStore } from "#lib/app/preferences/record.ts";
import { mapHuntExpansions } from "./expansions.ts";

const HuntOptionSchema = Schema.Literals(["fen", "kekasi", "ccg"]);
export type HuntOption = typeof HuntOptionSchema.Type;
export const isHuntOption = Schema.is(HuntOptionSchema);
const expansionPreference = Schema.NullOr(Schema.Boolean);

export class HuntStorageError extends Schema.TaggedError<HuntStorageError>()("HuntStorageError", {
  operation: Schema.Literals(["load", "save"]),
  cause: Schema.Defect(),
}) {
  get message() {
    return this.operation === "load"
      ? "Hunt preferences could not be loaded on this device."
      : "Hunt preference changed, but could not be saved on this device.";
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
  defaults: { option: "ccg", ...mapHuntExpansions(() => null) },
  error: (operation, cause) => new HuntStorageError({ operation, cause }),
});

export const huntDefaults = huntPreferenceRecord.defaults;
export type HuntValues = typeof huntDefaults;
export type HuntPreferenceStore = PreferenceStore<HuntValues, HuntStorageError>;
