import { Effect, Schema } from "effect";
import { preferenceDecoder } from "#lib/app/preferences/record.ts";
import { mapHuntExpansions } from "./expansions.ts";

const HuntOptionSchema = Schema.Literals(["fen", "kekasi", "ccg"]);
export type HuntOption = typeof HuntOptionSchema.Type;
const expansionPreference = Schema.NullOr(Schema.Boolean);

export const HuntValues = Schema.Struct({
  option: HuntOptionSchema,
  ...mapHuntExpansions(() => expansionPreference),
});
export interface HuntValues extends Schema.Schema.Type<typeof HuntValues> {}

// A null expansion preference follows the collection; both booleans are saved overrides.
export const huntDefaults: HuntValues = { option: "ccg", ...mapHuntExpansions(() => null) };

export const decodeHuntRecord = preferenceDecoder(HuntValues, huntDefaults);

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

export interface HuntPreferenceStore {
  load(): Effect.Effect<HuntValues, HuntStorageError>;
  save(patch: Partial<HuntValues>): Effect.Effect<void, HuntStorageError>;
  saveIfNull?(patch: Partial<HuntValues>): Effect.Effect<Partial<HuntValues>, HuntStorageError>;
  close(): void;
}
