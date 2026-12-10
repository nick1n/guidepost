import { Schema, type Effect } from "effect";
import { preferenceDecoder } from "#lib/app/preferences/record.ts";

const Lightness = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 }));

const ShowdownValues = Schema.Struct({
  density: Schema.Literals(["compact", "default", "comfortable"]),
  snap: Schema.Literals(["left", "center", "right", "free"]),
  borderLightness: Lightness,
  foregroundLightness: Lightness,
  backgroundLightness: Lightness,
  brightenZachary: Schema.Boolean,
});
export interface ShowdownValues extends Schema.Schema.Type<typeof ShowdownValues> {}

export const showdownDefaults: ShowdownValues = {
  density: "default",
  snap: "free",
  borderLightness: 72,
  foregroundLightness: 95,
  backgroundLightness: 38,
  brightenZachary: false,
};

export const decodeShowdownRecord = preferenceDecoder(ShowdownValues, showdownDefaults);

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

export interface ShowdownPreferenceStore {
  load(): Effect.Effect<ShowdownValues, ShowdownStorageError>;
  save(patch: Partial<ShowdownValues>): Effect.Effect<void, ShowdownStorageError>;
  close(): void;
}
