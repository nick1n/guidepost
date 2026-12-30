import type { Effect } from "effect";
import { createContext } from "svelte";
import type { Notice } from "#lib/app/notifications/notifications.ts";
import { VisualEffects } from "#lib/app/visual-effects.svelte.ts";
import { PreferenceSession } from "./preference-session.svelte.ts";
import { appPreferenceRecord, type AppPreferenceStore, type AppStorageError, type AppValues } from "./preference-store.ts";

export class AppPreferences extends PreferenceSession<AppValues, AppStorageError> {
  readonly effects = new VisualEffects(this);

  constructor(record: (notice: Notice) => void = () => {}, open?: Effect.Effect<AppPreferenceStore, AppStorageError>) {
    super(appPreferenceRecord, record, open);
  }

  get dateFormat() {
    return this.values.dateFormat;
  }

  get currency() {
    return this.values.currency;
  }

  get glass() {
    return this.values.glass;
  }

  get density() {
    return this.values.density;
  }

  get visualQuality() {
    return this.values.visualQuality;
  }

  override save(patch: Partial<AppValues>) {
    super.save(patch);
  }
}

export const [getAppPreferences, setAppPreferences] = createContext<AppPreferences>();
