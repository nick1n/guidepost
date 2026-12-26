import { prefersReducedMotion } from "svelte/motion";
import { clamp } from "#lib/helpers.ts";

export function trackViewportMotion(update: (x: number, y: number) => void) {
  let x = 0;
  let y = 0;
  let frame: number | undefined;

  function move(nextX: number, nextY: number) {
    // About half a CSS pixel at 4px horizontal and 3px vertical travel.
    if (prefersReducedMotion.current || (Math.abs(nextX - x) < 0.125 && Math.abs(nextY - y) < 0.167)) return;
    x = nextX;
    y = nextY;

    if (frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      update(x * 4, y * 3);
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
    const beta = event.beta ?? 45;
    const radians = Math.PI / 180;
    // Gamma can flip sign near upright. Project gravity onto the screen's horizontal axis.
    const sideways = Math.cos(beta * radians) * Math.sin((event.gamma ?? 0) * radians);
    move(clamp(-1, sideways / Math.sin(35 * radians), 1), clamp(-1, beta / 45 - 1, 1));
  }

  window.addEventListener("pointermove", onpointermove, { passive: true });
  window.addEventListener("deviceorientation", ondeviceorientation);

  return () => {
    window.removeEventListener("pointermove", onpointermove);
    window.removeEventListener("deviceorientation", ondeviceorientation);
    if (frame !== undefined) cancelAnimationFrame(frame);
  };
}
