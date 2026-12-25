import { readSnapshot } from "#scripts/catalog/snapshot.mts";
import { normalizeItem } from "#scripts/catalog/normalize.mts";
import { organizeCatalog } from "#scripts/catalog/order.mts";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, unlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { refreshAvailability } from "#scripts/catalog/commands/refresh-catalog-availability.mts";

const pageDate = new Date("2026-10-06T00:00:00.000Z");
const product = {
  id: 1,
  title: "Example",
  handle: "example",
  description: "",
  variants: [
    { id: 1, title: "HQ Warehouse (USA) - First Run Collectors Edition", price: "70.00", requires_shipping: true, available: false },
    { id: 2, title: "Encore Edition- HQ Warehouse (USA)", price: "70.00", requires_shipping: true, available: true },
  ],
};
const noNetwork = {
  get: async () => {
    throw new Error("Unexpected network request");
  },
};
async function fixture(run: (paths: { root: string; catalog: string; folder: string; original: string }) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), "guidepost-availability-snapshot-"));
  try {
    const catalog = join(root, "static/kdm/catalog/data.json");
    const folder = join(root, ".cache/kdm-catalog/shopify-products");
    await mkdir(dirname(catalog), { recursive: true });
    await mkdir(folder, { recursive: true });
    for (const page of [1, 2]) {
      const path = join(folder, "products-page-" + page + ".json");
      await writeFile(path, JSON.stringify({ products: page === 2 ? [product] : [] }));
      await utimes(path, pageDate, pageDate);
    }
    await writeFile(join(dirname(catalog), "data.schema.json"), await readFile("static/kdm/catalog/data.schema.json", "utf8"));
    const data = {
      content: {
        example: {
          name: "Example",
          handle: "example",
          tags: ["model"],
          editions: [
            { id: "first-run", label: "Painters: First Run" },
            { id: "encore", label: "Painters: Encore" },
          ],
        },
      },
      accessories: {},
      bundles: {},
      "included-only": {},
      homebrew: { files: { name: "Files", tags: ["homebrew"], editions: [{ id: "files", label: "3D Files", available: true as const }] } },
    };
    for (const items of Object.values(data)) for (const item of Object.values(items)) normalizeItem(item);
    const original = JSON.stringify(organizeCatalog(data));
    await writeFile(catalog, original);
    await run({ root, catalog, folder, original });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

it("defaults to both saved pages and ignores all individual product caches", async () => {
  await fixture(async ({ root, catalog, folder }) => {
    for (const directory of [join(root, ".cache/kdm-shop"), join(folder, "edition-cache")]) {
      await mkdir(directory, { recursive: true });
      for (const extension of ["js", "json"]) {
        const url = "https://shop.kingdomdeath.com/products/example." + extension;
        await writeFile(join(directory, createHash("sha256").update(url).digest("hex") + ".json"), "invalid JSON");
      }
    }
    const result = await refreshAvailability({ catalog, client: noNetwork });
    const saved = JSON.parse(await readFile(catalog, "utf8"));
    expect(
      saved.content.example.editions.map((edition: { shop: string; available?: boolean }) => [edition.shop, edition.available]),
    ).toEqual([
      ["out-of-stock", undefined],
      ["in-stock", true],
    ]);
    expect(saved.content.example.tags).toContain("in-stock");
    expect(saved.homebrew.files.editions[0].available).toBe(true);
    expect(saved.shopUpdated).toBe("2026-10-06");
    expect(result.pages).toBe(2);
  });
});

it("uses reviewed variant IDs for stock when cover labels differ from Shopify titles", async () => {
  await fixture(async ({ root, catalog, folder, original }) => {
    const data = JSON.parse(original);
    data.accessories.phobia = {
      accessoryType: "comic",
      kind: "accessory",
      name: "Phobia",
      handle: "phobia",
      tags: ["comic"],
      editions: [
        { id: "original", label: "Original Cover", format: "physical" },
        { id: "blue", label: "Dark Blue Cover", format: "physical" },
        { id: "tan", label: "Tan Cover", format: "physical" },
      ],
    };
    await writeFile(catalog, JSON.stringify(data), "utf8");
    const dataRoot = join(root, "scripts/catalog/data");
    await mkdir(dataRoot, { recursive: true });
    await writeFile(
      join(dataRoot, "shop-mappings.json"),
      JSON.stringify({
        phobia: { category: "accessories", itemId: "phobia", variantEditionIds: { 11: "original", 12: "blue", 13: "tan" } },
      }),
      "utf8",
    );
    const comic = {
      ...product,
      handle: "phobia",
      variants: [
        { ...product.variants[0], id: 11, title: "Original cover", available: false },
        { ...product.variants[1], id: 12, title: "Ein Lee variant cover", available: true },
        { ...product.variants[1], id: 14, title: "Unmapped variant", available: true },
      ],
    };
    await writeFile(join(folder, "products-page-1.json"), JSON.stringify({ products: [comic] }), "utf8");
    await refreshAvailability({ catalog, client: noNetwork });
    const saved = JSON.parse(await readFile(catalog, "utf8"));
    expect(saved.accessories.phobia.editions).toMatchObject([
      { id: "original", shop: "out-of-stock" },
      { id: "blue", shop: "in-stock", available: true },
      { id: "tan", shop: "missing" },
    ]);
  });
});

it("keeps dated descriptions through unlinking, empty responses, and a return to older copy", async () => {
  await fixture(async ({ root, catalog, folder, original }) => {
    const data = JSON.parse(original);
    data.content.example.handle = "preorder-example";
    data.content.example.editions = [{ id: "box", label: "Preorder", format: "physical" }];
    await writeFile(catalog, JSON.stringify(data), "utf8");

    const preorder = { ...product, handle: "preorder-example", title: "Preorder Example", description: "<p>Preorder copy</p>" };
    const removed = { ...preorder, handle: "unlinked", title: "Unlinked product" };
    const page = join(folder, "products-page-2.json");
    const descriptionPath = join(dirname(catalog), "shop-listing-descriptions.json");
    async function refresh(products: (typeof product)[], capturedOn: string) {
      await writeFile(page, JSON.stringify({ products }), "utf8");
      await utimes(page, new Date(capturedOn), new Date(capturedOn));
      const firstPage = join(folder, "products-page-1.json");
      await utimes(firstPage, new Date(capturedOn), new Date(capturedOn));
      await refreshAvailability({ catalog, client: noNetwork });
      return JSON.parse(await readFile(descriptionPath, "utf8"));
    }

    const first = await refresh([product, preorder, removed], "2026-10-06");
    expect(first.listings.unlinked).toBeUndefined();
    const earlierCopy = { title: "Preorder Example", html: "<p>Preorder copy</p>", capturedOn: "2026-10-06" };
    data.content.example.handle = "replacement";
    await writeFile(catalog, JSON.stringify(data), "utf8");
    const unlinked = await refresh([product, { ...preorder, description: "<p>Unlinked update</p>" }], "2026-10-07");
    expect(unlinked.capturedOn).toBe("2026-10-07");
    expect(unlinked.listings["preorder-example"]).toEqual(earlierCopy);
    await expect(readdir(join(root, "local-data/kdm-catalog/archives"))).rejects.toMatchObject({ code: "ENOENT" });

    data.content.example.handle = preorder.handle;
    await writeFile(catalog, JSON.stringify(data), "utf8");
    const relinked = await refresh([product], "2026-10-07");
    expect(relinked.listings["preorder-example"]).toEqual(earlierCopy);
    const saved = JSON.parse(await readFile(catalog, "utf8")).content.example;
    expect(saved.shopDescriptionIds).toEqual(["preorder-example"]);
    expect(saved.editions[0]).toMatchObject({ shop: "missing" });
    expect(saved.editions[0]).not.toHaveProperty("shopDescriptionIds");

    const returned = await refresh([product, { ...preorder, description: "<p>Updated preorder copy</p>" }], "2026-10-08");
    expect(returned.listings["preorder-example"]).toEqual({
      title: "Preorder Example",
      html: "<p>Updated preorder copy</p>",
      history: [earlierCopy],
    });
    const blank = await refresh([product, { ...preorder, description: "" }], "2026-10-09");
    const updatedCopy = { title: "Preorder Example", html: "<p>Updated preorder copy</p>", capturedOn: "2026-10-08" };
    expect(blank.listings["preorder-example"]).toEqual({ ...updatedCopy, history: [earlierCopy] });
    const reverted = await refresh([product, preorder], "2026-10-10");
    expect(reverted.listings["preorder-example"]).toEqual({
      title: preorder.title,
      html: preorder.description,
      history: [updatedCopy, earlierCopy],
    });
  });
});

it("publishes two raw pages and updates stock when only page one is full", async () => {
  await fixture(async ({ catalog, folder, original }) => {
    const urls: string[] = [];
    const soldOut = { ...product, variants: product.variants.map((variant) => ({ ...variant, available: false })) };
    const pageOne = [soldOut, ...Array.from({ length: 249 }, (_, index) => ({ ...product, id: index + 2, handle: "first-" + index }))];
    const pageTwo = [{ ...product, id: 251, handle: "last" }];
    const result = await refreshAvailability({
      catalog,
      offline: false,
      client: {
        get: async (url) => {
          urls.push(url);
          return { url, checkedAt: "2026-10-15T00:00:00.000Z", data: { products: urls.length === 1 ? pageOne : pageTwo } };
        },
      },
    });
    expect(urls).toEqual([
      "https://shop.kingdomdeath.com/products.json?limit=250&page=1",
      "https://shop.kingdomdeath.com/products.json?limit=250&page=2",
    ]);
    expect(result.pages).toBe(2);
    expect(result.available).toBe(0);
    expect(JSON.parse(await readFile(join(folder, "products-page-1.json"), "utf8")).products).toEqual(pageOne);
    expect(JSON.parse(await readFile(join(folder, "products-page-2.json"), "utf8")).products).toEqual(pageTwo);
    const saved = JSON.parse(await readFile(catalog, "utf8"));
    expect(saved.content.example.editions).toEqual(
      JSON.parse(original).content.example.editions.map((edition: object) => ({ ...edition, shop: "out-of-stock" })),
    );
    expect(saved.shopUpdated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

it("preserves each version when shop copy and handles change on the same day", async () => {
  await fixture(async ({ root: workspace, catalog, folder }) => {
    const root = dirname(catalog);
    const listingPath = join(root, "shop-listing-descriptions.json");
    const pagePath = join(folder, "products-page-2.json");
    const previous = { ...product, handle: "previous", title: "Previous" };
    const archived = { title: "Example", html: "<p>Archived details</p>", capturedOn: "2026-10-06" };
    const archiveFolder = join(workspace, "local-data/kdm-catalog/archives");
    await mkdir(archiveFolder, { recursive: true });
    await writeFile(
      join(archiveFolder, "unlinked-shop-listings-prior.json"),
      JSON.stringify({ capturedOn: archived.capturedOn, listings: { example: archived } }),
      "utf8",
    );
    const original = { ...product, description: "<p>Earlier details</p>" };
    await writeFile(pagePath, JSON.stringify({ products: [original, previous] }), "utf8");
    await utimes(pagePath, pageDate, pageDate);
    await refreshAvailability({ catalog, client: noNetwork });
    const first = JSON.parse(await readFile(listingPath, "utf8"));
    expect(first.listings.example).toEqual({ title: "Example", html: "<p>Earlier details</p>", history: [archived] });

    const updated = { ...product, description: "<h6>Current details</h6>" };
    await writeFile(pagePath, JSON.stringify({ products: [updated, previous] }), "utf8");
    await utimes(pagePath, pageDate, pageDate);
    const result = await refreshAvailability({ catalog, client: noNetwork });
    expect(result.shopChanged).toBe(0);
    const second = JSON.parse(await readFile(listingPath, "utf8"));
    expect(Object.keys(second.listings.example.history[0])).toEqual(["title", "capturedOn", "html"]);
    expect(second.listings.example).toEqual({
      title: "Example",
      html: "<h3>Current details</h3>",
      history: [{ title: "Example", html: "<p>Earlier details</p>", capturedOn: "2026-10-06" }, archived],
    });

    const added = { ...product, handle: "added", title: "Added" };
    const latest = { ...product, description: "<p>Latest details</p>" };
    await writeFile(pagePath, JSON.stringify({ products: [latest, added] }), "utf8");
    await utimes(pagePath, pageDate, pageDate);
    await refreshAvailability({ catalog, client: noNetwork });
    expect(JSON.parse(await readFile(listingPath, "utf8"))).toEqual({
      capturedOn: "2026-10-06",
      listings: {
        example: {
          title: "Example",
          html: "<p>Latest details</p>",
          history: [
            { title: "Example", html: "<h3>Current details</h3>", capturedOn: "2026-10-06" },
            { title: "Example", html: "<p>Earlier details</p>", capturedOn: "2026-10-06" },
            archived,
          ],
        },
      },
    });
  });
});

it("reports a malformed legacy shop archive before publishing", async () => {
  await fixture(async ({ root, catalog, original }) => {
    const archiveFolder = join(root, "local-data/kdm-catalog/archives");
    const archive = join(archiveFolder, "unlinked-shop-listings-broken.json");
    await mkdir(archiveFolder, { recursive: true });
    await writeFile(archive, "{", "utf8");
    await expect(refreshAvailability({ catalog, client: noNetwork })).rejects.toThrow(`Invalid shop listing archive at ${archive}`);
    await expect(readFile(join(dirname(catalog), "shop-listing-descriptions.json"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readFile(catalog, "utf8")).toBe(original);
  });
});

it("missing page two never triggers a fallback request or changes the catalog", async () => {
  await fixture(async ({ catalog, folder, original }) => {
    await unlink(join(folder, "products-page-2.json"));
    await expect(refreshAvailability({ catalog, client: noNetwork })).rejects.toThrow("catalog:availability --fetch");
    expect(await readFile(catalog, "utf8")).toBe(original);
  });
});

it("a failed second download preserves both cached pages and catalog", async () => {
  await fixture(async ({ catalog, folder, original }) => {
    const paths = [1, 2].map((page) => join(folder, "products-page-" + page + ".json"));
    const previous = await Promise.all(paths.map((path) => readFile(path, "utf8")));
    await expect(
      refreshAvailability({
        catalog,
        offline: false,
        client: {
          get: async (url) => {
            if (url.endsWith("page=2")) throw new Error("Download failed");
            return { url, checkedAt: "2026-10-15T00:00:00.000Z", data: { products: [product] } };
          },
        },
      }),
    ).rejects.toThrow("Download failed");
    expect(await Promise.all(paths.map((path) => readFile(path, "utf8")))).toEqual(previous);
    expect(await readFile(catalog, "utf8")).toBe(original);
  });
});

it("incomplete variant availability cannot overwrite the catalog", async () => {
  await fixture(async ({ catalog, folder, original }) => {
    const incomplete = structuredClone(product);
    Reflect.deleteProperty(incomplete.variants[1], "available");
    await writeFile(join(folder, "products-page-2.json"), JSON.stringify({ products: [incomplete] }));
    await expect(refreshAvailability({ catalog, client: noNetwork })).rejects.toThrow("Missing variant availability on page 2");
    expect(await readFile(catalog, "utf8")).toBe(original);
  });
});

it("downloads and saves page three only when page two is full", async () => {
  await fixture(async ({ catalog, folder }) => {
    const urls: string[] = [];
    const otherProducts = Array.from({ length: 250 }, (_, index) => ({
      ...product,
      id: index + 2,
      handle: "other-" + index,
    }));
    const result = await refreshAvailability({
      catalog,
      offline: false,
      client: {
        get: async (url) => {
          urls.push(url);
          const products = url.endsWith("page=2") ? otherProducts : url.endsWith("page=3") ? [product] : [];
          return { url, checkedAt: "2026-10-15T00:00:00.000Z", data: { products } };
        },
      },
    });
    expect(urls.at(-1)).toBe("https://shop.kingdomdeath.com/products.json?limit=250&page=3");
    expect(result.pages).toBe(3);
    expect(JSON.parse(await readFile(join(folder, "products-page-3.json"), "utf8")).products).toEqual([product]);
    const offline = await readSnapshot({ catalog, client: noNetwork });
    expect(offline.pages).toBe(3);
    expect(offline.products.at(-1)?.handle).toBe(product.handle);
    expect(JSON.parse(await readFile(catalog, "utf8")).content.example.editions[1].shop).toBe("in-stock");
  });
});

it("refuses a potentially truncated snapshot when page three is also full", async () => {
  await fixture(async ({ catalog, original }) => {
    const urls: string[] = [];
    await expect(
      refreshAvailability({
        catalog,
        offline: false,
        client: {
          get: async (url) => {
            urls.push(url);
            return { url, checkedAt: "2026-10-15T00:00:00.000Z", data: { products: Array.from({ length: 250 }, () => product) } };
          },
        },
      }),
    ).rejects.toThrow("exceeds three pages");
    expect(urls).toHaveLength(3);
    expect(await readFile(catalog, "utf8")).toBe(original);
  });
});

it("reads a normalized snapshot without publishing downloaded pages", async () => {
  await fixture(async ({ catalog, folder, original }) => {
    const paths = [1, 2].map((page) => join(folder, "products-page-" + page + ".json"));
    const previous = await Promise.all(paths.map((path) => readFile(path, "utf8")));
    const result = await readSnapshot({
      catalog,
      offline: false,
      client: {
        get: async (url) => ({ url, checkedAt: "2026-10-15T00:00:00.000Z", data: { products: url.endsWith("page=1") ? [product] : [] } }),
      },
    });
    expect(result.products[0]?.variants[0]?.price).toBe(7000);
    expect(result.files).toHaveLength(2);
    expect(result.baselines.map((baseline) => baseline.text)).toEqual(previous);
    expect(await Promise.all(paths.map((path) => readFile(path, "utf8")))).toEqual(previous);
    expect(await readFile(catalog, "utf8")).toBe(original);
  });
});

it("dates saved snapshots using their oldest page", async () => {
  await fixture(async ({ catalog, folder }) => {
    await utimes(join(folder, "products-page-1.json"), new Date("2026-10-01T00:00:00.000Z"), new Date("2026-10-01T00:00:00.000Z"));
    const result = await readSnapshot({ catalog, client: noNetwork });
    expect(result.checkedAt).toBe("2026-10-01T00:00:00.000Z");
    expect(result.files).toEqual([]);
  });
});

it("preserves concurrent snapshot edits before publication", async () => {
  await fixture(async ({ catalog, folder, original }) => {
    const edited = JSON.stringify({ products: [], edited: true });
    await expect(
      refreshAvailability({
        catalog,
        offline: false,
        client: {
          get: async (url) => {
            if (url.endsWith("page=2")) await writeFile(join(folder, "products-page-1.json"), edited);
            return { url, checkedAt: "2026-10-15T00:00:00.000Z", data: { products: url.endsWith("page=1") ? [product] : [] } };
          },
        },
      }),
    ).rejects.toThrow("Saved shop snapshot changed");
    expect(await readFile(catalog, "utf8")).toBe(original);
    expect(await readFile(join(folder, "products-page-1.json"), "utf8")).toBe(edited);
  });
});

it("validates the full catalog before publishing downloaded caches", async () => {
  await fixture(async ({ catalog, folder }) => {
    const invalid = JSON.parse(await readFile(catalog, "utf8"));
    invalid.content.example.requires = ["missing-child"];
    const original = JSON.stringify(invalid);
    await writeFile(catalog, original);
    const paths = [1, 2].map((page) => join(folder, "products-page-" + page + ".json"));
    const previous = await Promise.all(paths.map((path) => readFile(path, "utf8")));
    await expect(
      refreshAvailability({
        catalog,
        offline: false,
        client: {
          get: async (url) => ({ url, checkedAt: "2026-10-15T00:00:00.000Z", data: { products: url.endsWith("page=1") ? [product] : [] } }),
        },
      }),
    ).rejects.toThrow("Missing prerequisite");
    expect(await readFile(catalog, "utf8")).toBe(original);
    expect(await Promise.all(paths.map((path) => readFile(path, "utf8")))).toEqual(previous);
  });
});
