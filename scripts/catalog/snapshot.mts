import { readOptional } from "#scripts/read-optional.mts";
import { stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { catalogCache } from "./paths.mts";
import { ShopClient, shopProduct } from "./shop.mts";
import type { Product } from "./types.mts";

const pageSize = 250;
export const productsPageUrl = (page: number) => `https://shop.kingdomdeath.com/products.json?limit=${pageSize}&page=${page}`;

export interface SnapshotOptions {
  catalog?: string;
  offline?: boolean;
  signal?: AbortSignal;
  client?: Pick<ShopClient, "get">;
}

/** Read two shop pages, plus a third when page two is full. */
export async function readSnapshot(options: SnapshotOptions = {}) {
  options.signal?.throwIfAborted();
  const path = resolve(options.catalog ?? "static/kdm/catalog/data.json");
  const offline = options.offline !== false;
  const folder = join(catalogCache(dirname(path)), "shopify-products");
  const client = options.client ?? new ShopClient({ refresh: true, signal: options.signal });
  const files: { path: string; json: object }[] = [];
  const baselines: { path: string; text: string | undefined; message: string }[] = [];
  const products: Product[] = [];
  const cacheTimes: number[] = [];
  const maxPages = 3;
  let pages = 0;
  for (const page of [1, 2, 3]) {
    options.signal?.throwIfAborted();
    const cachePath = join(folder, `products-page-${page}.json`);
    const text = await readOptional(cachePath);
    baselines.push({ path: cachePath, text, message: "Saved shop snapshot changed during refresh; rerun to preserve those edits." });
  }
  for (const [index, baseline] of baselines.entries()) {
    const page = index + 1;
    const { path: cachePath, text } = baseline;
    options.signal?.throwIfAborted();
    if (offline && text === undefined) throw new Error(`No saved shop page ${page}; run pnpm catalog:availability --fetch to download it.`);
    const raw: unknown = offline ? JSON.parse(text ?? "") : (await client.get(productsPageUrl(page))).data;
    if (!raw || typeof raw !== "object" || !("products" in raw) || !Array.isArray(raw.products))
      throw new Error(`Invalid products page ${page}; catalog availability was not changed.`);
    if (offline) cacheTimes.push((await stat(cachePath)).mtimeMs);
    const pageProducts: unknown[] = raw.products;
    if (pageProducts.length > pageSize)
      throw new Error(`Products page ${page} exceeds ${pageSize} products; catalog availability was not changed.`);
    if (page === maxPages && pageProducts.length === pageSize)
      throw new Error("Shop snapshot exceeds three pages; catalog availability was not changed.");
    const normalized = pageProducts.map((value) => shopProduct(value, "json"));
    if (
      normalized.some((product) => !product.variants.length || product.variants.some((variant) => typeof variant.available !== "boolean"))
    )
      throw new Error(`Missing variant availability on page ${page}; catalog availability was not changed.`);
    if (!offline) files.push({ path: cachePath, json: raw });
    products.push(...normalized);
    pages = page;
    if (page >= 2 && pageProducts.length < pageSize) break;
  }
  if (!products.length) throw new Error("Shop returned no products; catalog availability was not changed.");
  const checkedAt = new Date(offline ? Math.min(...cacheTimes) : Date.now()).toISOString();
  return { products, checkedAt, files, baselines: baselines.slice(0, pages), pages, folder };
}
