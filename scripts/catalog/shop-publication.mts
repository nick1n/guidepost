import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { availabilityFromUrls } from "./availability.mts";
import { captureMappings, captureWorkbookInputs } from "./inputs.mts";
import { organizeCatalog } from "./order.mts";
import { catalogTemp } from "./paths.mts";
import { publishFiles, type PublicationFile } from "./publication.mts";
import { buildShopListings, captureShopListingArchives, captureShopListingOutput, planShopListingFiles } from "./shop-listings.mts";
import { readSnapshot, type SnapshotOptions } from "./snapshot.mts";
import type { Catalog } from "./types.mts";
import { validateCatalog } from "./validate.mts";

async function captureShopInputs(options: SnapshotOptions) {
  options.signal?.throwIfAborted();
  const path = resolve(options.catalog ?? "static/kdm/catalog/data.json");
  const root = dirname(path);
  const schemaPath = join(root, "data.schema.json");
  const [original, schemaText, mappingInput, [workbookMap, workbookSchema], output] = await Promise.all([
    readFile(path, "utf8"),
    readFile(schemaPath, "utf8"),
    captureMappings(root),
    captureWorkbookInputs(root),
    captureShopListingOutput(root),
  ]);
  const catalog: Catalog = JSON.parse(original);
  const shop = await readSnapshot({ ...options, catalog: path });
  const { mappings } = mappingInput;
  const { archived, baselines: archiveBaselines } = await captureShopListingArchives(root, catalog, mappings);
  const baselines = [
    { path, text: original, message: "Catalog changed during publication; rerun to preserve those edits." },
    { path: schemaPath, text: schemaText, message: "Schema changed during publication; rerun to preserve those edits." },
    { path: mappingInput.path, text: mappingInput.text, message: "Mappings changed during publication; rerun to preserve those edits." },
    ...shop.baselines,
    ...archiveBaselines,
    workbookMap,
    workbookSchema,
    output.baseline,
  ];
  return {
    root,
    path,
    catalog,
    mappings,
    shop,
    previousListings: output.published,
    archived,
    validation: { schemaText, workbookMapText: workbookMap.text },
    baselines,
  };
}

type ShopInputs = Awaited<ReturnType<typeof captureShopInputs>>;
type ShopPlan = { catalog: Catalog; files: readonly PublicationFile[] };

function planDescriptions(input: ShopInputs, catalog: Catalog) {
  const { root, mappings, shop, previousListings, archived } = input;
  return planShopListingFiles(root, catalog, mappings, {
    previous: previousListings,
    observed: buildShopListings(shop.products, shop.checkedAt),
    archived,
  });
}

function planAvailability(input: ShopInputs, offline: boolean) {
  const { path, root, shop, mappings } = input;
  const catalog = structuredClone(input.catalog);
  const result = availabilityFromUrls(catalog, shop.products, shop.checkedAt.slice(0, 10), mappings);
  const { files: descriptions, referencesChanged } = planDescriptions(input, catalog);
  organizeCatalog(catalog);
  const writeCatalog =
    result.changed || result.shopChanged || result.tagsChanged || referencesChanged || catalog.shopUpdated !== input.catalog.shopUpdated;
  return {
    catalog,
    files: [
      ...descriptions,
      ...(writeCatalog ? [{ path, json: catalog }] : []),
      {
        path: join(catalogTemp(root), "reports/availability-refresh.json"),
        json: { checkedAt: shop.checkedAt, offline, pages: shop.pages, products: shop.products.length, ...result },
      },
    ],
    result: { ...result, pages: shop.pages, products: shop.products.length, catalog: path, folder: shop.folder },
  };
}

function planDescriptionRefresh(input: ShopInputs): ShopPlan {
  const catalog = structuredClone(input.catalog);
  const { files, referencesChanged } = planDescriptions(input, catalog);
  return { catalog, files: [...files, ...(referencesChanged ? [{ path: input.path, json: catalog }] : [])] };
}

async function validateAndPublish(input: ShopInputs, plan: ShopPlan, signal?: AbortSignal) {
  signal?.throwIfAborted();
  await validateCatalog(plan.catalog, input.validation);
  await publishFiles([...input.shop.files, ...plan.files], { baselines: input.baselines, signal });
}

export async function refreshAvailability(options: SnapshotOptions = {}) {
  const input = await captureShopInputs(options);
  const plan = planAvailability(input, options.offline !== false);
  await validateAndPublish(input, plan, options.signal);
  return plan.result;
}

export async function generateShopListings(options: Omit<SnapshotOptions, "offline"> = {}) {
  const input = await captureShopInputs({ ...options, offline: true });
  const plan = planDescriptionRefresh(input);
  await validateAndPublish(input, plan, options.signal);
  return { checkedAt: input.shop.checkedAt, products: input.shop.products.length };
}
