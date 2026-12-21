import { glob, readFile, writeFile } from "node:fs/promises";

for await (const file of glob("build/**/*.json")) {
  const source = await readFile(file, "utf8");
  const minified = JSON.stringify(JSON.parse(source));
  if (minified !== source) await writeFile(file, minified, "utf8");
}
