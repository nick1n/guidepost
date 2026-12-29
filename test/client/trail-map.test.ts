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
    const trail = createTrail(1, () => rolls.shift() ?? 0.5);
    expect(trail.vertical).toBe(vertical);
    const [start, end] = endpoints(trail.d.slice(1)).map(([x, y]) => (vertical ? y : x));
    expect(reverse ? end : start).toBeLessThan(0);
    expect(reverse ? start : end).toBeGreaterThan(vertical ? mapHeight : mapWidth);
  });
});
