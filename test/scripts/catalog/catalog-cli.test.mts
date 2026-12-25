import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import { expect, it } from "@effect/vitest";
import { Cause, Deferred, Effect, Exit, Fiber, Logger } from "effect";
import { FetchHttpClient } from "effect/http";
import { offlineMode, workflow } from "#scripts/catalog/cli.mts";
import { checkListing } from "#scripts/catalog/commands/check-shop-links.mts";
import { validateShopListings } from "#scripts/catalog/validate-shop-listings.mts";
import type { Catalog, Mapping } from "#scripts/catalog/types.mts";
import { downloadNewsPage } from "#scripts/news/scrape-shop-links.mts";

const requestCache = Effect.acquireRelease(
  Effect.promise(() => mkdtemp(join(tmpdir(), "guidepost-cli-request-cache-"))),
  (cache) => Effect.promise(() => rm(cache, { recursive: true, force: true })),
);

it.effect.each([
  { failure: 'new ShopError(404, "https://shop.kingdomdeath.com/products/example.js")', message: "Shop HTTP 404" },
  {
    failure: 'new ShopError(429, "https://shop.kingdomdeath.com/products/example.js")',
    message: "Shop HTTP 429",
    retryMessage: "Stopped without retrying",
  },
  {
    failure: 'new ShopRequestError({ url: "https://shop.kingdomdeath.com", message: "Shop request failed" })',
    message: "Shop request failed",
  },
  { failure: 'new Error("Unexpected defect")', message: "Unexpected defect", defect: true },
])(
  "reports $message at the CLI boundary",
  ({ failure, message, retryMessage, defect }) =>
    Effect.gen(function* () {
      const directory = yield* Effect.acquireRelease(
        Effect.promise(() => mkdtemp(join(tmpdir(), "guidepost-cli-errors-"))),
        (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
      );
      const entry = join(directory, "error.mts");
      const moduleUrl = (path: string) => JSON.stringify(pathToFileURL(resolve(path)).href);
      const execute = promisify(execFile);
      yield* Effect.promise(() =>
        writeFile(
          entry,
          `
        import { Command } from ${moduleUrl("node_modules/effect/dist/cli/index.js")};
        import { runCommand, workflow } from ${moduleUrl("scripts/catalog/cli.mts")};
        import { ShopError, ShopRequestError } from ${moduleUrl("scripts/catalog/shop.mts")};
        runCommand(Command.make("error", {}, () => workflow(async () => { throw ${failure}; })));
      `,
        ),
      );
      const result = yield* Effect.promise(() =>
        execute(process.execPath, [entry], { timeout: 10_000 }).then(
          () => ({ code: 0, output: "" }),
          (error: Error & { code: number; stdout: string; stderr: string }) => ({ code: error.code, output: error.stdout + error.stderr }),
        ),
      );
      expect(result.code).toBe(1);
      expect(result.output).toContain(message);
      if (retryMessage) expect(result.output).toContain(retryMessage);
      if (defect) {
        expect(result.output).toContain("CatalogCommandError");
      } else {
        expect(result.output).not.toContain("CatalogCommandError");
        expect(result.output).not.toContain("at file:");
      }
    }).pipe(Effect.scoped),
  { timeout: 12_000 },
);

it.effect("interruption waits for the promise workflow's cleanup", () =>
  Effect.gen(function* () {
    const entered = yield* Deferred.make<void>();
    const aborted = yield* Deferred.make<void>();
    const release = yield* Deferred.make<void>();
    let cleaned = false;
    const fiber = yield* workflow(async (signal) => {
      Effect.runSync(Deferred.succeed(entered, undefined));
      await new Promise<void>((resolve) =>
        signal.addEventListener(
          "abort",
          () => {
            Effect.runSync(Deferred.succeed(aborted, undefined));
            resolve();
          },
          { once: true },
        ),
      );
      await Effect.runPromise(Deferred.await(release));
      cleaned = true;
      signal.throwIfAborted();
    }).pipe(Effect.forkChild);
    yield* Deferred.await(entered);
    const interrupt = yield* Fiber.interrupt(fiber).pipe(Effect.forkChild);
    yield* Deferred.await(aborted);
    expect(cleaned).toBe(false);
    yield* Deferred.succeed(release, undefined);
    yield* Fiber.join(interrupt);
    const exit = yield* Fiber.await(fiber);
    expect(cleaned).toBe(true);
    expect(Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause)).toBe(true);
  }),
);

it.effect("HTTP adapters preserve method, redirects, headers and non-success statuses without retry", () =>
  Effect.gen(function* () {
    const requests: RequestInit[] = [];
    const messages: string[] = [];
    const logger = Logger.make(({ message }) => messages.push(String(message)));
    const cache = yield* requestCache;
    const newsCache = yield* requestCache;
    const fetch: typeof globalThis.fetch = async (input, init) => {
      expect(messages.at(-1)).toContain(`${init?.method === "HEAD" ? "Checking" : "Fetching"} ${String(input)}`);
      requests.push(init ?? {});
      return new Response("Unavailable", { status: 503 });
    };
    const result = yield* checkListing(new URL("https://example.com/product"), { cache }).pipe(
      Effect.provideService(FetchHttpClient.Fetch, fetch),
      Effect.provide(Logger.layer([logger])),
    );
    expect(result).toEqual({ status: 503, ok: false });
    const news = yield* downloadNewsPage("https://kingdomdeath.com/news/test", { cache: newsCache }).pipe(
      Effect.provideService(FetchHttpClient.Fetch, fetch),
      Effect.provide(Logger.layer([logger])),
    );
    expect(news).toEqual({ status: 503, html: "" });
    expect(requests).toHaveLength(2);
    expect(requests[0].method).toBe("HEAD");
    expect(requests[0].redirect).toBe("manual");
    expect(requests[1].redirect).toBe("error");
    expect(new Headers(requests[1].headers).get("user-agent")).toBe("Guidepost-News-Link-Exporter/2.0");
    expect(messages.at(-1)).toContain("HTTP 503 https://kingdomdeath.com/news/test");
  }).pipe(Effect.scoped),
);

it.effect("prints shop headers without reading or writing catalog files", () =>
  Effect.gen(function* () {
    const cwd = yield* requestCache;
    const entry = resolve("scripts/catalog/commands/update-catalog.mts");
    const { stdout } = yield* Effect.tryPromise(() =>
      promisify(execFile)(process.execPath, [entry, "--shop-request-headers"], { cwd, encoding: "utf8" }),
    );
    const headers = JSON.parse(stdout);
    expect(headers).toEqual({
      "User-Agent": expect.stringContaining("Chrome/"),
      Accept: "application/json",
      Cookie: expect.any(String),
    });
    expect(
      headers.Cookie.split("; ")
        .map((cookie: string) => cookie.split("=")[0])
        .sort(),
    ).toEqual(["__blockify::first-access-url", "_shopify_essential", "cart"]);
    expect(yield* Effect.promise(() => readdir(cwd))).toEqual([]);
  }).pipe(Effect.scoped),
);

it.effect(
  "all entry points render help without loading or writing catalog data",
  () =>
    Effect.gen(function* () {
      const execute = promisify(execFile);
      for (const path of [
        "scripts/catalog/commands/fill-catalog-editions.mts",
        "scripts/catalog/commands/refresh-catalog-availability.mts",
        "scripts/catalog/commands/update-catalog.mts",
        "scripts/catalog/commands/apply-catalog.mts",
        "scripts/catalog/commands/update-tags.mts",
        "scripts/catalog/commands/workbook.mts",
        "scripts/catalog/commands/validate.mts",
        "scripts/news/scrape-shop-links.mts",
        "scripts/catalog/commands/check-shop-links.mts",
      ]) {
        const output = yield* Effect.tryPromise(() => execute(process.execPath, [path, "--help"], { timeout: 10_000 }));
        expect(output.stdout).toContain("USAGE");
        expect(output.stdout).toContain("--help, -h");
        if (["workbook.mts", "validate.mts", "apply-catalog.mts", "update-tags.mts"].some((name) => path.endsWith("/" + name))) {
          expect(output.stdout).not.toContain("--fetch");
        } else {
          expect(output.stdout).toContain("--fetch");
          expect(output.stdout).not.toContain("--online");
          expect(output.stdout).not.toMatch(/--refresh(?:\s|$)/);
        }
        expect(output.stderr).toBe("");
      }
    }),
  { timeout: 20_000 },
);

it.effect(
  "validation accepts the default and positional catalog paths and short help without catalog inputs",
  () =>
    Effect.gen(function* () {
      const directory = yield* Effect.acquireRelease(
        Effect.promise(() => mkdtemp(join(tmpdir(), "guidepost-validate-cli-"))),
        (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
      );
      const execute = promisify(execFile);
      const command = resolve("scripts/catalog/commands/validate.mts");
      const help = yield* Effect.tryPromise(() => execute(process.execPath, [command, "-h"], { cwd: directory, timeout: 10_000 }));
      expect(help.stdout).toContain("USAGE");
      expect(help.stderr).toBe("");
      expect(yield* Effect.promise(() => readdir(directory))).toEqual([]);
      const catalog = JSON.stringify({ content: {}, "included-only": {}, bundles: {}, accessories: {}, homebrew: {} });
      for (const [folder, filename, args] of [
        ["static/kdm/catalog", "data.json", []],
        ["custom/kdm/catalog", "custom.json", ["custom/kdm/catalog/custom.json"]],
      ] as const) {
        const root = join(directory, folder);
        yield* Effect.promise(async () => {
          await mkdir(root, { recursive: true });
          await writeFile(join(root, "data.json"), catalog);
          await writeFile(join(root, filename), catalog);
          await copyFile(resolve("static/kdm/catalog/data.schema.json"), join(root, "data.schema.json"));
        });
        const output = yield* Effect.tryPromise(() => execute(process.execPath, [command, ...args], { cwd: directory, timeout: 10_000 }));
        expect(output.stderr).toBe("");
        expect(JSON.parse(output.stdout)).toEqual({
          items: 0,
          editions: 0,
          importRows: 0,
          schemas: "passed",
          references: "passed",
          cycles: "none",
        });
        expect(yield* Effect.promise(() => readFile(join(root, filename), "utf8"))).toBe(catalog);
        yield* Effect.promise(() => rm(root, { recursive: true }));
      }
    }).pipe(Effect.scoped),
  { timeout: 20_000 },
);

it.effect(
  "catalog validation checks saved descriptions next to the selected catalog without changing either file",
  () =>
    Effect.gen(function* () {
      const directory = yield* Effect.acquireRelease(
        Effect.promise(() => mkdtemp(join(tmpdir(), "guidepost-description-validation-"))),
        (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
      );
      const root = join(directory, "custom/kdm/catalog");
      const catalogPath = join(root, "example.json");
      const descriptionPath = join(root, "shop-listing-descriptions.json");
      const mappingsRoot = join(directory, "scripts/catalog/data");
      const figure = {
        name: "Figure",
        tags: ["resin"],
        handle: "figure",
        shopDescriptionIds: ["figure"],
        editions: [
          { id: "first-run", label: "First Run", format: "physical", numbered: true },
          { id: "encore", label: "Encore", format: "physical", handle: "figure-encore", shopDescriptionIds: ["preorder-figure"] },
        ],
      } satisfies Catalog["content"][string];
      const catalog = {
        content: {
          figure,
          "retired-figure": {
            name: "Retired Figure",
            tags: ["resin"],
            handle: "retired-listing",
            editions: [
              {
                id: "first-run",
                label: "First Run",
                format: "physical",
                numbered: true,
                handle: "first-listing",
              },
              { id: "encore", label: "Encore", format: "physical", handle: "new-listing" },
            ],
          },
        },
        "included-only": {},
        bundles: {},
        accessories: {},
        homebrew: {},
      } satisfies Catalog;
      const draft = { ...catalog, content: { ...catalog.content, figure: { ...figure, shopDescriptionIds: [] } } };
      const copy = { title: "Figure", html: "<p>Saved copy.</p>" };
      const listings = { figure: copy, "preorder-figure": copy, "retired-listing": copy };
      const published = { capturedOn: "2026-01-02", listings };
      const mappings = { "preorder-figure": { category: "content", itemId: "figure", editionId: "encore" } } satisfies Record<
        string,
        Mapping
      >;
      yield* Effect.promise(async () => {
        await mkdir(root, { recursive: true });
        await mkdir(mappingsRoot, { recursive: true });
        await copyFile(resolve("static/kdm/catalog/data.schema.json"), join(root, "data.schema.json"));
        await writeFile(join(root, "data.json"), JSON.stringify(catalog), "utf8");
        await writeFile(join(mappingsRoot, "shop-mappings.json"), JSON.stringify(mappings), "utf8");
      });
      const execute = promisify(execFile);
      const validate = () =>
        execute(process.execPath, [resolve("scripts/catalog/commands/validate.mts"), catalogPath], {
          cwd: directory,
          timeout: 10_000,
        }).then(
          ({ stdout, stderr }) => ({ code: 0, stdout, stderr }),
          (error: Error & { code: number; stdout: string; stderr: string }) => ({
            code: error.code,
            stdout: error.stdout,
            stderr: error.stderr,
          }),
        );
      const failures = [
        { snapshot: undefined, details: "is missing." },
        { snapshot: "{", details: "Invalid saved shop descriptions" },
        { snapshot: JSON.stringify({ ...published, listings: [] }), details: "Invalid saved shop descriptions" },
        { snapshot: JSON.stringify(published), source: draft, details: 'Expected ["figure"]' },
        {
          snapshot: JSON.stringify({ ...published, listings: { figure: copy } }),
          details: '"preorder-figure" has no saved listing',
        },
        {
          snapshot: JSON.stringify({ ...published, listings: { ...listings, "preorder-figure": { ...copy, html: " " } } }),
          details: '"preorder-figure" has a blank saved description',
        },
      ];
      for (const { snapshot, source = catalog, details } of [...failures, { snapshot: JSON.stringify(published) }]) {
        const original = JSON.stringify(source);
        yield* Effect.promise(async () => {
          await writeFile(catalogPath, original, "utf8");
          if (snapshot !== undefined) await writeFile(descriptionPath, snapshot, "utf8");
        });
        if (snapshot !== undefined && details) {
          const input = structuredClone(source);
          yield* Effect.promise(() => expect(validateShopListings(catalogPath, input, mappings)).rejects.toThrow(details));
          expect(input).toEqual(source);
        } else {
          const { code, stdout, stderr } = yield* Effect.promise(validate);
          if (details) {
            expect(code, details).toBe(1);
            expect(stderr, stdout).toContain(descriptionPath);
            expect(stderr).toContain(details);
            expect(stdout).toBe("");
          } else {
            expect(code, stderr).toBe(0);
            expect(stderr).toBe("");
            expect(JSON.parse(stdout).editions).toBe(4);
          }
        }
        expect(yield* Effect.promise(() => readFile(catalogPath, "utf8"))).toBe(original);
        if (snapshot === undefined) expect(yield* Effect.promise(() => readdir(root))).not.toContain("shop-listing-descriptions.json");
        else expect(yield* Effect.promise(() => readFile(descriptionPath, "utf8"))).toBe(snapshot);
      }
    }).pipe(Effect.scoped),
  { timeout: 20_000 },
);

it.effect(
  "invalid flags and invalid delay fail before creating outputs",
  () =>
    Effect.gen(function* () {
      const directory = yield* Effect.acquireRelease(
        Effect.promise(() => mkdtemp(join(tmpdir(), "guidepost-cli-"))),
        (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
      );
      const execute = promisify(execFile);
      for (const args of [["--unknown-flag"], ["--delay", "1", "--output", directory, "--cache", directory]]) {
        const output = yield* Effect.promise(() =>
          execute(process.execPath, [resolve("scripts/news/scrape-shop-links.mts"), ...args], { cwd: directory, timeout: 10_000 }).then(
            () => ({ failed: false, text: "" }),
            (error: Error & { stdout: string; stderr: string }) => ({ failed: true, text: error.stdout + error.stderr }),
          ),
        );
        expect(output.failed).toBe(true);
        if (args[0] === "--delay") expect(output.text).toContain("--delay must be a finite number of at least 61 seconds");
        expect(yield* Effect.promise(() => readdir(directory))).toEqual([]);
      }
    }).pipe(Effect.scoped),
  { timeout: 20_000 },
);

it.effect(
  "tag-only invocation stages a review with optional switches omitted",
  () =>
    Effect.gen(function* () {
      const directory = yield* Effect.acquireRelease(
        Effect.promise(() => mkdtemp(join(tmpdir(), "guidepost-tags-cli-"))),
        (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
      );
      const catalog = join(directory, "static/kdm/catalog");
      const review = join(directory, "review.json");
      yield* Effect.promise(async () => {
        await mkdir(catalog, { recursive: true });
        for (const name of ["data.json", "data.schema.json"]) await copyFile(resolve("static/kdm/catalog", name), join(catalog, name));
      });
      const baseline = yield* Effect.promise(() => readFile(join(catalog, "data.json"), "utf8"));
      const execute = promisify(execFile);
      const output = yield* Effect.tryPromise(() =>
        execute(process.execPath, [resolve("scripts/catalog/commands/update-tags.mts"), "--catalog", catalog, "--review", review], {
          cwd: directory,
          timeout: 10_000,
        }),
      );
      expect(output.stderr).toBe("");
      expect(output.stdout).toContain("0 shop requests");
      const staged = JSON.parse(yield* Effect.promise(() => readFile(review, "utf8")));
      expect(staged.date).toBe("tags-only");
      expect(staged).not.toHaveProperty("requests");
      expect(yield* Effect.promise(() => readFile(join(catalog, "data.json"), "utf8"))).toBe(baseline);
    }).pipe(Effect.scoped),
  { timeout: 20_000 },
);

it.effect(
  "entry points accept omitted switches before reporting missing inputs",
  () =>
    Effect.gen(function* () {
      const directory = yield* Effect.acquireRelease(
        Effect.promise(() => mkdtemp(join(tmpdir(), "guidepost-default-cli-"))),
        (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
      );
      const execute = promisify(execFile);
      for (const [path, args, message] of [
        ["scripts/catalog/commands/fill-catalog-editions.mts", ["--catalog", join(directory, "missing.json")], "ENOENT"],
        ["scripts/catalog/commands/refresh-catalog-availability.mts", ["--catalog", join(directory, "missing.json")], "ENOENT"],
        ["scripts/catalog/commands/update-catalog.mts", ["--catalog", join(directory, "missing")], "ENOENT"],
        ["scripts/catalog/commands/workbook.mts", [], "ENOENT"],
      ] as const) {
        const output = yield* Effect.promise(() =>
          execute(process.execPath, [resolve(path), ...args], { cwd: directory, timeout: 10_000 }).then(
            () => ({ failed: false, text: "" }),
            (error: Error & { stdout: string; stderr: string }) => ({ failed: true, text: error.stdout + error.stderr }),
          ),
        );
        expect(output.failed).toBe(true);
        expect(output.text).not.toContain("Missing required flag");
        expect(output.text).toContain(message);
        expect(yield* Effect.promise(() => readdir(directory))).toEqual([]);
      }
    }).pipe(Effect.scoped),
  { timeout: 20_000 },
);

it("fresh downloads require fetch mode", () => {
  expect(offlineMode({ fetch: false, offline: false })).toBe(true);
  expect(offlineMode({ fetch: false, offline: true })).toBe(true);
  expect(offlineMode({ fetch: true, offline: false })).toBe(false);
  expect(() => offlineMode({ fetch: true, offline: true })).toThrow("Choose either --fetch or --offline");
});

it.effect(
  "news scraping uses cached pages by default, including refresh-posts, and never downloads missing pages",
  () =>
    Effect.gen(function* () {
      const directory = yield* Effect.acquireRelease(
        Effect.promise(() => mkdtemp(join(tmpdir(), "guidepost-offline-news-"))),
        (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
      );
      const cache = join(directory, "cache");
      const output = join(directory, "output");
      const newsUrl = "https://kingdomdeath.com/news";
      const page = (data: unknown) => '<script id="__NEXT_DATA__">' + JSON.stringify({ props: { pageProps: { data } } }) + "</script>";
      yield* Effect.promise(async () => {
        await mkdir(cache);
        for (const [url, data] of [
          [newsUrl, { stories: [{ date: "2025-01-01", title: "Example", slug: "example" }] }],
          [newsUrl + "/example", { article: { body: '<a href="https://shop.kingdomdeath.com/products/example">Example</a>' } }],
        ] as const)
          await writeFile(join(cache, createHash("sha256").update(url).digest("hex") + ".html"), page(data));
      });
      const execute = promisify(execFile);
      const args = [resolve("scripts/news/scrape-shop-links.mts"), "--cache", cache, "--output", output];
      for (const flags of [[], ["--refresh-posts"]]) {
        const result = yield* Effect.tryPromise(() => execute(process.execPath, [...args, ...flags], { cwd: directory, timeout: 10_000 }));
        expect(result.stderr).toBe("");
        const report = JSON.parse(yield* Effect.promise(() => readFile(join(output, "shop-links.json"), "utf8")));
        expect(report.complete).toBe(true);
        expect(report.requestsThisRun).toBe(0);
        expect(report.links).toHaveLength(1);
      }
      yield* Effect.promise(() => rm(cache, { recursive: true }));
      const failed = yield* Effect.promise(() =>
        execute(process.execPath, args, { cwd: directory, timeout: 10_000 }).then(
          () => "",
          (error: Error & { stderr: string }) => error.stderr,
        ),
      );
      expect(failed).toContain("No cached news page");
      expect(failed).toContain("--fetch");
      const report = JSON.parse(yield* Effect.promise(() => readFile(join(output, "shop-links.json"), "utf8")));
      expect(report.requestsThisRun).toBe(0);
      expect(report.links).toHaveLength(1);
    }).pipe(Effect.scoped),
  { timeout: 20_000 },
);

it.effect(
  "availability uses saved product pages without an offline flag and reports cache misses",
  () =>
    Effect.gen(function* () {
      const directory = yield* Effect.acquireRelease(
        Effect.promise(() => mkdtemp(join(tmpdir(), "guidepost-offline-availability-"))),
        (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
      );
      const catalog = join(directory, "static/kdm/catalog/data.json");
      const folder = join(directory, ".cache/kdm-catalog/shopify-products");
      yield* Effect.promise(async () => {
        await mkdir(join(directory, "static/kdm/catalog"), { recursive: true });
        await copyFile(resolve("static/kdm/catalog/data.schema.json"), join(directory, "static/kdm/catalog/data.schema.json"));
        await mkdir(folder, { recursive: true });
        await writeFile(catalog, JSON.stringify({ content: {}, "included-only": {}, bundles: {}, accessories: {}, homebrew: {} }));
        await writeFile(
          join(folder, "products-page-1.json"),
          JSON.stringify({
            products: [
              {
                id: 1,
                title: "Example",
                handle: "example",
                variants: [{ id: 11, title: "Default Title", requires_shipping: true, price: "10.00", available: true }],
              },
            ],
          }),
        );
        await writeFile(join(folder, "products-page-2.json"), JSON.stringify({ products: [] }));
      });
      const baseline = yield* Effect.promise(() => readFile(catalog, "utf8"));
      const execute = promisify(execFile);
      const args = [resolve("scripts/catalog/commands/refresh-catalog-availability.mts"), "--catalog", catalog];
      const result = yield* Effect.tryPromise(() => execute(process.execPath, args, { cwd: directory, timeout: 10_000 }));
      expect(result.stderr).toBe("");
      const report = JSON.parse(
        yield* Effect.promise(() => readFile(join(directory, "temp/kdm-catalog/reports/availability-refresh.json"), "utf8")),
      );
      expect(report.offline).toBe(true);
      expect(report.products).toBe(1);
      const refreshed = yield* Effect.promise(() => readFile(catalog, "utf8"));
      expect(JSON.parse(refreshed)).toEqual({ ...JSON.parse(baseline), shopUpdated: report.checkedAt.slice(0, 10) });
      yield* Effect.promise(() => rm(join(folder, "products-page-1.json")));
      const failure = yield* Effect.promise(() =>
        execute(process.execPath, args, { cwd: directory, timeout: 10_000 }).then(
          () => "",
          (error: Error & { stdout: string; stderr: string }) => error.stdout + error.stderr,
        ),
      );
      expect(failure).toContain("No saved shop page 1");
      expect(failure).toContain("--fetch");
      expect(yield* Effect.promise(() => readFile(catalog, "utf8"))).toBe(refreshed);
    }).pipe(Effect.scoped),
  { timeout: 20_000 },
);

it.effect(
  "catalog updates do not download uncached products unless fetch mode is selected",
  () =>
    Effect.gen(function* () {
      const directory = yield* Effect.acquireRelease(
        Effect.promise(() => mkdtemp(join(tmpdir(), "guidepost-offline-update-"))),
        (path) => Effect.promise(() => rm(path, { recursive: true, force: true })),
      );
      const catalog = join(directory, "static/kdm/catalog");
      const news = join(directory, "news");
      const newsCache = join(directory, "news-cache");
      const metadata = { date: "2025-01-01", title: "Example", postUrl: "https://kingdomdeath.com/news/example" };
      yield* Effect.promise(async () => {
        await mkdir(catalog, { recursive: true });
        await mkdir(news);
        await mkdir(newsCache);
        await writeFile(
          join(newsCache, createHash("sha256").update("https://kingdomdeath.com/news").digest("hex") + ".html"),
          '<script id="__NEXT_DATA__">' +
            JSON.stringify({
              props: { pageProps: { data: { stories: [{ date: metadata.date, title: metadata.title, slug: "example" }] } } },
            }) +
            "</script>",
        );
        const snapshotFolder = join(directory, ".cache/kdm-catalog/shopify-products");
        await mkdir(snapshotFolder, { recursive: true });
        for (const page of [1, 2])
          await writeFile(
            join(snapshotFolder, `products-page-${page}.json`),
            JSON.stringify({
              products:
                page === 1
                  ? [
                      {
                        id: 2,
                        handle: "other",
                        title: "Other",
                        variants: [{ id: 2, title: "Default Title", price: "10.00", requires_shipping: true, available: true }],
                      },
                    ]
                  : [],
            }),
          );
        for (const name of ["data.json", "data.schema.json"]) await copyFile(resolve("static/kdm/catalog", name), join(catalog, name));
        await writeFile(
          join(news, "shop-links.json"),
          JSON.stringify({
            source: "https://kingdomdeath.com/news",
            complete: true,
            linkHistoryVersion: 3,
            posts: [{ ...metadata, status: "read" }],
            links: [{ ...metadata, itemName: "Example", shopUrl: "https://shop.kingdomdeath.com/products/example" }],
          }),
        );
      });
      const baseline = yield* Effect.promise(() => readFile(join(catalog, "data.json"), "utf8"));
      const execute = promisify(execFile);
      const output = yield* Effect.promise(() =>
        execute(
          process.execPath,
          [
            resolve("scripts/catalog/commands/update-catalog.mts"),
            "--catalog",
            catalog,
            "--news",
            news,
            "--cache",
            join(directory, "cache"),
            "--news-cache",
            newsCache,
          ],
          { cwd: directory, timeout: 10_000 },
        ).then(
          () => "",
          (error: Error & { stdout: string; stderr: string }) => error.stdout + error.stderr,
        ),
      );
      expect(output).toContain("No cached shop response");
      expect(output).toContain("--fetch");
      expect(yield* Effect.promise(() => readFile(join(catalog, "data.json"), "utf8"))).toBe(baseline);
      expect(yield* Effect.promise(() => readdir(directory))).not.toContain("temp");
    }).pipe(Effect.scoped),
  { timeout: 20_000 },
);

it.effect("link checks report successful and failed HTTP statuses", () =>
  Effect.gen(function* () {
    for (const status of [200, 204, 404, 410, 301, 403, 503]) {
      const cache = yield* requestCache;
      const fetch: typeof globalThis.fetch = async () => new Response(null, { status });
      const result = yield* checkListing(new URL("https://example.com"), { cache }).pipe(
        Effect.provideService(FetchHttpClient.Fetch, fetch),
      );
      expect(result).toEqual({ status, ok: status >= 200 && status < 300 });
    }
    const limitedCache = yield* requestCache;
    const limitedFetch: typeof globalThis.fetch = async () => new Response(null, { status: 429, headers: { "Retry-After": "60" } });
    const stopped = yield* Effect.flip(
      checkListing(new URL("https://shop.kingdomdeath.com"), { cache: limitedCache }).pipe(
        Effect.provideService(FetchHttpClient.Fetch, limitedFetch),
      ),
    );
    expect(stopped).toMatchObject({ _tag: "ShopError", status: 429 });
    const fetch: typeof globalThis.fetch = async () => {
      throw new Error("offline");
    };
    const cache = yield* requestCache;
    const result = yield* Effect.result(
      checkListing(new URL("https://example.com"), { cache }).pipe(Effect.provideService(FetchHttpClient.Fetch, fetch)),
    );
    expect(result).toMatchObject({ _tag: "Failure", failure: { _tag: "LinkRequestError" } });
  }).pipe(Effect.scoped),
);

it.effect("link request interruption aborts transport without a failure result", () =>
  Effect.gen(function* () {
    const entered = yield* Deferred.make<void>();
    let aborted = false;
    const cache = yield* requestCache;
    const fetch: typeof globalThis.fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => {
            aborted = true;
            reject(new Error("aborted"));
          },
          { once: true },
        );
        Effect.runSync(Deferred.succeed(entered, undefined));
      });
    const fiber = yield* checkListing(new URL("https://example.com"), { cache }).pipe(
      Effect.provideService(FetchHttpClient.Fetch, fetch),
      Effect.forkChild,
    );
    yield* Deferred.await(entered);
    yield* Fiber.interrupt(fiber);
    const exit = yield* Fiber.await(fiber);
    expect(aborted).toBe(true);
    expect(Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause)).toBe(true);
  }).pipe(Effect.scoped),
);
