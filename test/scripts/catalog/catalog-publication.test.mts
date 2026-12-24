import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";
import { resolveConfig } from "prettier";
import { afterEach, expect, it, vi } from "vitest";
import { publishFiles, PublicationError } from "#scripts/catalog/publication.mts";
import { applyReview, reviewPath, type Review } from "#scripts/catalog/review/apply.mts";
import { reviewFingerprint } from "#scripts/catalog/review/publication.mts";
import { generateShopListings } from "#scripts/catalog/commands/generate-shop-listings.mts";
import { refreshAvailability } from "#scripts/catalog/commands/refresh-catalog-availability.mts";
import { writeWorkbookMap } from "#scripts/catalog/workbook/map.mts";
import { fillEditions } from "#scripts/catalog/commands/fill-catalog-editions.mts";
import { catalogCache, catalogTemp, catalogData } from "#scripts/catalog/paths.mts";
import { loadTags } from "#scripts/catalog/tags.mts";

// Faults and preparation races use internal dependencies; callers still use the real filesystem.
vi.mock("node:fs/promises", async (original) => {
  const actual = await original<typeof import("node:fs/promises")>();
  return { ...actual, rename: vi.fn(actual.rename) };
});
vi.mock("prettier", async (original) => {
  const actual = await original<typeof import("prettier")>();
  return { ...actual, resolveConfig: vi.fn(actual.resolveConfig) };
});

const actualFs = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
const actualPrettier = await vi.importActual<typeof import("prettier")>("prettier");
const roots: string[] = [];

afterEach(async () => {
  vi.mocked(rename).mockReset().mockImplementation(actualFs.rename);
  vi.mocked(resolveConfig).mockReset().mockImplementation(actualPrettier.resolveConfig);
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "catalog-publication-"));
  roots.push(root);
  return { root, path: join(root, "data.json") };
}

async function temporaryFiles(root: string): Promise<string[]> {
  const entries = await readdir(root, { withFileTypes: true });
  return (
    await Promise.all(
      entries.map(async (entry) => {
        const path = join(root, entry.name);
        return entry.isDirectory() ? temporaryFiles(path) : entry.name.endsWith(".tmp") ? [path] : [];
      }),
    )
  ).flat();
}

it("publishes formatted JSON and archive bytes, then the completion report", async () => {
  const { root, path } = await fixture();
  await writeFile(path, "{}");
  const archivePath = join(root, "archive/review.json.gz");
  const reportPath = join(root, "report.json");
  const bytes = gzipSync("review");
  await publishFiles(
    [
      { path: archivePath, bytes },
      { path, json: { owned: true } },
      { path: reportPath, json: { complete: true } },
    ],
    { baselines: [{ path, text: "{}", message: "Catalog changed" }] },
  );
  expect(await readFile(archivePath)).toEqual(bytes);
  expect(await readFile(path, "utf8")).toBe('{ "owned": true }\n');
  expect(JSON.parse(await readFile(reportPath, "utf8"))).toEqual({ complete: true });
  expect(await temporaryFiles(root)).toEqual([]);
});

it("rejects an edit made during output preparation before publishing any destinations", async () => {
  const { root, path } = await fixture();
  await writeFile(path, "original");
  vi.mocked(resolveConfig).mockImplementationOnce(async () => {
    await writeFile(path, "user edit");
    return null;
  });
  await expect(
    publishFiles([{ path, json: {} }], { baselines: [{ path, text: "original", message: "Catalog changed" }] }),
  ).rejects.toMatchObject({ published: [], pending: [path], message: expect.stringContaining("Catalog changed") });
  expect(await readFile(path, "utf8")).toBe("user edit");
  expect(await temporaryFiles(root)).toEqual([]);
});

it("guards missing inputs against newly created files", async () => {
  const { root, path } = await fixture();
  const mappingPath = join(root, "mappings.json");
  await writeFile(mappingPath, "user mapping");
  await expect(
    publishFiles([{ path, json: {} }], { baselines: [{ path: mappingPath, text: undefined, message: "Mappings changed" }] }),
  ).rejects.toThrow("Mappings changed");
  await expect(readFile(path)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await readFile(mappingPath, "utf8")).toBe("user mapping");
  expect(await temporaryFiles(root)).toEqual([]);
});

it("rejects deletion of an input, including for a no-op publication", async () => {
  const { path } = await fixture();
  await expect(publishFiles([], { baselines: [{ path, text: "original", message: "Catalog deleted" }] })).rejects.toThrow(
    "Catalog deleted",
  );
});

it("cleans staged files when a later output cannot be prepared", async () => {
  const { root, path } = await fixture();
  await writeFile(path, "original");
  type Cycle = { self?: Cycle };
  const cycle: Cycle = {};
  cycle.self = cycle;
  await expect(
    publishFiles([
      { path, json: {} },
      { path: join(root, "report.json"), json: cycle },
    ]),
  ).rejects.toMatchObject({ published: [] });
  expect(await readFile(path, "utf8")).toBe("original");
  expect(await temporaryFiles(root)).toEqual([]);
});

it("reports partial publication and leaves a completion report unchanged after a rename failure", async () => {
  const { root, path } = await fixture();
  const reportPath = join(root, "report.json");
  await writeFile(path, "original");
  await writeFile(reportPath, '{"complete":false}');
  const fault = new Error("Disk write failed");
  vi.mocked(rename).mockImplementation(async (source, target) => {
    if (target === reportPath) throw fault;
    return actualFs.rename(source, target);
  });
  await expect(
    publishFiles([
      { path, json: { updated: true } },
      { path: reportPath, json: { complete: true } },
    ]),
  ).rejects.toMatchObject({
    published: [path],
    pending: [reportPath],
    cause: fault,
    cleanupFailures: [],
  });
  expect(JSON.parse(await readFile(path, "utf8"))).toEqual({ updated: true });
  expect(JSON.parse(await readFile(reportPath, "utf8"))).toEqual({ complete: false });
  expect(await temporaryFiles(root)).toEqual([]);
});

it("preserves edits made between replacements and reports the files already published", async () => {
  const { root, path } = await fixture();
  const mappingPath = join(root, "mappings.json");
  await writeFile(path, "original");
  vi.mocked(rename).mockImplementation(async (source, target) => {
    await actualFs.rename(source, target);
    if (target === mappingPath) await writeFile(path, "user edit");
  });
  await expect(
    publishFiles(
      [
        { path: mappingPath, json: {} },
        { path, json: {} },
      ],
      { baselines: [{ path, text: "original", message: "Catalog changed" }] },
    ),
  ).rejects.toMatchObject({ published: [mappingPath], pending: [path] });
  expect(await readFile(path, "utf8")).toBe("user edit");
  expect(await temporaryFiles(root)).toEqual([]);
});

it("stops publication if an already published guarded output is edited", async () => {
  const { root, path } = await fixture();
  const reportPath = join(root, "report.json");
  await writeFile(path, "original");
  vi.mocked(rename).mockImplementation(async (source, target) => {
    await actualFs.rename(source, target);
    if (target === path) await writeFile(path, "user edit");
  });
  await expect(
    publishFiles(
      [
        { path, json: {} },
        { path: reportPath, json: {} },
      ],
      { baselines: [{ path, text: "original", message: "Catalog changed" }] },
    ),
  ).rejects.toMatchObject({ published: [path], pending: [reportPath] });
  expect(await readFile(path, "utf8")).toBe("user edit");
  await expect(readFile(reportPath)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await temporaryFiles(root)).toEqual([]);
});

it("cleans staged files when cancellation happens during preparation", async () => {
  const { root, path } = await fixture();
  const controller = new AbortController();
  await writeFile(path, "original");
  vi.mocked(resolveConfig)
    .mockImplementationOnce(actualPrettier.resolveConfig)
    .mockImplementationOnce(async () => {
      controller.abort();
      return null;
    });
  await expect(
    publishFiles(
      [
        { path, json: {} },
        { path: join(root, "report.json"), json: {} },
      ],
      { signal: controller.signal },
    ),
  ).rejects.toBeInstanceOf(PublicationError);
  expect(await readFile(path, "utf8")).toBe("original");
  expect(await temporaryFiles(root)).toEqual([]);
});

it("reports cancellation after a completed replacement without rolling it back", async () => {
  const { root, path } = await fixture();
  const controller = new AbortController();
  const reportPath = join(root, "report.json");
  vi.mocked(rename).mockImplementation(async (source, target) => {
    await actualFs.rename(source, target);
    controller.abort();
  });
  await expect(
    publishFiles(
      [
        { path, json: {} },
        { path: reportPath, json: {} },
      ],
      { signal: controller.signal },
    ),
  ).rejects.toMatchObject({
    published: [path],
    pending: [reportPath],
    cause: expect.objectContaining({ name: "AbortError" }),
  });
  expect(await readFile(path, "utf8")).toBe("{}\n");
  await expect(readFile(reportPath)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await temporaryFiles(root)).toEqual([]);
});

it("rejects duplicate resolved destinations before preparing output", async () => {
  const { root, path } = await fixture();
  await expect(
    publishFiles([
      { path, json: {} },
      { path: join(root, "nested/../data.json"), json: {} },
    ]),
  ).rejects.toThrow("repeats an output path");
  expect(await readdir(root)).toEqual([]);
});

async function catalogFixture(editions = true) {
  const { root } = await fixture();
  const folder = join(root, "static/kdm/catalog");
  await mkdir(folder, { recursive: true });
  const path = join(folder, "data.json");
  const catalog = {
    content: {
      example: {
        name: "Example",
        kind: "model",
        tags: ["generic"],
        handle: "example",
        ...(editions ? { editions: [{ id: "resin", label: "Resin", format: "physical" as const, materials: ["Resin"] }] } : {}),
      },
    },
    "included-only": {},
    accessories: {},
    bundles: {},
    homebrew: {},
  };
  const original = JSON.stringify(catalog);
  await writeFile(path, original);
  await writeFile(join(folder, "data.schema.json"), await readFile("static/kdm/catalog/data.schema.json"));
  const newsPath = join(root, "scripts/news/shop-links.json");
  await mkdir(dirname(newsPath), { recursive: true });
  await writeFile(newsPath, '{"links":[]}');
  return { root, folder, path, catalog, original, newsPath };
}

async function monthlyReview({ folder, catalog, original, newsPath }: Awaited<ReturnType<typeof catalogFixture>>) {
  const master = await loadTags(folder);
  const hash = (text: string) => createHash("sha256").update(text).digest("hex");
  return {
    preparedAt: "2026-10-01T00:00:00Z",
    date: "monthly",
    baselineHash: hash(original),
    schemaHash: hash(await readFile(join(folder, "data.schema.json"), "utf8")),
    newsHash: hash(await readFile(newsPath, "utf8")),
    tagsHash: hash(master.text),
    tagSchemaHash: hash(master.schemaText),
    mappingsHash: hash(""),
    excluded: 0,
    warnings: [],
    validation: { items: 1, editions: 1, importRows: 0, schemas: "passed", references: "passed", cycles: "none" },
    monthly: {
      posts: { "reviewed-post": hash("Reviewed post") },
      importsHash: null,
      checkedAt: "2026-10-01T00:00:00Z",
      availability: { checked: 0, available: 0, changed: 0, shopChanged: 0, tagsChanged: 0, unmatched: 0 },
    },
    changes: [
      {
        category: "content",
        itemId: "example",
        differences: [{ field: "description", change: "added", after: "Reviewed" }],
        after: { ...catalog.content.example, description: "Reviewed" },
      },
    ],
    unresolved: [],
  } satisfies Review;
}

it.each(["monthly", "tags-only"] as const)("handles version 1 %s publication plans", async (date) => {
  const fixture = await catalogFixture();
  const { folder, path, newsPath, original } = fixture;
  const approved = await monthlyReview(fixture);
  const { monthly, newsHash, ...common } = approved;
  const review = date === "monthly" ? { ...common, monthly, newsHash } : { ...common, date };
  const reviewHash = reviewFingerprint(review);
  const directory = join(catalogTemp(folder), "reports/review-publications");
  const intended = original + "\n";
  const content = JSON.stringify({
    version: 1,
    catalogPath: folder,
    newsPath: date === "monthly" ? newsPath : null,
    reviewHash,
    guards: [{ path, baseline: review.baselineHash, message: "Catalog changed" }],
    outputs: [{ path, bytes: Buffer.from(intended, "utf8").toString("base64") }],
    validation: review.validation,
  });
  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, `${reviewHash}.json`),
    JSON.stringify({ content, checksum: createHash("sha256").update(content).digest("hex") }),
    "utf8",
  );
  const snapshot = join(directory, `${reviewHash}.review.json`);

  if (date === "monthly") {
    await expect(applyReview(review, folder, newsPath)).resolves.toEqual(review.validation);
    expect(JSON.parse(await readFile(snapshot, "utf8"))).toEqual(review);
    expect(await readFile(path, "utf8")).toBe(intended);
  } else {
    await expect(applyReview(review, folder, newsPath)).rejects.toThrow("Prepare a fresh review with pnpm catalog:tags");
    await expect(readFile(snapshot)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readFile(path, "utf8")).toBe(original);
  }
});

it("prints a CLI resume command that still works after the default staged review is replaced", async () => {
  const fixture = await catalogFixture();
  const { folder, path, newsPath } = fixture;
  const review = await monthlyReview(fixture);
  const approved = JSON.stringify(review);
  const stagedPath = reviewPath(folder);
  const ledgerPath = join(catalogData(folder), "news-imports.json");
  await mkdir(dirname(stagedPath), { recursive: true });
  await writeFile(stagedPath, approved, "utf8");

  const fault = new Error("Ledger write failed");
  vi.mocked(rename).mockImplementation(async (source, target) => {
    if (target === ledgerPath) throw fault;
    return actualFs.rename(source, target);
  });
  const failure = await applyReview(review, folder, newsPath).catch((cause: unknown) => cause);
  expect(failure).toBeInstanceOf(PublicationError);
  if (!(failure instanceof PublicationError)) throw new Error("Expected review publication to stop at the ledger.");
  expect(failure.cause).toBe(fault);
  expect(failure.published).toContain(path);
  expect(failure.pending).toEqual([ledgerPath]);

  const command = failure.message.match(/^pnpm catalog:apply --review '([^']+)' --catalog '([^']+)' --news '([^']+)'$/m);
  expect(command?.slice(2)).toEqual([folder, dirname(newsPath)]);
  const snapshotPath = command?.[1];
  if (!command || !snapshotPath) throw new Error("Expected a saved review path in the resume command.");
  expect(snapshotPath).not.toBe(stagedPath);
  const replacement = JSON.stringify({ ...review, changes: [] });
  await writeFile(stagedPath, replacement, "utf8");
  expect(JSON.parse(await readFile(snapshotPath, "utf8"))).toEqual(JSON.parse(approved));
  await expect(readFile(ledgerPath)).rejects.toMatchObject({ code: "ENOENT" });

  const args = ["scripts/catalog/commands/apply-catalog.mts", "--review", snapshotPath, "--catalog", folder, "--news", dirname(newsPath)];
  const execute = promisify(execFile);
  const published = await readFile(path, "utf8");
  await writeFile(path, published + "\n", "utf8");
  await expect(execute(process.execPath, args)).rejects.toMatchObject({
    code: 1,
    stdout: expect.stringContaining(command[0]),
  });
  await expect(readFile(ledgerPath)).rejects.toMatchObject({ code: "ENOENT" });
  await writeFile(path, published, "utf8");

  const { stdout } = await execute(process.execPath, args);
  expect(stdout).toContain("Applied review: 1 items, 1 editions validated.");
  expect(JSON.parse(await readFile(ledgerPath, "utf8"))).toEqual(review.monthly.posts);
  expect(await readFile(stagedPath, "utf8")).toBe(replacement);
});

it.each(["catalog", "schema", "news", "mappings", "tags", "tag schema", "merge report", "workbook map", "workbook schema"])(
  "review application preserves a late edit to %s and publishes nothing",
  async (input) => {
    const fixture = await catalogFixture();
    const { root, folder, path, original, newsPath } = fixture;
    const review = await monthlyReview(fixture);
    const targets = {
      catalog: path,
      schema: join(folder, "data.schema.json"),
      news: newsPath,
      mappings: join(catalogData(folder), "shop-mappings.json"),
      tags: join(catalogData(folder), "tags.json"),
      "tag schema": join(catalogData(folder), "tags.schema.json"),
      "merge report": join(catalogTemp(folder), "reports/kdm-merge-report.json"),
      "workbook map": join(folder, "workbook-map.json"),
      "workbook schema": join(folder, "workbook-map.schema.json"),
    };
    const target = targets[input as keyof typeof targets];
    vi.mocked(resolveConfig).mockImplementationOnce(async () => {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, "late user edit");
      return null;
    });
    await expect(applyReview(review, folder, newsPath)).rejects.toMatchObject({ published: [] });
    expect(await readFile(target, "utf8")).toBe("late user edit");
    if (input !== "catalog") expect(await readFile(path, "utf8")).toBe(original);
    expect(await temporaryFiles(root)).toEqual([]);
  },
);

const product = {
  id: 1,
  title: "Example",
  handle: "example",
  description: "Resin miniature.",
  variants: [{ id: 1, title: "Resin", price: 1000, requires_shipping: true, available: true }],
};

async function shopListingsFixture() {
  const base = await catalogFixture();
  const cache = join(catalogCache(base.folder), "shopify-products");
  const pageOne = join(cache, "products-page-1.json");
  const pageTwo = join(cache, "products-page-2.json");
  const captured = {
    ...product,
    title: "Captured Example",
    description: "<p>Copy from the saved snapshot.</p>",
    variants: [{ ...product.variants[0], available: false }],
  };
  await mkdir(cache, { recursive: true });
  await writeFile(pageOne, '{"products":[]}', "utf8");
  await writeFile(pageTwo, JSON.stringify({ products: [captured] }), "utf8");
  const oldest = new Date("2026-10-06T00:00:00Z");
  const newest = new Date("2026-10-07T00:00:00Z");
  await utimes(pageOne, oldest, oldest);
  await utimes(pageTwo, newest, newest);
  const client = {
    get: vi.fn(async () => {
      throw new Error("Unexpected network request");
    }),
  };
  return { ...base, pageTwo, listingPath: join(base.folder, "shop-listing-descriptions.json"), client };
}

it("publishes descriptions from saved pages offline and preserves catalog stock facts", async () => {
  const { folder, path, catalog, listingPath, client } = await shopListingsFixture();
  const baseline = {
    ...catalog,
    shopUpdated: "2026-09-30",
    content: {
      example: {
        ...catalog.content.example,
        tags: ["generic", "in-stock"],
        editions: [{ ...catalog.content.example.editions![0], available: true, shop: "in-stock" }],
      },
    },
  };
  await writeFile(path, JSON.stringify(baseline), "utf8");

  await generateShopListings({ catalog: path, client });

  expect(client.get).not.toHaveBeenCalled();
  expect(JSON.parse(await readFile(listingPath, "utf8"))).toEqual({
    capturedOn: "2026-10-06",
    listings: { example: { title: "Captured Example", html: "<p>Copy from the saved snapshot.</p>" } },
  });
  expect(JSON.parse(await readFile(path, "utf8"))).toEqual({
    ...baseline,
    content: { example: { ...baseline.content.example, shopDescriptionIds: ["example"] } },
  });
  await expect(readFile(join(catalogTemp(folder), "reports/availability-refresh.json"))).rejects.toMatchObject({ code: "ENOENT" });
});

it.each([
  { fields: { name: 123 }, error: "Catalog schema errors" },
  { fields: { requires: ["missing-child"] }, error: "Missing prerequisite: missing-child" },
  { fields: { tags: ["generic", "in-stock"] }, error: "Derived in-stock tag must match explicit edition shop states" },
])("rejects invalid catalogs before publishing descriptions ($error)", async ({ fields, error }) => {
  const { path, catalog, listingPath, client } = await shopListingsFixture();
  const original = JSON.stringify({ ...catalog, content: { example: { ...catalog.content.example, ...fields } } });
  const previous = '{"capturedOn":"2026-10-01","listings":{"example":{"title":"Example","html":"<p>Earlier copy.</p>"}}}';
  await writeFile(path, original, "utf8");
  await writeFile(listingPath, previous, "utf8");

  await expect(generateShopListings({ catalog: path, client })).rejects.toThrow(error);
  expect(await readFile(path, "utf8")).toBe(original);
  expect(await readFile(listingPath, "utf8")).toBe(previous);
});

it("preserves a late saved shop page edit before publishing descriptions", async () => {
  const { root, path, original, pageTwo, listingPath, client } = await shopListingsFixture();
  const edit = '{"products":[]}';
  vi.mocked(resolveConfig).mockImplementationOnce(async () => {
    await writeFile(pageTwo, edit, "utf8");
    return null;
  });

  await expect(generateShopListings({ catalog: path, client })).rejects.toMatchObject({
    message: expect.stringContaining("Saved shop snapshot changed"),
    published: [],
  });
  expect(await readFile(pageTwo, "utf8")).toBe(edit);
  expect(await readFile(path, "utf8")).toBe(original);
  await expect(readFile(listingPath)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await temporaryFiles(root)).toEqual([]);
});

it.each(["catalog", "workbook map", "workbook schema"])("availability refresh preserves a late edit to %s", async (input) => {
  const { root, path } = await catalogFixture();
  const targets = {
    catalog: path,
    "workbook map": join(root, "static/kdm/catalog/workbook-map.json"),
    "workbook schema": join(root, "static/kdm/catalog/workbook-map.schema.json"),
  };
  const target = targets[input as keyof typeof targets];
  vi.mocked(resolveConfig).mockImplementationOnce(async () => {
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, "late user edit");
    return null;
  });
  await expect(
    refreshAvailability({
      catalog: path,
      offline: false,
      client: { get: async (url) => ({ url, checkedAt: "2026-10-09", data: { products: [product] } }) },
    }),
  ).rejects.toMatchObject({ published: [] });
  expect(await readFile(target, "utf8")).toBe("late user edit");
  await expect(readFile(join(root, "temp/kdm-catalog/reports/availability-refresh.json"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(await temporaryFiles(root)).toEqual([]);
});

it("validates captured inputs and rejects a workbook map created during the shop read", async () => {
  const { root, folder, path, original } = await catalogFixture();
  const mapPath = join(folder, "workbook-map.json");
  const edit = "editor still writing workbook map";
  await expect(
    refreshAvailability({
      catalog: path,
      offline: false,
      client: {
        get: async (url) => {
          await writeFile(mapPath, edit, "utf8");
          return { url, checkedAt: "2026-10-09", data: { products: [product] } };
        },
      },
    }),
  ).rejects.toMatchObject({ message: expect.stringContaining("Workbook map changed"), published: [] });
  expect(await readFile(mapPath, "utf8")).toBe(edit);
  expect(await readFile(path, "utf8")).toBe(original);
  await expect(readFile(join(folder, "shop-listing-descriptions.json"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(await temporaryFiles(root)).toEqual([]);
});

it.each(["mappings", "workbook map", "workbook schema"])("edition retrieval preserves a late edit to %s", async (input) => {
  const { root, path, folder, original } = await catalogFixture(false);
  const mappingsPath = join(catalogData(folder), "shop-mappings.json");
  const targets = {
    mappings: mappingsPath,
    "workbook map": join(folder, "workbook-map.json"),
    "workbook schema": join(folder, "workbook-map.schema.json"),
  };
  const editedPath = targets[input as keyof typeof targets];
  vi.mocked(resolveConfig).mockImplementation(async (target, options) => {
    if (target === mappingsPath) {
      await mkdir(dirname(editedPath), { recursive: true });
      await writeFile(editedPath, "late user edit");
    }
    return actualPrettier.resolveConfig(target, options);
  });
  await expect(
    fillEditions({ catalog: path, client: { get: async (url) => ({ url, checkedAt: "2026-10-09", data: product }) } }),
  ).rejects.toMatchObject({ published: [] });
  expect(await readFile(path, "utf8")).toBe(original);
  expect(await readFile(editedPath, "utf8")).toBe("late user edit");
  const report = JSON.parse(await readFile(join(catalogTemp(folder), "reports/edition-retrieval.json"), "utf8"));
  expect(report.complete).toBe(false);
  expect(report.applied).toBe(false);
  expect(await temporaryFiles(root)).toEqual([]);
});

async function workbookFixture(existing = true) {
  const base = await catalogFixture();
  const importsFolder = join(base.root, "local-data/kdm-catalog/imports");
  await mkdir(importsFolder, { recursive: true });
  const targets = {
    catalog: base.path,
    imports: join(importsFolder, "kdm-import-records.json"),
    importSchema: join(catalogData(base.folder), "import-records.schema.json"),
    mapSchema: join(base.folder, "workbook-map.schema.json"),
    map: join(base.folder, "workbook-map.json"),
  };
  await writeFile(
    targets.imports,
    JSON.stringify({
      workbook: "Products.xlsx",
      records: [{ sheet: "KDM Miniatures", row: 2, name: "Example", category: "content", itemId: "example", editionId: "resin" }],
    }),
  );
  await mkdir(catalogData(base.folder), { recursive: true });
  await writeFile(targets.importSchema, JSON.stringify({ type: "object", required: ["workbook", "records"] }));
  await writeFile(targets.mapSchema, await readFile("static/kdm/catalog/workbook-map.schema.json"));
  const map = {
    $schema: "./workbook-map.schema.json",
    formatVersion: 1,
    source: { id: "kdm-collection-sheets", workbook: "Products.xlsx" },
    rows: [
      {
        sheet: "KDM Miniatures",
        row: 2,
        name: "Example",
        primary: { category: "content", contentId: "example", editionId: "resin" },
      },
    ],
  };
  const mapText = JSON.stringify(map);
  if (existing) await writeFile(targets.map, mapText);
  return { ...base, targets, map, mapText };
}

it("publishes a new workbook map and retains its permanent edition ID after a label changes", async () => {
  const { root, targets, catalog, map } = await workbookFixture(false);
  expect(await writeWorkbookMap(root, { imports: targets.imports })).toEqual(map);
  catalog.content.example.editions![0].label = "Renamed resin";
  await writeFile(targets.catalog, JSON.stringify(catalog));
  expect(await writeWorkbookMap(root)).toEqual(map);
  expect(JSON.parse(await readFile(targets.map, "utf8"))).toEqual(map);
  expect(await temporaryFiles(root)).toEqual([]);
});

it.each(["catalog", "imports", "importSchema", "mapSchema", "map"] as const)(
  "workbook generation preserves a late edit to %s",
  async (input) => {
    const { root, targets, mapText } = await workbookFixture();
    vi.mocked(resolveConfig).mockImplementationOnce(async () => {
      await writeFile(targets[input], "late user edit");
      return null;
    });
    await expect(writeWorkbookMap(root, { imports: targets.imports })).rejects.toMatchObject({ published: [], pending: [targets.map] });
    expect(await readFile(targets[input], "utf8")).toBe("late user edit");
    if (input !== "map") expect(await readFile(targets.map, "utf8")).toBe(mapText);
    expect(await temporaryFiles(root)).toEqual([]);
  },
);

it("workbook generation preserves a map created during preparation", async () => {
  const { root, targets } = await workbookFixture(false);
  vi.mocked(resolveConfig).mockImplementationOnce(async () => {
    await writeFile(targets.map, "new user map");
    return null;
  });
  await expect(writeWorkbookMap(root, { imports: targets.imports })).rejects.toMatchObject({ published: [] });
  expect(await readFile(targets.map, "utf8")).toBe("new user map");
  expect(await temporaryFiles(root)).toEqual([]);
});

it("workbook cancellation and replacement failures leave the existing map intact", async () => {
  const { root, targets, mapText } = await workbookFixture();
  const controller = new AbortController();
  vi.mocked(resolveConfig).mockImplementationOnce(async () => {
    controller.abort();
    return null;
  });
  await expect(writeWorkbookMap(root, { signal: controller.signal })).rejects.toMatchObject({ published: [] });
  expect(await readFile(targets.map, "utf8")).toBe(mapText);
  expect(await temporaryFiles(root)).toEqual([]);
  vi.mocked(rename).mockRejectedValueOnce(new Error("Disk write failed"));
  await expect(writeWorkbookMap(root)).rejects.toMatchObject({ published: [], pending: [targets.map] });
  expect(await readFile(targets.map, "utf8")).toBe(mapText);
  expect(await temporaryFiles(root)).toEqual([]);
});

it("default workbook maintenance requires a committed map and ignores private inputs", async () => {
  const { root, targets, map } = await workbookFixture(false);
  await expect(writeWorkbookMap(root)).rejects.toThrow("provide --imports PATH");
  await writeFile(targets.map, JSON.stringify(map));
  await writeFile(targets.imports, "invalid private input");
  await rm(targets.importSchema);
  expect(await writeWorkbookMap(root)).toEqual(map);
});
