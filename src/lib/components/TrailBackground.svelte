<script module lang="ts">
  import { clamp } from "#lib/helpers.ts";

  type Point = { x: number; y: number };
  type TerrainSample = Point & { id: number; height: number };
  type ContourPoint = { position: string; neighbors: ContourPoint[]; visited: boolean };
  type Trail = { id: number; d: string; marker: string };
  type Terrain = { contours: { regular: string; index: string }; openingTrail: Omit<Trail, "id"> };

  const maxTrails = 7;
  const drawDuration = 22000;
  const drawSteps = 330;

  function coordinates(x: number, y: number) {
    return `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`;
  }

  function curve(points: Point[]) {
    const at = (index: number) => points[clamp(0, index, points.length - 1)];
    let d = `M${coordinates(points[0].x, points[0].y)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const previous = at(i - 1);
      const start = at(i);
      const end = at(i + 1);
      const next = at(i + 2);
      d += ` C${coordinates(start.x + (end.x - previous.x) / 6, start.y + (end.y - previous.y) / 6)}`;
      d += ` ${coordinates(end.x - (next.x - start.x) / 6, end.y - (next.y - start.y) / 6)} ${coordinates(end.x, end.y)}`;
    }
    return d;
  }

  function* createContours(elevation: (x: number, y: number) => number) {
    const columns = 84;
    const rows = 54;
    const stride = columns + 1;
    const interval = 0.065;
    const levels = Array.from({ length: 23 }, () => new Map<number, ContourPoint>());
    const samples: TerrainSample[] = [];
    for (let row = 0; row <= rows; row++) {
      const y = row * 20 - 40;
      for (let column = 0; column <= columns; column++) {
        const x = column * 20 - 40;
        samples.push({ id: samples.length, x, y, height: elevation(x, y) });
      }
      yield;
    }

    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const i = row * stride + column;
        const [a, b, c, d] = [samples[i], samples[i + 1], samples[i + stride + 1], samples[i + stride]];
        // Triangles give each elevation an unambiguous crossing, including at saddles.
        addSegments(a, b, c);
        addSegments(a, c, d);
      }
      yield;
    }
    const contours = { regular: "", index: "" };
    for (const [i, points] of levels.entries()) {
      contours[(i + 1) % 5 === 0 ? "index" : "regular"] += traceContours(points);
      yield;
    }
    return contours;

    function addSegments(a: TerrainSample, b: TerrainSample, c: TerrainSample) {
      const first = Math.max(1, Math.floor(Math.min(a.height, b.height, c.height) / interval) + 1);
      const last = Math.min(levels.length, Math.floor(Math.max(a.height, b.height, c.height) / interval));
      for (let level = first; level <= last; level++) {
        const height = level * interval;
        const points = levels[level - 1];
        const ab = crossing(a, b, height, points);
        const bc = crossing(b, c, height, points);
        const ca = crossing(c, a, height, points);
        const start = ab ?? bc;
        const end = ca ?? bc;
        if (!start || !end) continue;
        start.neighbors.push(end);
        end.neighbors.push(start);
      }
    }

    function crossing(start: TerrainSample, end: TerrainSample, height: number, points: Map<number, ContourPoint>) {
      if (start.height > height === end.height > height) return;
      // Both triangles at a mesh edge share the same crossing, even when rounded coordinates coincide.
      const edge = Math.min(start.id, end.id) * samples.length + Math.max(start.id, end.id);
      let point = points.get(edge);
      if (!point) {
        const t = (height - start.height) / (end.height - start.height);
        const position = coordinates(start.x + (end.x - start.x) * t, start.y + (end.y - start.y) * t);
        point = { position, neighbors: [], visited: false };
        points.set(edge, point);
      }
      return point;
    }
  }

  function traceContours(points: Map<number, ContourPoint>) {
    let d = "";
    // Trace open lines from their endpoints, then close the remaining loops.
    for (const point of points.values()) {
      if (!point.visited && point.neighbors.length === 1) trace(point);
    }
    for (const point of points.values()) {
      if (!point.visited) trace(point);
    }
    return d;

    function trace(start: ContourPoint) {
      // Additional coordinate pairs after M draw straight lines.
      d += `M${start.position}`;
      let previous: ContourPoint | undefined;
      let point: ContourPoint | undefined = start;
      while (point) {
        point.visited = true;
        const [first, second]: ContourPoint[] = point.neighbors;
        const next: ContourPoint | undefined = first === previous ? second : first;
        if (next === start) {
          d += "Z";
          return;
        }
        if (next) d += ` ${next.position}`;
        previous = point;
        point = next;
      }
    }
  }

  function* createTerrain(random = Math.random) {
    const mountain = { x: 480 + random() * 440, y: 400 + random() * 100, width: 180, height: 145 };
    const hills = [
      { ...mountain, rise: 1.3 },
      { x: 160, y: 120, width: 340, height: 220, rise: 1.1 },
      { x: 1100, y: 40, width: 420, height: 180, rise: 1.2 },
      { x: 1380, y: 670, width: 260, height: 390, rise: 1.4 },
      { x: 670, y: 1030, width: 460, height: 240, rise: 1.2 },
      { x: 80, y: 700, width: 190, height: 300, rise: 0.9 },
    ];
    const phase = random() * Math.PI * 2;
    const contours = yield* createContours((x, y) => {
      // Broad bends and finer relief warp every elevation together, preserving natural nesting.
      const warpedX = x + 55 * Math.sin(y / 170 + phase) + 22 * Math.sin((x + y) / 45);
      const warpedY = y + 45 * Math.sin(x / 210 - phase) + 18 * Math.cos((x - y) / 38);
      return hills.reduce((height, hill) => {
        const dx = (warpedX - hill.x) / hill.width;
        const dy = (warpedY - hill.y) / hill.height;
        return height + hill.rise * Math.exp(-(dx * dx + dy * dy));
      }, 0);
    });

    // An expanding loop leaves room between the approach and departure paths.
    const circuit = Array.from({ length: 25 }, (_, i) => {
      const progress = i / 24;
      const angle = Math.PI / 2 - progress * Math.PI * 2;
      return {
        x: mountain.x + Math.cos(angle) * (mountain.width + 65 + progress * 70),
        y: mountain.y + Math.sin(angle) * (mountain.height + 65 + progress * 70),
      };
    });
    const openingTrail = {
      d: curve([
        { x: -80, y: mountain.y + 130 },
        { x: mountain.x - 400, y: mountain.y + 170 },
        ...circuit,
        { x: mountain.x + 450, y: mountain.y + 270 },
        { x: 1680, y: mountain.y + 150 },
      ]),
      marker: coordinates(circuit[12].x, circuit[12].y),
    };
    return { contours, openingTrail };
  }

  function measureMarker(node: SVGGElement, marker: string) {
    const path = node.querySelector("mask path") as SVGPathElement;
    const prefix = path.cloneNode() as SVGPathElement;
    const d = path.getAttribute("d")!;
    const markerIndex = d.indexOf(`${marker} C`);
    prefix.setAttribute("d", markerIndex < 0 ? d : d.slice(0, markerIndex + marker.length));
    const markerAt = prefix.getTotalLength() / path.getTotalLength();
    node.style.setProperty("--marker-delay", `${(Math.ceil(markerAt * drawSteps) / drawSteps) * drawDuration}ms`);
  }

  function createTrail(id: number): Trail {
    const vertical = Math.random() < 0.1;
    const length = vertical ? 1000 : 1600;
    const breadth = vertical ? 1600 : 1000;
    const reverse = Math.random() < 0.5;
    const point = (along: number, across: number) => {
      const position = reverse ? length - along : along;
      return vertical ? coordinates(across, position) : coordinates(position, across);
    };
    const center = breadth * (0.15 + Math.random() * 0.7);
    const phase = Math.random() * Math.PI * 2;
    const points = Array.from({ length: 11 }, (_, i) => ({
      along: -80 + (i * (length + 160)) / 10,
      across: center + Math.sin(i * 0.7 + phase) * breadth * 0.12 + (Math.random() - 0.5) * 65,
    }));
    let d = `M${point(points[0].along, points[0].across)}`;

    // Shared tangents keep the route flowing through each bend like a map contour.
    for (let i = 0; i < points.length - 1; i++) {
      const previous = points[Math.max(0, i - 1)];
      const start = points[i];
      const end = points[i + 1];
      const next = points[Math.min(points.length - 1, i + 2)];
      d += ` C${point(start.along + (end.along - previous.along) / 6, start.across + (end.across - previous.across) / 6)}`;
      d += ` ${point(end.along - (next.along - start.along) / 6, end.across - (next.across - start.across) / 6)}`;
      d += ` ${point(end.along, end.across)}`;
    }

    const midpoint = points[Math.floor(points.length / 2)];
    return { id, d, marker: point(midpoint.along, midpoint.across) };
  }
</script>

<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";

  const maskId = $props.id();
  let terrain = $state.raw<Terrain>();
  let trails = $state.raw<Trail[]>([]);
  let nextId = $state(0);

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

  // Restart the external timer when the system motion preference changes.
  $effect(() => {
    const currentTerrain = terrain;
    const reducedMotion = prefersReducedMotion.current;
    if (!currentTerrain) return;

    return untrack(() => {
      let timer: Timeout;
      trails = [
        { id: ++nextId, ...currentTerrain.openingTrail },
        ...Array.from({ length: reducedMotion ? maxTrails - 1 : 0 }, () => createTrail(++nextId)),
      ];
      if (!reducedMotion) {
        timer = setTimeout(function addTrail() {
          if (!document.hidden) trails = [...trails.slice(1 - maxTrails), createTrail(++nextId)];
          timer = setTimeout(addTrail, 14000);
        }, drawDuration);
      }
      return () => clearTimeout(timer);
    });
  });
</script>

{#if terrain}
  <div class="map" aria-hidden="true">
    <svg class="terrain" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" focusable="false">
      <path d={terrain.contours.regular} class="contour" />
      <path d={terrain.contours.index} class="contour index-contour" />
    </svg>
    <svg
      viewBox="0 0 1600 1000"
      preserveAspectRatio="xMidYMid slice"
      focusable="false"
      style:--duration-trail={`${drawDuration}ms`}
      style:--steps-trail={drawSteps}
    >
      {#each trails as trail (trail.id)}
        {const trailMask = $derived(`${maskId}-${trail.id}`)}
        <g
          {@attach (node: SVGGElement) => {
            if (!prefersReducedMotion.current) measureMarker(node, trail.marker);
          }}
          out:fade={{ duration: prefersReducedMotion.current ? 0 : 4000 }}
        >
          <defs>
            <mask id={trailMask} maskUnits="userSpaceOnUse" x="-100" y="-100" width="1800" height="1200">
              <path class="reveal" d={trail.d} pathLength="1" />
            </mask>
          </defs>
          <path d={trail.d} stroke-dasharray="5 12" stroke-dashoffset="0" mask={`url(#${trailMask})`} />
          <circle class="marker" transform={`translate(${trail.marker})`} r="3" stroke-dasharray="none" />
        </g>
      {/each}
    </svg>
  </div>
{/if}

<style>
  .map {
    position: absolute;
    inset: 0;
    mix-blend-mode: color-dodge;
    opacity: 0.1;
  }

  svg {
    --color-trail: #8a6038;

    position: absolute;
    inline-size: 100%;
    block-size: 100%;
    inset: 0;
    fill: none;
    stroke: var(--color-trail);
    stroke-linecap: round;
    stroke-width: 1.5;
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

  .reveal {
    stroke: white;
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

    .terrain {
      /* Keep the static contours cached while the trail masks repaint. */
      will-change: transform;
    }

    .reveal {
      /* Advance the mask at 15 Hz without animating styles on the surrounding SVG group. */
      stroke-dasharray: 1 2;
      animation: draw-trail var(--duration-trail) steps(var(--steps-trail));
    }

    .marker {
      animation: reveal-marker 0s var(--marker-delay, var(--duration-trail)) both;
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

  @keyframes reveal-marker {
    from {
      opacity: 0;
    }
  }
</style>
