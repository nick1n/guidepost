import { glob, readFile, writeFile } from "node:fs/promises";

// SvelteKit preview serves its client output directly. Both copies must match the worker's integrity hashes.
for await (const file of glob(["build/**/*.json", ".svelte-kit/output/client/kdm/**/*.json"])) {
  const source = await readFile(file, "utf8");
  const minified = JSON.stringify(JSON.parse(source));
  if (minified !== source) await writeFile(file, minified, "utf8");
}
