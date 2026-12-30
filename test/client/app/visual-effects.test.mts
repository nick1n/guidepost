import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { appDefaults } from "#lib/app/preferences/preference-store.ts";
import { VisualEffects } from "#lib/app/visual-effects.svelte.ts";

const automatic = { ready: true, visualQuality: appDefaults.visualQuality };
const storage = new Map<string, string>();
let next: FrameRequestCallback | undefined;
let now = 0;

beforeEach(() => {
  storage.clear();
  next = undefined;
  now = 0;
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    next = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    next = undefined;
  });
});

afterEach(() => vi.unstubAllGlobals());

function advance(ms: number, count = 1) {
  for (let i = 0; i < count && next; i++) {
    const callback = next;
    next = undefined;
    now += ms;
    callback(now);
  }
}

it("samples only after preferences load and only in Auto", () => {
  const preferences = { ...automatic, ready: false };
  const effects = new VisualEffects(preferences);
  effects.measure(4);
  expect(next).toBeUndefined();

  preferences.ready = true;
  preferences.visualQuality = "low";
  effects.measure(4);
  expect(next).toBeUndefined();
  expect(effects.singleTrail).toBe(true);
  expect(effects.simpleLantern).toBe(true);
  expect(effects.reduceGlass).toBe(true);

  preferences.visualQuality = "high";
  effects.measure(40);
  expect(next).toBeUndefined();
  expect(effects.singleTrail).toBe(false);
  expect(effects.simpleLantern).toBe(false);
  expect(effects.reduceGlass).toBe(false);
  expect(storage.size).toBe(0);

  preferences.visualQuality = "auto";
  effects.measure(4);
  advance(33, 100);
  expect(effects.simpleLantern).toBe(true);
  expect(effects.singleTrail).toBe(false);
});

it("ignores an isolated long frame and stops checking a smooth page", () => {
  const effects = new VisualEffects(automatic);
  effects.measure(4);
  advance(16, 10);
  advance(500);
  advance(16, 90);
  expect(effects.reduceGlass).toBe(false);
  expect(next).toBeUndefined();
  effects.measure(50);
  expect(next).toBeUndefined();
});

it("uses slow terrain generation to reduce glass alone when animation is smooth", () => {
  const effects = new VisualEffects(automatic);
  effects.measure(22);
  advance(16, 100);
  expect(effects.reduceGlass).toBe(true);
  expect(effects.simpleLantern).toBe(false);
  expect(effects.singleTrail).toBe(false);
  expect(next).toBeUndefined();
});

it("stops reducing effects as soon as frames recover", () => {
  const effects = new VisualEffects(automatic);
  effects.measure(4);
  advance(50, 25);
  expect(effects.reduceGlass).toBe(true);
  expect(effects.simpleLantern).toBe(false);
  advance(16, 100);
  expect(effects.simpleLantern).toBe(false);
  expect(next).toBeUndefined();
});

it("keeps two trails at a steady 30 fps and retains that decision across a reload", () => {
  const effects = new VisualEffects(automatic);
  effects.measure(4);
  advance(33, 100);
  expect(effects.simpleLantern).toBe(true);
  expect(effects.singleTrail).toBe(false);
  expect(next).toBeUndefined();
  const reloaded = new VisualEffects(automatic);
  reloaded.restore();
  expect(reloaded.simpleLantern).toBe(true);
  expect(reloaded.singleTrail).toBe(false);
  reloaded.measure(4);
  expect(next).toBeUndefined();
});

it("limits trails only for sustained severe slowdown, including when storage is blocked", () => {
  vi.stubGlobal("sessionStorage", {
    getItem: () => {
      throw new Error("Blocked");
    },
    setItem: () => {
      throw new Error("Blocked");
    },
  });
  const effects = new VisualEffects(automatic);
  effects.restore();
  effects.measure(4);
  advance(50, 100);
  expect(effects.singleTrail).toBe(true);
  expect(effects.simpleLantern).toBe(true);
  expect(effects.reduceGlass).toBe(true);
  expect(next).toBeUndefined();
  effects.measure(4);
  expect(next).toBeUndefined();
});

it("discards interrupted samples and never counts time away from the page", () => {
  const effects = new VisualEffects(automatic);
  const cancel = effects.measure(4);
  advance(50, 12);
  cancel?.();
  expect(next).toBeUndefined();
  expect(storage.size).toBe(0);
  now += 60_000;
  effects.measure(4);
  advance(16, 100);
  expect(effects.reduceGlass).toBe(false);
});
