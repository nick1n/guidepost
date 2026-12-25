import { glob, readFile, writeFile } from "node:fs/promises";

export function minifyJson(source: string) {
  return JSON.stringify(JSON.parse(source));
}

if (import.meta.main) {
  // SvelteKit preview serves its client output directly. Both copies must match the worker's integrity hashes.
  for await (const file of glob(["build/**/*.json", ".svelte-kit/output/client/kdm/**/*.json"])) {
    const source = await readFile(file, "utf8");
    const minified = minifyJson(source);
    if (minified !== source) await writeFile(file, minified, "utf8");
  }
}
