import { prefersReducedMotion } from "svelte/motion";
import { clamp } from "#lib/helpers.ts";

// Start the lights and trail masks on the same tick, even when the lights move between ticks.
export function paceBackground(animation: Animation, duration: number, { delay, continuous }: { delay?: number; continuous?: boolean }) {
  const ticksPerMs = 15 / 1000;
  const ticks = Math.round(duration * ticksPerMs);
  animation.effect?.updateTiming({
    duration: ticks / ticksPerMs,
    delay: delay === undefined ? undefined : Math.round(delay * ticksPerMs) / ticksPerMs,
    easing: continuous ? "linear" : `steps(${ticks})`,
  });
  const start = animation.startTime ?? document.timeline.currentTime;
  if (animation.playState === "running" && typeof start === "number") {
    animation.startTime = Math.floor(start * ticksPerMs) / ticksPerMs;
  }
}

export function trackViewportMotion(update: (x: number, y: number) => void) {
  let x = 0;
  let y = 0;
  let frame: number | undefined;
  let orientation: DeviceOrientationEvent;
  let nextTilt = 0;
  let tiltTimer: Timeout;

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
    if (prefersReducedMotion.current || (event.beta === null && event.gamma === null)) return;
    if (!orientation) window.removeEventListener("pointermove", onpointermove);
    orientation = event;
    if (tiltTimer !== undefined) return;
    const wait = nextTilt - performance.now();
    if (wait > 0) tiltTimer = setTimeout(sampleTilt, Math.ceil(wait));
    else sampleTilt();
  }

  function sampleTilt() {
    // Read only the latest orientation at 20 Hz, without polling a stationary device.
    tiltTimer = undefined;
    nextTilt = performance.now() + 50;
    const beta = orientation.beta ?? 45;
    const radians = Math.PI / 180;
    // Gamma can flip sign near upright. Project gravity onto the screen's horizontal axis.
    const sideways = Math.cos(beta * radians) * Math.sin((orientation.gamma ?? 0) * radians);
    move(clamp(-1, sideways / Math.sin(35 * radians), 1), clamp(-1, beta / 45 - 1, 1));
  }

  window.addEventListener("pointermove", onpointermove, { passive: true });
  window.addEventListener("deviceorientation", ondeviceorientation);

  return () => {
    window.removeEventListener("pointermove", onpointermove);
    window.removeEventListener("deviceorientation", ondeviceorientation);
    clearTimeout(tiltTimer);
    if (frame !== undefined) cancelAnimationFrame(frame);
  };
}
