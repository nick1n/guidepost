import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { trackViewportMotion } from "#lib/app/viewport-motion.ts";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => setTimeout(() => callback(performance.now()), 10));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function tilt(gamma: number) {
  window.dispatchEvent(Object.assign(new Event("deviceorientation"), { beta: 45, gamma }));
}

it("samples rapid tilts at most 20 times a second and keeps the final position", () => {
  const update = vi.fn();
  const stop = trackViewportMotion(update);
  for (let i = 0; i < 99; i++) {
    tilt(i % 2 ? 35 : -35);
    vi.advanceTimersByTime(10);
  }
  tilt(0);
  expect(update.mock.calls.length).toBeGreaterThan(1);
  expect(update.mock.calls.length).toBeLessThanOrEqual(20);
  expect(update).not.toHaveBeenLastCalledWith(0, 0);
  vi.advanceTimersByTime(100);
  expect(update).toHaveBeenLastCalledWith(0, 0);
  expect(vi.getTimerCount()).toBe(0);
  stop();
});

it("cancels pending tilt work when leaving the homepage", () => {
  const update = vi.fn();
  const stop = trackViewportMotion(update);
  tilt(-35);
  vi.advanceTimersByTime(20);
  tilt(35);
  stop();
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(100);
  expect(update).toHaveBeenCalledTimes(1);
});
