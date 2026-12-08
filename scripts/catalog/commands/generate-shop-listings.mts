import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { captureMappings } from "../inputs.mts";
import { publishFiles } from "../publication.mts";
import { buildShopListings, captureShopListingOutput, planShopListingPublication } from "../shop-listings.mts";
import { readSnapshot } from "../snapshot.mts";
import type { Catalog } from "../types.mts";

const root = "static/kdm/catalog";
const catalogPath = join(root, "data.json");
const [output, { products, checkedAt, baselines }, original, mappingInput] = await Promise.all([
  captureShopListingOutput(root),
  readSnapshot({ catalog: catalogPath }),
  readFile(catalogPath, "utf8"),
  captureMappings(root),
]);
const catalog: Catalog = JSON.parse(original);
const {
  files,
  referencesChanged,
  baselines: archives,
} = await planShopListingPublication(root, catalog, mappingInput.mappings, output.published, buildShopListings(products, checkedAt));
await publishFiles([...files, ...(referencesChanged ? [{ path: catalogPath, json: catalog }] : [])], {
  baselines: [
    ...baselines,
    ...archives,
    output.baseline,
    { path: mappingInput.path, text: mappingInput.text, message: "Mappings changed during publication; rerun to preserve those edits." },
    { path: catalogPath, text: original, message: "Catalog changed during publication; rerun to preserve those edits." },
  ],
});
console.log(`Published shop descriptions from the ${checkedAt.slice(0, 10)} snapshot (${products.length} products).`);
