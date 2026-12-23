<script module lang="ts">
  import { clamp } from "#lib/helpers.ts";
  import { DURATION_HOLD } from "#lib/constants.ts";

  const rippleFadeDuration = 270;
  const holdDelay = DURATION_HOLD * 0.125;

  type Point = { x: number; y: number };
  type Ripple = { x: number; y: number; radius: number; scale: number; complete: boolean; fading: boolean };

  function measureRipple(surface: HTMLElement, point?: Point, bounds = surface.getBoundingClientRect()) {
    const width = surface.clientWidth;
    const height = surface.clientHeight;
    const x = point ? ((point.x - bounds.left) * width) / bounds.width : width / 2;
    const y = point ? ((point.y - bounds.top) * height) / bounds.height : height / 2;
    return { x, y, radius: Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) };
  }
</script>

<script lang="ts">
  import { onDestroy } from "svelte";

  let { hold }: { hold: boolean } = $props();
  let ripple = $state<Ripple | null>(null);
  let rippleId = $state(0);
  let rippleStarted = 0;
  let fadeTimer: Timeout;

  export function active() {
    return !!ripple;
  }

  export function show(surface: HTMLElement, point?: Point, bounds?: DOMRect) {
    clearTimeout(fadeTimer);
    const geometry = measureRipple(surface, point, bounds);
    rippleId += 1;
    ripple = { ...geometry, scale: Math.min(1, 8 / geometry.radius), complete: false, fading: false };
    rippleStarted = performance.now();
  }

  export function complete() {
    if (ripple) ripple.complete = true;
  }

  export function fade() {
    if (!ripple || ripple.fading) return;
    if (hold && !ripple.complete) {
      const progress = clamp(0, (performance.now() - rippleStarted - holdDelay) / (DURATION_HOLD - holdDelay), 1);
      ripple.scale += (1 - ripple.scale) * progress;
    }
    ripple.fading = true;
    fadeTimer = setTimeout(() => (ripple = null), rippleFadeDuration);
  }

  onDestroy(() => clearTimeout(fadeTimer));
</script>

<span class="ripple-layer" aria-hidden="true">
  {#if ripple}
    {#key rippleId}
      <span
        class={["ripple", ripple.complete && "complete", ripple.fading && "fading"]}
        data-hold={hold}
        style:--point-x={`${ripple.x}px`}
        style:--point-y={`${ripple.y}px`}
        style:--radius-ripple={`${ripple.radius}px`}
        style:--scale-ripple={ripple.scale}
        style:--duration-hold={`${DURATION_HOLD}ms`}
        style:--delay-hold={`${holdDelay}ms`}
        style:--duration-ripple-fade={`${rippleFadeDuration}ms`}
      ></span>
    {/key}
  {/if}
</span>

<style>
  .ripple-layer {
    position: absolute;
    inset: 0;
    overflow: clip;
    border-radius: inherit;
    pointer-events: none;
  }
  .ripple {
    position: absolute;
    inline-size: calc(var(--radius-ripple) * 2);
    block-size: calc(var(--radius-ripple) * 2);
    inset-block-start: var(--point-y);
    inset-inline-start: var(--point-x);
    translate: -50% -50%;
    border-radius: 50%;
    background: var(--ripple-color, var(--foreground));
    opacity: 0.08;
    transition: opacity var(--duration-ripple-fade);
    &.complete {
      animation: none;
      opacity: 0.12;
    }
    &.fading {
      opacity: 0;
    }
  }
  @keyframes wave-ripple {
    from {
      transform: scale(var(--scale-ripple));
    }
    to {
      transform: scale(1);
    }
  }
  @keyframes hold-ripple {
    from {
      transform: scale(var(--scale-ripple));
    }
    to {
      transform: scale(1);
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .ripple:not(.complete) {
      animation: wave-ripple var(--duration-ripple-fade) ease-out both;
    }
    .ripple[data-hold="true"]:not(.complete, .fading) {
      animation: hold-ripple calc(var(--duration-hold) - var(--delay-hold)) var(--delay-hold) linear both;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .ripple {
      transition: none;
    }
  }
</style>
