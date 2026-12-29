<script lang="ts">
  import { onMount } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { createTerrain, createTrail, mapHeight, mapWidth, type Terrain, type Trail } from "./trail-map.ts";

  const viewBox = `0 0 ${mapWidth} ${mapHeight}`;
  const mapId = $props.id();
  let terrain = $state.raw<Terrain>();
  let visibility = $state<DocumentVisibilityState>();
  let width = $state(0);
  let height = $state(0);
  const portrait = $derived(height > width);
  let drawing = $derived(terrain && !prefersReducedMotion.current ? [terrain.openingTrail] : []);
  let finished = $derived(terrain && prefersReducedMotion.current ? [terrain.openingTrail, createTrail(1)] : []);
  let nextId = 1;

  function timeTrail(trail: Trail) {
    const shortAxisDuration = trail === terrain?.openingTrail ? 24000 : 20000;
    return (node: HTMLDivElement | SVGMaskElement) => {
      let previousDuration = 0;

      // Retiming the running CSS animations on rotation keeps the same point on the trail.
      $effect(() => {
        const duration = trail.vertical === portrait ? shortAxisDuration * 2 : shortAxisDuration;
        node.style.setProperty("--duration-trail", `${duration}ms`);
        if (node instanceof SVGMaskElement) node.style.setProperty("--steps-trail", String((duration / 1000) * 15));
        for (const animation of node.getAnimations({ subtree: true })) {
          const time = animation.currentTime;
          // Apply the shared pacing before the mask's stepped keyframes.
          animation.effect?.updateTiming({ duration, easing: trail.easing });
          if (previousDuration && typeof time === "number") animation.currentTime = time * (duration / previousDuration);
        }
        previousDuration = duration;
      });
    };
  }

  function finishTrail(trail: Trail) {
    finished = [...finished, trail];
    drawing = trail === terrain?.openingTrail ? [createTrail(nextId++)] : drawing.filter((active) => active !== trail);
  }

  function replaceTrail(trail: Trail) {
    finished = finished.filter((complete) => complete !== trail);
    drawing = [...drawing, createTrail(nextId++)];
  }

  onMount(() => {
    // Leave time for interaction and painting while building the decorative map.
    const generator = createTerrain();
    let frame = requestAnimationFrame(draw);
    function draw() {
      const deadline = performance.now() + 3;
      do {
        const result = generator.next();
        if (result.done) {
          terrain = result.value;
          return;
        }
      } while (performance.now() < deadline);
      frame = requestAnimationFrame(draw);
    }
    return () => cancelAnimationFrame(frame);
  });
</script>

<svelte:document bind:visibilityState={visibility} />

{#snippet route(trail: Trail, mask?: string)}
  <g {mask}>
    <path d={trail.d} stroke-dasharray="5 12" />
    <circle class="marker" style:offset-path={`path("${trail.d}")`} r="3" />
  </g>
{/snippet}

{#if terrain}
  <div
    class="trails"
    aria-hidden="true"
    bind:clientWidth={width}
    bind:clientHeight={height}
    style:--play-state={visibility === "hidden" ? "paused" : "running"}
  >
    {#if drawing.length}
      <!-- Match the centered, cropped SVG viewBox while keeping the lights outside the dim map blend. -->
      <div
        class="lights"
        style:--map-width={`${mapWidth}px`}
        style:--map-height={`${mapHeight}px`}
        style:scale={Math.max(width / mapWidth, height / mapHeight)}
      >
        {#each drawing as trail (trail.id)}
          <div class="trail-light" style:--route={`path("${trail.d}")`} {@attach timeTrail(trail)}>
            <svg focusable="false">
              <use href={`#${mapId}-regular`} opacity="0.48" />
              <use href={`#${mapId}-index`} opacity="0.8" />
            </svg>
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
          style:--hold={trail === terrain.openingTrail ? "17s" : "5s"}
          onanimationend={() => replaceTrail(trail)}
        >
          {@render route(trail)}
        </svg>
      {/each}
      {#if drawing.length}
        <svg class="drawing" {viewBox} preserveAspectRatio="xMidYMid slice" focusable="false">
          {#each drawing as trail (trail.id)}
            {const trailMask = $derived(`${mapId}-${trail.id}`)}
            <mask
              id={trailMask}
              maskUnits="userSpaceOnUse"
              x="-100"
              y="-100"
              width={mapWidth + 200}
              height={mapHeight + 200}
              {@attach timeTrail(trail)}
            >
              <path class="reveal" d={trail.d} pathLength="1" onanimationend={() => finishTrail(trail)} />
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
    mix-blend-mode: color-dodge;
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
    stroke: #8a6038;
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

  .trail-light {
    --radius: 86px;

    position: absolute;
    offset-anchor: center;
    aspect-ratio: 1;
    inline-size: calc(2 * var(--radius));
    inset: 0 auto auto 0;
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

  /* Two half-turns make the inner SVG travel back along the same path, keeping its contours fixed. */
  .trail-light,
  .trail-light svg {
    offset-path: var(--route);
    offset-rotate: 180deg;
    animation: follow-trail var(--duration-trail) linear both;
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
    offset-distance: 50%;
    fill: var(--background);
    stroke-width: 1;
  }

  .index-contour {
    stroke-width: 2.5;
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

    .finished {
      animation: fade-trail 4s linear var(--hold) forwards;
    }

    .reveal {
      /* Advance the mask at 15 Hz without animating styles on the surrounding SVG group. */
      stroke-dasharray: 1 2;
      animation: draw-trail var(--duration-trail) steps(var(--steps-trail));
    }
  }

  .trails :is(.trail-light, .trail-light svg, .finished, .reveal) {
    animation-play-state: var(--play-state);
  }

  @keyframes follow-trail {
    to {
      offset-distance: 100%;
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
