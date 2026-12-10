import { prefersReducedMotion } from "svelte/motion";
import { clamp } from "#lib/helpers.ts";

export function trackViewportMotion(update: (x: number, y: number) => void) {
  let x = 0;
  let y = 0;
  let frame: number | undefined;

  function move(nextX: number, nextY: number) {
    if (prefersReducedMotion.current || (nextX === x && nextY === y)) return;
    x = nextX;
    y = nextY;

    if (frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      update(x, y);
      frame = undefined;
    });
  }

  function onpointermove(event: PointerEvent) {
    if (event.pointerType === "touch") return;
    move(event.clientX / window.innerWidth - 0.5, event.clientY / window.innerHeight - 0.5);
  }

  function ondeviceorientation(event: DeviceOrientationEvent) {
    if (event.beta === null && event.gamma === null) return;
    window.removeEventListener("pointermove", onpointermove);
    move(clamp(-1, (event.gamma ?? 0) / 35, 1), clamp(-1, (event.beta ?? 45) / 45 - 1, 1));
  }

  window.addEventListener("pointermove", onpointermove, { passive: true });
  window.addEventListener("deviceorientation", ondeviceorientation);

  return () => {
    window.removeEventListener("pointermove", onpointermove);
    window.removeEventListener("deviceorientation", ondeviceorientation);
    if (frame !== undefined) cancelAnimationFrame(frame);
  };
}
