import { createContext } from "svelte";
import type { AppPreferences } from "./preferences.svelte.ts";

export class GlassPreferences {
  #system = $state(true);

  constructor(private readonly preferences: AppPreferences) {}

  get enabled() {
    return this.preferences.glass ?? (this.#system && !this.preferences.effects.reduceGlass);
  }

  start() {
    const query = window.matchMedia("(prefers-reduced-transparency: reduce)");
    const onchange = () => {
      this.#system = !query.matches;
    };
    onchange();
    query.addEventListener("change", onchange);
    return () => query.removeEventListener("change", onchange);
  }

  setEnabled(enabled: boolean) {
    // A choice matching the system clears the saved override but still wins in this tab.
    this.preferences.effects.useManualGlass();
    this.preferences.save({ glass: enabled === this.#system ? null : enabled });
  }
}

export const [getGlassPreferences, setGlassPreferences] = createContext<GlassPreferences>();
