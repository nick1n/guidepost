<script lang="ts">
  import { onMount } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { getAppPreferences } from "#lib/app/preferences/preferences.svelte.ts";
  import { paceBackground } from "#lib/app/viewport-motion.ts";
  import { createTerrain, createTrail, mapHeight, mapWidth, type Terrain, type Trail } from "./trail-map.ts";

  let { previewEncounters, samplingPaused }: { previewEncounters: boolean; samplingPaused: boolean } = $props();
  const effects = getAppPreferences().effects;
  const viewBox = `0 0 ${mapWidth} ${mapHeight}`;
  const mapId = $props.id();
  let terrain = $state.raw<Terrain>();
  let terrainMs = 0;
  let width = $state(0);
  let height = $state(0);
  const portrait = $derived(height > width);
  let nextId = 1;

  // Low keeps the first route through its fade. Reduced motion always shows both static routes.
  type Slot = Trail & { finished?: boolean };
  const single = $derived(effects.singleTrail && !prefersReducedMotion.current);
  let slots = $derived.by<Slot[]>(() => {
    if (!terrain) return [];
    if (prefersReducedMotion.current) return [terrain.openingTrail, createTrail(1)].map((trail) => ({ ...trail, finished: true }));
    return previewEncounters ? [nextTrail(), nextTrail()] : [terrain.openingTrail];
  });
  const visible = $derived(single ? slots.slice(0, 1) : slots);
  const drawing = $derived(visible.filter((slot) => !slot.finished));
  const finished = $derived(visible.filter((slot) => slot.finished));

  function nextTrail(): Slot {
    return createTrail(nextId++, { preview: previewEncounters });
  }

  function advance(slot: Slot) {
    // A hidden fade has no animation left to release its slot.
    const other = slots.find((item) => item !== slot && (!single || !item.finished)) ?? nextTrail();
    const current = slot.finished ? nextTrail() : { ...slot, finished: true };
    // Prefer a moving light when dropping from two trails to one.
    slots = other.finished || (single && current.finished) ? [current, other] : [other, current];
  }

  function holdTime(trail: Trail) {
    return trail.id === terrain?.openingTrail.id ? "17s" : "5s";
  }

  function trailDuration(trail: Trail) {
    if (trail.id === terrain?.openingTrail.id) return 60000;
    // Portrait already crops the sides of the map, shortening the visible horizontal crossing.
    return trail.vertical && !portrait ? 20000 : 40000;
  }

  function timeTrail(trail: Trail) {
    return (node: HTMLDivElement | SVGMaskElement) => {
      const mask = node instanceof SVGMaskElement;
      node.style.setProperty("--ease-trail", trail.easing);
      let previousDuration = 0;

      // Retiming the running CSS animations on rotation keeps the same point on the trail.
      $effect(() => {
        const duration = trailDuration(trail);
        node.style.setProperty("--duration-trail", `${duration}ms`);
        if (!mask) node.style.setProperty("--delay-camp", `${duration * (trail.restCenter - 0.5)}ms`);
        // Let CSS interpolate the full route and camp stop. Only the SVG reveal needs discrete steps.
        for (const animation of node.getAnimations({ subtree: true })) {
          paceBackground(animation, duration, { continuous: !mask });
          if (previousDuration && typeof animation.currentTime === "number") animation.currentTime *= duration / previousDuration;
        }
        previousDuration = duration;
      });
    };
  }

  // Discard incomplete frame samples during interactions, relighting or time in a hidden tab.
  $effect(() => {
    if (!terrain || samplingPaused || prefersReducedMotion.current) return;
    return effects.measure(terrainMs);
  });

  onMount(() => {
    // Leave time for interaction and painting while building the decorative map.
    const generator = createTerrain();
    let frame = requestAnimationFrame(draw);
    function draw() {
      const start = performance.now();
      let result;
      let elapsed;
      do {
        result = generator.next();
        elapsed = performance.now() - start;
      } while (!result.done && elapsed < 3);
      // Count active work only. Bound each slice so one long interruption cannot skew the result.
      terrainMs += Math.min(elapsed, 6);
      if (result.done) {
        terrain = result.value;
        return;
      }
      frame = requestAnimationFrame(draw);
    }
    return () => cancelAnimationFrame(frame);
  });
</script>

{#snippet route(trail: Trail, mask?: string)}
  <g {mask}>
    <path d={trail.d} stroke-dasharray="5 12" />
    <circle class="marker" style:offset-path={`path("${trail.d}")`} style:offset-distance={trail.stop} r="3" />
  </g>
{/snippet}

{#if terrain}
  <div class="trails" aria-hidden="true" bind:clientWidth={width} bind:clientHeight={height}>
    {#if !prefersReducedMotion.current}
      <!-- Match the centered, cropped SVG viewBox while keeping the lights at full brightness. -->
      <div
        class="lights"
        style:--map-width={`${mapWidth}px`}
        style:--map-height={`${mapHeight}px`}
        style:scale={Math.max(width / mapWidth, height / mapHeight)}
      >
        {#each finished as trail (trail.id)}
          <div
            class="campfire fading"
            style:--route={`path("${trail.d}")`}
            style:offset-distance={trail.stop}
            style:--hold={holdTime(trail)}
          ></div>
        {/each}
        {#each drawing as trail (trail.id)}
          <div class="journey" style:--route={`path("${trail.d}")`} {@attach timeTrail(trail)}>
            <div class="campfire" style:offset-distance={trail.stop}></div>
            <div class={["trail-light", trail.encounter]}>
              <svg focusable="false">
                <use href={`#${mapId}-regular`} opacity="0.48" />
                <use href={`#${mapId}-index`} opacity="0.8" />
              </svg>
            </div>
            {#if trail.encounter === "companions"}<div class="companion"></div>{/if}
          </div>
        {/each}
      </div>
    {/if}
    <div class="map">
      <svg class="terrain" {viewBox} preserveAspectRatio="xMidYMid slice" focusable="false">
        <path id={`${mapId}-regular`} d={terrain.contours.regular} class="contour" />
        <path id={`${mapId}-index`} d={terrain.contours.index} class="contour index-contour" />
      </svg>
      <!-- A shorter trail can finish before the previous one fades. Each releases its own spot. -->
      {#each finished as trail (trail.id)}
        <svg
          class="finished"
          {viewBox}
          preserveAspectRatio="xMidYMid slice"
          focusable="false"
          style:--hold={holdTime(trail)}
          onanimationend={() => advance(trail)}
        >
          {@render route(trail)}
        </svg>
      {/each}
      {#if drawing.length}
        <svg class="drawing" {viewBox} preserveAspectRatio="xMidYMid slice" focusable="false">
          {#each drawing as trail (trail.id)}
            {const trailMask = $derived(`${mapId}-${trail.id}`)}
            <!-- Keep the default mask bounds so each repaint stays local to this route. -->
            <mask id={trailMask} {@attach timeTrail(trail)}>
              <path class="reveal" d={trail.d} pathLength="1" onanimationend={() => advance(trail)} />
            </mask>
            {@render route(trail, `url(#${trailMask})`)}
          {/each}
        </svg>
      {/if}
    </div>
  </div>
{/if}

<style>
  .trails,
  .map {
    position: absolute;
    inset: 0;
  }

  .map {
    opacity: 0.1;
  }

  svg {
    position: absolute;
    inset: 0;
    fill: none;
    stroke-linecap: round;
    stroke-width: 1.5;
  }

  .map > svg {
    inline-size: 100%;
    block-size: 100%;
    stroke: #98683d;
  }

  .lights,
  .trail-light svg {
    inline-size: var(--map-width);
    block-size: var(--map-height);
  }

  .lights {
    position: absolute;
    inset: 50% auto auto 50%;
    translate: -50% -50%;
  }

  .campfire,
  .companion,
  .trail-light {
    position: absolute;
    offset-anchor: center;
    aspect-ratio: 1;
    inset: 0 auto auto 0;
  }

  .campfire {
    --opacity-ember: 0.56;
    offset-rotate: 0deg;

    inline-size: 68px;
    background:
      radial-gradient(ellipse 14px 1px, var(--color-lantern-core), #ffce7880 36%, transparent),
      radial-gradient(circle, #ffdf8a 1px, #ff872e 2.6px, #ff57158c 4px, #fa501637 10px, #de3b1214 20px, transparent 34px);
    opacity: var(--opacity-ember);
  }

  .journey .campfire {
    animation: kindle var(--duration-trail) ease-in-out var(--delay-camp) both;
  }

  .companion {
    offset-anchor: calc(50% + 14px) 50%;
    /* Follow a few steps behind along the tangent, sharing the leader's pool of light. */
    inline-size: 38px;
    background: radial-gradient(circle, var(--color-lantern-core) 1px, #ffce77 1.6px, #ff9d4577 3px, #ff842e22 8px, transparent 19px);
  }

  .trail-light {
    --radius: 86px;

    inline-size: calc(2 * var(--radius));
    overflow: hidden;
    background: radial-gradient(
      circle,
      var(--color-lantern-core),
      #ffdd8a 1.6px,
      #ffb747ab 3px,
      #ffad4945 7px,
      #f98f3328 18px,
      #ec78241a 34px,
      #c3602b09 57px,
      transparent var(--radius)
    );
    mask-image: radial-gradient(closest-side, black, #000000bb 43%, #00000044 70%, transparent);
  }

  .trail-light svg {
    offset-anchor: 0 0;
    translate: var(--radius) var(--radius);
    stroke: #ffbb63;
  }

  .trail-light.blue {
    background: radial-gradient(
      circle,
      var(--blue-0),
      var(--blue-1) 1.6px,
      #88ceffbd 3px,
      #6fbfff50 7px,
      #57a6ff2e 18px,
      #4289ff18 34px,
      #3668db0a 57px,
      transparent var(--radius)
    );
  }

  .blue svg {
    stroke: var(--blue-1);
  }

  .lights :is(.campfire, .companion, .trail-light, svg) {
    offset-path: var(--route);
  }

  /* Two half-turns make the inner SVG travel back along the same path, keeping its contours fixed. */
  .trail-light,
  .trail-light svg {
    offset-rotate: 180deg;
  }

  .companion,
  .trail-light,
  .trail-light svg {
    animation: follow-trail var(--duration-trail) var(--ease-trail) both;
  }

  .trail-light.falter {
    animation-timing-function: var(--ease-trail), ease-in-out;
    animation-delay: 0s, var(--delay-camp);
    animation-name: follow-trail, falter;
  }

  @supports not ((offset-path: path("M0 0H1")) and (offset-anchor: center) and (mask-image: radial-gradient(black, transparent))) {
    .lights {
      display: none;
    }
  }

  .contour {
    stroke-linejoin: round;
    opacity: 0.5;
  }

  g {
    stroke-width: 3.5;
  }

  .marker {
    fill: var(--background);
    stroke-width: 1;
  }

  .index-contour {
    stroke-width: 2.5;
  }

  mask {
    /* Only coverage matters, so skip converting the stroke color to luminance. */
    mask-type: alpha;
  }

  .reveal {
    /* Uncover the full marker and the dashed line with the same stroke. */
    stroke: white;
    stroke-width: 8;
  }

  @media (prefers-reduced-motion: no-preference) {
    .map {
      transition: opacity var(--duration-slower) var(--ease-standard);
    }

    @starting-style {
      .map {
        opacity: 0;
      }
    }

    .terrain,
    .trail-light svg {
      /* Cache both contour layers as the light moves and the trail masks repaint. */
      will-change: transform;
    }

    .finished,
    .campfire.fading {
      animation: fade-trail 4s steps(60) var(--hold) forwards;
    }

    .reveal {
      stroke-dasharray: 1 2;
      animation: draw-trail var(--duration-trail) var(--ease-trail);
    }
  }

  .trails :is(.campfire, .companion, .trail-light, .trail-light svg, .finished, .reveal) {
    animation-play-state: var(--play-state);
  }

  @keyframes follow-trail {
    to {
      offset-distance: 100%;
    }
  }

  /* The camp delay centers both effects on the rest, which lasts at least 8% of the trip. */
  @keyframes kindle {
    0%,
    46% {
      opacity: 0;
    }
    49% {
      opacity: 0.92;
    }
    50.2% {
      opacity: 0.78;
    }
    52% {
      opacity: 1;
    }
    58% {
      opacity: var(--opacity-ember);
    }
  }

  @keyframes falter {
    46%,
    53% {
      opacity: 1;
    }
    47.5% {
      opacity: 0.12;
    }
    48.7% {
      opacity: 0.76;
    }
    49.6% {
      opacity: 0.24;
    }
    51.5% {
      opacity: 0.92;
    }
  }

  @keyframes fade-trail {
    to {
      opacity: 0;
    }
  }

  @keyframes draw-trail {
    from {
      stroke-dashoffset: 1;
    }
    to {
      stroke-dashoffset: 0;
    }
  }
</style>
