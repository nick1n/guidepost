import { readOptional } from "#scripts/read-optional.mts";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import Ajv2020 from "ajv/dist/2020.js";
import standaloneCode from "ajv/dist/standalone/index.js";
import { build } from "vite";
import { compileFromFile } from "json-schema-to-typescript";
import { format, resolveConfig } from "prettier";
import { Schema } from "effect";
import { WorkbookMapSchema } from "#lib/types/workbook.ts";
import { editionGameplay } from "#lib/kdm-data.ts";
import { huntExpansions } from "#lib/kdm/hunt-cards/expansions.ts";
import type { TrackPacks } from "#lib/types/gen/kdm-track-packs.js";
import type { TrackCards } from "#lib/types/gen/kdm-track-cards.js";
import type { Catalog } from "#lib/types/index.ts";

export const schemaPath = fileURLToPath(import.meta.resolve("#static/kdm/catalog/data.schema.json"));
export const catalogPath = fileURLToPath(import.meta.resolve("#static/kdm/catalog/data.json"));
export const gameplaySchemaPath = fileURLToPath(import.meta.resolve("#static/kdm/data/schema.json"));
const gameplayTypesPath = fileURLToPath(new URL("../src/lib/types/gen/kdm-gameplay.d.ts", import.meta.url));
export const trackSources = ["cards", "decks", "packs", "sheet-layout"].map((name) => {
  const source = `src/lib/kdm/tracks/data/${name}.schema.json`;
  return {
    name,
    source,
    schema: fileURLToPath(new URL("../" + source, import.meta.url)),
    data: fileURLToPath(new URL(`../src/lib/kdm/tracks/data/${name}.json`, import.meta.url)),
    types: fileURLToPath(new URL(`../src/lib/types/gen/kdm-track-${name}.d.ts`, import.meta.url)),
  };
});
const workbookSchemaPath = fileURLToPath(import.meta.resolve("#static/kdm/catalog/workbook-map.schema.json"));
const outputPath = fileURLToPath(new URL("../src/lib/types/gen/kdm-data.d.ts", import.meta.url));
const corePath = fileURLToPath(new URL("../src/lib/gen/core-editions.json", import.meta.url));

export const validatorPath = fileURLToPath(new URL("../src/lib/gen/catalog-validator.js", import.meta.url));
const validatorTypesPath = validatorPath.replace(/\.js$/, ".d.ts");
const catalogSchemaSource = "static/kdm/catalog/data.schema.json";

function generatedBanner(source: string, command: "generate" | "generate:types") {
  return `/* Generated from ${source}. Do not edit. Run pnpm ${command} to regenerate. */`;
}

export async function renderCatalogValidator(schema: object) {
  const ajv = new Ajv2020({ strict: false, allErrors: true, loopEnum: 32, code: { source: true } });
  const source = standaloneCode(ajv, ajv.compile(schema));
  const directory = await mkdtemp(join(tmpdir(), "catalog-validator-"));
  try {
    const entry = join(directory, "catalog-validator.cjs");
    await writeFile(entry, source);
    // Bundle standalone's CommonJS runtime helpers, never the Ajv compiler.
    const result = await build({
      configFile: false,
      logLevel: "silent",
      resolve: { alias: { ajv: dirname(fileURLToPath(import.meta.resolve("ajv/package.json"))) } },
      build: { write: false, minify: true, lib: { entry, formats: ["es"] }, rolldownOptions: { output: { comments: false } } },
    });
    const outputs = Array.isArray(result) ? result : [result];
    const chunks = outputs.flatMap((output) => ("output" in output ? output.output : []));
    if (chunks.length !== 1 || chunks[0].type !== "chunk" || chunks[0].imports.length || chunks[0].dynamicImports.length) {
      throw new Error("Catalog validator must be one self-contained browser module.");
    }
    return await format("// @ts-nocheck\n" + generatedBanner(catalogSchemaSource, "generate") + "\n" + chunks[0].code, {
      ...(await resolveConfig(validatorPath)),
      parser: "babel",
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function writeChanged(path: string, output: string) {
  const previous = await readOptional(path);
  if (previous === output) return false;
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, output);
  return true;
}

async function generateCatalogValidator() {
  const schema = JSON.parse(await readFile(schemaPath, "utf8"));
  const output = await renderCatalogValidator(schema);
  return writeChanged(validatorPath, output);
}

async function generateCatalogValidatorTypes() {
  const types = await format(
    generatedBanner(catalogSchemaSource, "generate:types") +
      '\nimport type { Catalog } from "#lib/types/index.ts";\nimport type { ValidateFunction } from "ajv";\ndeclare const validate: ValidateFunction<Catalog>;\nexport default validate;\n',
    {
      ...(await resolveConfig(validatorTypesPath)),
      parser: "typescript",
    },
  );
  return writeChanged(validatorTypesPath, types);
}

export async function generateCatalogLookups() {
  const catalog: Catalog = JSON.parse(await readFile(catalogPath, "utf8"));
  const coreChanged = await generateCoreEditions(catalog);
  const huntChanged = await generateHuntNames(catalog);
  return coreChanged || huntChanged;
}

async function generateCoreEditions(catalog: Catalog) {
  const core = catalog.content.core;
  if (!core) throw new Error("The catalog must contain the core game for Quick Start.");
  const editions = (core.editions ?? [])
    .filter((edition) => edition.id !== "resin" && editionGameplay(core, edition))
    .map(({ id, label }) => ({ id, label }));
  if (!editions.length) throw new Error("The core game must have playable editions for Quick Start.");
  const output = await format(JSON.stringify(editions), {
    ...(await resolveConfig(corePath)),
    parser: "json",
  });
  return writeChanged(corePath, output);
}

async function generateHuntNames(catalog: Catalog) {
  const path = fileURLToPath(new URL("../src/lib/gen/hunt-names.json", import.meta.url));
  const readTrackData = async (name: string) =>
    JSON.parse(await readFile(trackSources.find((source) => source.name === name)!.data, "utf8"));
  const { cards }: TrackCards = await readTrackData("cards");
  const { pillars, promos }: TrackPacks = await readTrackData("packs");
  const expansions = [
    ...new Set(
      cards.flatMap((card) => [
        ...(card.pack === 2 && card.expansion ? [card.expansion] : []),
        ...(card.requires ?? []).filter((id) => id.startsWith("expansion-")),
      ]),
    ),
  ].sort();
  const ids = new Set([
    ...Object.values(huntExpansions).map(({ item }) => item),
    ...[...pillars, ...promos].flatMap((option) => option.items ?? []),
    ...expansions,
  ]);
  const names = Object.fromEntries(
    [...ids].sort().map((id) => {
      const item = catalog.content[id] ?? catalog.homebrew[id];
      if (!item) throw new Error(`Unknown hunt catalog item: ${id}`);
      return [id, item.name];
    }),
  );
  return writeChanged(path, await format(JSON.stringify({ names, expansions }), { ...(await resolveConfig(path)), parser: "json" }));
}

async function generateWorkbookSchema() {
  const document = Schema.toJsonSchemaDocument(WorkbookMapSchema, { onExcessProperty: "error" });
  const output = await format(
    JSON.stringify({ $schema: "https://json-schema.org/draft/2020-12/schema", ...document.schema, $defs: document.definitions }),
    {
      ...(await resolveConfig(workbookSchemaPath)),
      parser: "json",
    },
  );
  return writeChanged(workbookSchemaPath, output);
}

async function generateSchemaTypes(schema: string, outputPath: string, source: string) {
  const output = await compileFromFile(schema, {
    // The schemas check array cardinality; consumers work with ordinary arrays.
    ignoreMinAndMaxItems: true,
    style: (await resolveConfig(outputPath)) ?? {},
    bannerComment: generatedBanner(source, "generate:types"),
  });
  return writeChanged(outputPath, output);
}

async function validateTrackData() {
  const ajv = new Ajv2020({ allErrors: true });
  for (const { source, schema } of trackSources) {
    const definition = JSON.parse(await readFile(schema, "utf8"));
    ajv.addSchema(definition, source);
  }
  for (const { name, source, data } of trackSources) {
    const values = JSON.parse(await readFile(data, "utf8"));
    if (!ajv.validate(source, values)) throw new Error(`Track ${name}: ${ajv.errorsText()}`);
  }
}

export async function generateTypes() {
  const validatorTypesChanged = await generateCatalogValidatorTypes();
  const catalogTypesChanged = await generateSchemaTypes(schemaPath, outputPath, catalogSchemaSource);
  const gameplayTypesChanged = await generateSchemaTypes(gameplaySchemaPath, gameplayTypesPath, "static/kdm/data/schema.json");
  let trackTypesChanged = false;
  for (const { schema, types, source } of trackSources) {
    if (await generateSchemaTypes(schema, types, source)) trackTypesChanged = true;
  }
  return validatorTypesChanged || catalogTypesChanged || gameplayTypesChanged || trackTypesChanged;
}

export async function generate() {
  await validateTrackData();
  const typesChanged = await generateTypes();
  const validatorChanged = await generateCatalogValidator();
  const workbookChanged = await generateWorkbookSchema();
  const lookupsChanged = await generateCatalogLookups();
  return typesChanged || validatorChanged || workbookChanged || lookupsChanged;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--types-only")) await generateTypes();
  else await generate();
}
