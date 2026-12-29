import { clamp } from "#lib/helpers.ts";

type Point = { x: number; y: number };
type TerrainSample = Point & { id: number; height: number };
type ContourPoint = { position: string; first?: ContourPoint; second?: ContourPoint; visited: boolean };
export type Trail = { id: number; vertical: boolean; d: string; easing: string };
export type Terrain = { contours: { regular: string; index: string }; openingTrail: Trail };

export const mapWidth = 1600;
export const mapHeight = 1000;
const overshoot = 80;

function trailEasing(random: () => number) {
  // Coast to a stop, rest for 8-12% of the trip, then pick up speed again.
  const halfRest = 4 + random() * 2;
  const arrive = 50 - halfRest;
  const leave = 50 + halfRest;
  return `linear(0, 0.478 ${arrive - 4}%, 0.488, 0.495, 0.499,
    0.5 ${arrive}% ${leave}%, 0.501, 0.505, 0.512, 0.522 ${leave + 4}%, 1)`;
}

function coordinates(x: number, y: number) {
  return `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`;
}

function curve(points: Point[]) {
  // Shared tangents keep the route flowing through each bend.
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
  const spacing = 20;
  const margin = 40;
  const columns = Math.ceil((mapWidth + 2 * margin) / spacing);
  const rows = Math.ceil((mapHeight + 2 * margin) / spacing);
  const sampleCount = (columns + 1) * (rows + 1);
  const interval = 0.065;
  const levels = Array.from({ length: 23 }, () => new Map<number, ContourPoint>());

  // Each strip needs just two rows. Keep IDs unique across the map as we reuse the samples.
  const makeRow = () => Array.from({ length: columns + 1 }, (_, column) => ({ x: column * spacing - margin, y: 0, id: 0, height: 0 }));
  let top = makeRow();
  let bottom = makeRow();
  let id = 0;
  for (let row = 0; row <= rows; row++) {
    const y = row * spacing - margin;
    for (const point of bottom) {
      point.id = id++;
      point.y = y;
      point.height = elevation(point.x, y);
    }

    if (row > 0) {
      for (let i = 0; i < columns; i++) {
        // Triangles give each elevation an unambiguous crossing, including at saddles.
        addSegments(top[i], top[i + 1], bottom[i + 1]);
        addSegments(top[i], bottom[i + 1], bottom[i]);
      }
    }
    [top, bottom] = [bottom, top];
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
      addNeighbor(start, end);
      addNeighbor(end, start);
    }
  }

  // A mesh edge belongs to at most two triangles, one on each side.
  function addNeighbor(point: ContourPoint, neighbor: ContourPoint) {
    if (point.first) point.second = neighbor;
    else point.first = neighbor;
  }

  function crossing(start: TerrainSample, end: TerrainSample, height: number, points: Map<number, ContourPoint>) {
    const startAbove = start.height > height;
    const endAbove = end.height > height;
    if (startAbove === endAbove) return;

    // Both triangles at a mesh edge share the same crossing, even when rounded coordinates coincide.
    const edge = Math.min(start.id, end.id) * sampleCount + Math.max(start.id, end.id);
    let point = points.get(edge);
    if (!point) {
      const t = (height - start.height) / (end.height - start.height);
      const position = coordinates(start.x + (end.x - start.x) * t, start.y + (end.y - start.y) * t);
      point = { position, first: undefined, second: undefined, visited: false };
      points.set(edge, point);
    }
    return point;
  }
}

function traceContours(points: Map<number, ContourPoint>) {
  let d = "";
  // Trace open lines from their endpoints, then close the remaining loops.
  for (const point of points.values()) {
    if (!point.visited && !point.second) trace(point);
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
      const next: ContourPoint | undefined = point.first === previous ? point.second : point.first;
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

export function* createTerrain(random = Math.random) {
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
    let height = 0;
    for (const hill of hills) {
      const dx = (warpedX - hill.x) / hill.width;
      const dy = (warpedY - hill.y) / hill.height;
      height += hill.rise * Math.exp(-(dx * dx + dy * dy));
    }
    return height;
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
    id: 0,
    vertical: false,
    d: curve([
      { x: -overshoot, y: mountain.y + 130 },
      { x: mountain.x - 400, y: mountain.y + 170 },
      ...circuit,
      { x: mountain.x + 450, y: mountain.y + 270 },
      { x: mapWidth + overshoot, y: mountain.y + 150 },
    ]),
    easing: trailEasing(random),
  };
  return { contours, openingTrail };
}

export function createTrail(id: number, random = Math.random): Trail {
  const vertical = random() < 0.1;
  const length = vertical ? mapHeight : mapWidth;
  const breadth = vertical ? mapWidth : mapHeight;
  const reverse = random() < 0.5;
  const center = breadth * (0.15 + random() * 0.7);
  const phase = random() * Math.PI * 2;
  const points = Array.from({ length: 11 }, (_, i) => {
    const along = -overshoot + (i * (length + 2 * overshoot)) / 10;
    const across = center + Math.sin(i * 0.7 + phase) * breadth * 0.12 + (random() - 0.5) * 65;
    const position = reverse ? length - along : along;
    return vertical ? { x: across, y: position } : { x: position, y: across };
  });
  return { id, vertical, d: curve(points), easing: trailEasing(random) };
}
