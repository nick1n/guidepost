import { Schema } from "effect";
import { definePreferenceRecord, type PreferenceStore } from "#lib/app/preferences/record.ts";
import { DisplayCurrency } from "#lib/app/currency/model.ts";

export const dateFormats = ["iso", "day-first", "month-first", "written"] as const;
export const DateFormat = Schema.Literals(dateFormats);
export type DateFormat = typeof DateFormat.Type;
export const InterfaceDensity = Schema.Literals(["compact", "default", "comfortable"]);
export type InterfaceDensity = typeof InterfaceDensity.Type;

export class AppStorageError extends Schema.TaggedError<AppStorageError>()("AppStorageError", {
  operation: Schema.Literals(["load", "save"]),
  cause: Schema.Defect(),
}) {
  get message() {
    return this.operation === "load"
      ? "App preferences could not be loaded on this device."
      : "App preference changed, but could not be saved on this device.";
  }
}

export const appPreferenceRecord = definePreferenceRecord({
  key: "app",
  name: "app preferences",
  schema: Schema.Struct({
    currency: DisplayCurrency,
    dateFormat: DateFormat,
    glass: Schema.NullOr(Schema.Boolean),
    density: InterfaceDensity,
  }),
  defaults: { currency: "USD", dateFormat: "iso", glass: null, density: "default" },
  error: (operation, cause) => new AppStorageError({ operation, cause }),
});

export const appDefaults = appPreferenceRecord.defaults;
export type AppValues = typeof appDefaults;
export type AppPreferenceStore = PreferenceStore<AppValues, AppStorageError>;
