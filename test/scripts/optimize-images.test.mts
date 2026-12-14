import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";
import { expect, it } from "vitest";

function optimize(...args: string[]) {
  return spawnSync(process.execPath, ["scripts/optimize-images.mts", ...args], { encoding: "utf8" });
}

it("shrinks finished PNGs without changing pixels, transparency or gamma and keeps smaller inputs", async ({ onTestFinished }) => {
  const folder = await mkdtemp(join(tmpdir(), "guidepost-png-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const file = join(folder, "test image.png");
  const image = new PNG({ width: 64, height: 64 });
  image.gamma = 0.45455;
  image.data.fill(255);
  image.data.set([0, 0, 0, 0, 0, 0, 0, 255, 42, 24, 12, 128]);
  const source = PNG.sync.write(image, { deflateLevel: 0 });
  await writeFile(file, source);
  expect(optimize("--check", file).status).toBeGreaterThan(0);
  expect((await readFile(file)).equals(source)).toBe(true);
  expect(optimize(file).status).toBe(0);
  const result = await readFile(file);
  expect(result.length).toBeLessThan(source.length);
  const decoded = PNG.sync.read(result);
  expect(decoded.data.equals(image.data)).toBe(true);
  expect(decoded.gamma).toBe(PNG.sync.read(source).gamma);
  expect(optimize("--check", file).status).toBe(0);
  expect(optimize(file).status).toBe(0);
  expect((await readFile(file)).equals(result)).toBe(true);
});

const fullDepthImage = new PNG({ width: 1, height: 1 });
fullDepthImage.data = Buffer.alloc(8);

it.for([
  ["malformed input", Buffer.from("invalid PNG", "utf8")],
  ["16-bit PNG", PNG.sync.write(fullDepthImage, { bitDepth: 16 })],
] as const)("rejects %s and preserves its bytes", async ([, source], { onTestFinished }) => {
  const folder = await mkdtemp(join(tmpdir(), "guidepost-png-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const file = join(folder, "input.png");
  await writeFile(file, source);

  expect(optimize(file).status).toBeGreaterThan(0);
  expect((await readFile(file)).equals(source)).toBe(true);
});
