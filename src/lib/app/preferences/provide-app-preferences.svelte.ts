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

  onMount(() => glass.start());

  // Shared CSS follows changes to either the system preference or the user's override.
  $effect(() => {
    document.documentElement.dataset.glass = String(glass.enabled);
    return () => delete document.documentElement.dataset.glass;
  });

  // Controls throughout the app follow the saved interface density.
  $effect(() => {
    document.documentElement.dataset.density = preferences.density;
    return () => delete document.documentElement.dataset.density;
  });

  return preferences;
}
