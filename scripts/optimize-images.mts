import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { initSync, optimise } from "@jsquash/oxipng/codec/pkg/squoosh_oxipng.js";
import { PNG } from "pngjs";

// The palette and transparency representation may change along with the image data.
function metadata(png: Buffer) {
  const chunks: Buffer[] = [];
  for (let offset = 8; offset < png.length;) {
    const end = offset + 12 + png.readUInt32BE(offset);
    const type = png.toString("ascii", offset + 4, offset + 8);
    if (type === "acTL") throw new Error("Animated PNGs require frame-by-frame verification");
    if (!["IHDR", "PLTE", "tRNS", "IDAT", "IEND"].includes(type)) chunks.push(png.subarray(offset, end));
    offset = end;
  }
  return Buffer.concat(chunks);
}

function compress(source: Buffer) {
  const original = PNG.sync.read(source);
  if (original.depth > 8) throw new Error("16-bit PNGs require full-depth verification");
  const ancillary = metadata(source);
  let best = source;
  // Try color-key transparency for RGBA, falling back if even invisible samples differ.
  const hasTransparentPixels = original.colorType === 6 && original.data.some((value, i) => i % 4 === 3 && value === 0);
  for (const optimizeAlpha of hasTransparentPixels ? [true, false] : [false]) {
    const candidate = Buffer.from(optimise(source, 3, false, optimizeAlpha));
    if (candidate.length >= best.length || !metadata(candidate).equals(ancillary)) continue;
    const decoded = PNG.sync.read(candidate);
    if (decoded.width === original.width && decoded.height === original.height && decoded.data.equals(original.data)) {
      best = candidate;
    }
  }
  return best;
}

const { values, positionals } = parseArgs({
  options: { changed: { type: "boolean" }, check: { type: "boolean" } },
  allowPositionals: true,
});
const files = new Set(positionals);
if (values.changed) {
  for (const args of [
    ["diff", "HEAD", "--name-only", "--diff-filter=ACMR"],
    ["ls-files", "--others", "--exclude-standard"],
  ]) {
    const paths = execFileSync("git", [...args, "-z", "--", ":(icase)*.png"], { encoding: "utf8" });
    for (const path of paths.split("\0")) if (path) files.add(path);
  }
}
if (!files.size && !values.changed) throw new Error("Usage: pnpm images:optimize [--check] <files... | --changed>");
const wasm = import.meta.resolve("@jsquash/oxipng/codec/pkg/squoosh_oxipng_bg.wasm");
initSync(await readFile(new URL(wasm)));
for (const file of files) {
  const source = await readFile(file);
  const result = compress(source);
  const savings = source.length - result.length;
  console.log(`${file}: ${source.length} -> ${result.length} bytes (${values.check ? "available" : "saved"} ${savings})`);
  if (!savings) continue;
  if (values.check) process.exitCode = 1;
  else {
    const temporary = file + "." + randomUUID() + ".tmp";
    try {
      await writeFile(temporary, result, { flag: "wx" });
      await rename(temporary, file);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}
