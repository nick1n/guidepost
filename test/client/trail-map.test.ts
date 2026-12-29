import { describe, expect, it } from "vitest";
import { createTerrain, createTrail, mapHeight, mapWidth } from "#lib/components/trail-map.ts";

function endpoints(line: string) {
  const points = line.split(" ");
  return [points[0], points[points.length - 1]].map((point) => point.split(",").map(Number));
}

describe("landing page trails", () => {
  it.each([0, 0.5, 0.99])("keeps open contour ends outside the map at variation %s", (variation) => {
    const terrain = createTerrain(() => variation);
    let step = terrain.next();
    while (!step.done) step = terrain.next();

    for (const path of Object.values(step.value.contours)) {
      expect(path).toContain("Z");
      const open = path
        .split("M")
        .slice(1)
        .filter((line) => !line.endsWith("Z"));
      expect(open.length).toBeGreaterThan(0);
      for (const line of open) {
        for (const [x, y] of endpoints(line)) {
          expect(x < 0 || x > mapWidth || y < 0 || y > mapHeight).toBe(true);
        }
      }
    }
  });

  it.each([
    { vertical: false, reverse: false },
    { vertical: false, reverse: true },
    { vertical: true, reverse: false },
    { vertical: true, reverse: true },
  ])("crosses the entire map (vertical $vertical, reverse $reverse)", ({ vertical, reverse }) => {
    const rolls = [vertical ? 0 : 0.5, reverse ? 0 : 0.5];
    const trail = createTrail(1, { random: () => rolls.shift() ?? 0.75 });
    expect(trail.vertical).toBe(vertical);
    const [start, end] = endpoints(trail.d.slice(1)).map(([x, y]) => (vertical ? y : x));
    expect(reverse ? end : start).toBeLessThan(0);
    expect(reverse ? start : end).toBeGreaterThan(vertical ? mapHeight : mapWidth);
  });

  it.each([
    { roll: 0, distance: 30 },
    { roll: 0.5, distance: 50 },
    { roll: 0.99, distance: 69.6 },
  ])("divides travel time in proportion to a stop at $distance%", ({ roll, distance }) => {
    const trail = createTrail(1, { random: () => roll });
    expect(parseFloat(trail.stop)).toBeCloseTo(distance);
    const halfRest = 0.04 + roll * 0.02;
    const before = trail.restCenter - halfRest;
    const after = 1 - trail.restCenter - halfRest;
    expect(before / (before + after)).toBeCloseTo(distance / 100, 6);
  });

  it("keeps 60% of trails solo, pairs 30% and splits the remaining 10% evenly", () => {
    const encounters = Array.from({ length: 30 }, (_, i) => createTrail(i + 1, { random: () => (i + 0.5) / 30 }).encounter);
    expect(encounters.filter((kind) => kind === undefined)).toHaveLength(18);
    expect(encounters.filter((kind) => kind === "companions")).toHaveLength(9);
    expect(encounters.filter((kind) => kind && kind !== "companions").sort()).toEqual(["blue", "detour", "falter"]);
  });

  it("cycles through every encounter in preview even when a normal trail would be quiet", () => {
    const options = { random: () => 0.75, preview: true };
    const sequence = Array.from({ length: 5 }, (_, i) => createTrail(i + 1, options).encounter);
    expect(sequence).toEqual(["companions", "blue", "detour", "falter", "companions"]);
  });

  it("takes the same mountain pass in either direction and doubles back around the peak", () => {
    const pass = (reverse: boolean) => {
      const rolls = [0, reverse ? 0 : 0.5, 0.35];
      return createTrail(1, { random: () => rolls.shift() ?? 0.5 });
    };
    const east = pass(false);
    const west = pass(true);
    expect(east.vertical).toBe(false);
    const [start, end] = endpoints(east.d.slice(1));
    expect(start[0]).toBeLessThan(0);
    expect(end[0]).toBeGreaterThan(mapWidth);
    expect(endpoints(west.d.slice(1))).toEqual([end, start]);
    const bends = east.d
      .split(" C")
      .slice(1)
      .map((segment) => endpoints(segment)[1][0]);
    expect(bends.some((x, i) => i > 0 && x < bends[i - 1])).toBe(true);
  });
});
