import { onMount } from "svelte";
import { CurrencyPreferences, setCurrencyPreferences } from "#lib/app/currency/preferences.svelte.ts";
import type { Notice } from "#lib/app/notifications/notifications.ts";
import { DatePreferences, setDatePreferences } from "./date-preferences.svelte.ts";
import { GlassPreferences, setGlassPreferences } from "./glass-preferences.svelte.ts";
import { AppPreferences, setAppPreferences } from "./preferences.svelte.ts";

export function provideAppPreferences(record: (notice: Notice) => void) {
  const preferences = setAppPreferences(new AppPreferences(record));
  setCurrencyPreferences(new CurrencyPreferences(preferences));
  setDatePreferences(new DatePreferences(preferences));
  const glass = setGlassPreferences(new GlassPreferences(preferences));

  onMount(() => {
    preferences.effects.restore();
    const stop = glass.start();
    return () => {
      stop();
      delete document.documentElement.dataset.glass;
      delete document.documentElement.dataset.density;
    };
  });

  // Saving any preference replaces the record. Only change the global styles that actually differ.
  $effect(() => {
    const { dataset } = document.documentElement;
    const enabled = String(glass.enabled);
    if (dataset.glass !== enabled) dataset.glass = enabled;
    if (dataset.density !== preferences.density) dataset.density = preferences.density;
  });

  return preferences;
}
