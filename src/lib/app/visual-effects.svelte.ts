import type { AppPreferences } from "./preferences/preferences.svelte.ts";

const levels = ["full", "opaque", "simple", "single"] as const;
const effectsKey = "guidepost:effects";
const manualGlassKey = "guidepost:manual-glass";

function withSessionStorage(action: (storage: Storage) => void) {
  try {
    action(sessionStorage);
  } catch {
    // The app instance still keeps the decision when tab storage is unavailable.
  }
}

export class VisualEffects {
  #automatic = $state<(typeof levels)[number]>("full");
  #manualGlass = $state(false);
  #measured = false;

  constructor(private readonly preferences: Pick<AppPreferences, "ready" | "visualQuality">) {}

  get #level() {
    const quality = this.preferences.visualQuality;
    if (quality === "high") return "full";
    if (quality === "low") return "single";
    return this.#automatic;
  }

  get reduceGlass() {
    return !this.#manualGlass && this.#level !== "full";
  }

  get simpleLantern() {
    const level = this.#level;
    return level === "simple" || level === "single";
  }

  get singleTrail() {
    return this.#level === "single";
  }

  restore() {
    withSessionStorage((storage) => {
      this.#manualGlass = storage.getItem(manualGlassKey) === "true";
      const saved = storage.getItem(effectsKey);
      const level = levels.find((value) => value === saved);
      if (level) {
        this.#automatic = level;
        this.#measured = true;
      }
    });
  }

  clearSession() {
    withSessionStorage((storage) => {
      storage.removeItem(effectsKey);
      storage.removeItem(manualGlassKey);
    });
  }

  useManualGlass() {
    this.#manualGlass = true;
    withSessionStorage((storage) => storage.setItem(manualGlassKey, "true"));
  }

  measure(terrainMs: number) {
    if (this.#measured || !this.preferences.ready || this.preferences.visualQuality !== "auto") return;

    // Ignore the first few paints after adding the map or changing effects.
    let frames = -3;
    let previous = 0;
    let slow = 0;
    const sample = (now: number) => {
      // Keep both trails on a steady 30 Hz display. A single hitch can't trigger a reduction.
      const budget = this.#automatic === "simple" ? 36 : 25;
      if (frames >= 0 && now - previous > budget) slow++;
      previous = now;
      if (++frames === 20) {
        // A frame's worth of terrain work can justify opaque panels alone.
        const reduce = slow >= 5 || (this.#automatic === "full" && terrainMs >= 16);
        if (reduce) this.#automatic = levels[levels.indexOf(this.#automatic) + 1];
        if (!reduce || this.#automatic === "single") {
          this.#measured = true;
          withSessionStorage((storage) => storage.setItem(effectsKey, this.#automatic));
          return;
        }
        frames = -3;
        slow = 0;
      }
      frame = requestAnimationFrame(sample);
    };
    let frame = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(frame);
  }
}
