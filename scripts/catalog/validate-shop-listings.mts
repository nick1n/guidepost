import { dirname, join } from "node:path";
import { Schema } from "effect";
import { CatalogInputError } from "./review/schema.mts";
import { captureShopListingOutput, collectionShopListings, syncShopDescriptionReferences } from "./shop-listings.mts";
import { categories, type Catalog, type Edition, type Item, type Mapping } from "./types.mts";

export async function validateShopListings(path: string, catalog: Catalog, mappings: Readonly<Record<string, Mapping>>) {
  const root = dirname(path);
  const { baseline, published } = await captureShopListingOutput(root).catch((cause: unknown) => {
    if (!Schema.isSchemaError(cause)) throw cause;
    throw new CatalogInputError({
      message: `Invalid saved shop descriptions in ${join(root, "shop-listing-descriptions.json")}.\n${cause.message}`,
      cause,
    });
  });
  const descriptionPath = baseline.path;
  const expected = structuredClone(catalog);
  if (published) {
    const projected = collectionShopListings(published, catalog, mappings);
    for (const [target, aliases] of Object.entries(published.historical ?? {})) {
      const expectedAliases = projected.historical?.[target];
      if (!aliases.length)
        throw new CatalogInputError({ message: `${descriptionPath} has an empty historical list for "${target}".`, cause: undefined });
      const seen = new Set<string>();
      for (const alias of aliases) {
        let problem: string | undefined;
        if (!Object.hasOwn(published.listings, alias)) problem = "has no saved listing";
        else if (!published.listings[alias]?.html.trim()) problem = "has a blank saved description";
        else if (!expectedAliases?.includes(alias)) problem = "does not resolve to this current handle";
        else if (seen.has(alias)) problem = "appears more than once";
        if (problem) {
          throw new CatalogInputError({
            message: `${descriptionPath} historical reference "${target}" -> "${alias}" ${problem}.`,
            cause: undefined,
          });
        }
        seen.add(alias);
      }
    }
    syncShopDescriptionReferences(expected, published, mappings);
  }

  function checkReferences(record: Item | Edition, expectedRecord: Item | Edition, id: string) {
    const location = record.handle ? `${id} (handle "${record.handle}")` : id;
    for (const descriptionId of record.shopDescriptionIds ?? []) {
      let problem: string | undefined;
      if (!published) problem = `${descriptionPath} is missing`;
      else if (!Object.hasOwn(published.listings, descriptionId)) problem = `"${descriptionId}" has no saved listing in ${descriptionPath}`;
      else if (!published.listings[descriptionId]?.html.trim())
        problem = `"${descriptionId}" has a blank saved description in ${descriptionPath}`;
      if (problem)
        throw new CatalogInputError({
          message: `${path} has an invalid shopDescriptionIds reference on ${location}. ${problem}.`,
          cause: undefined,
        });
    }
    if (published && JSON.stringify(record.shopDescriptionIds) !== JSON.stringify(expectedRecord.shopDescriptionIds)) {
      const expectedIds = expectedRecord.shopDescriptionIds ? JSON.stringify(expectedRecord.shopDescriptionIds) : "the field to be omitted";
      throw new CatalogInputError({
        message: `${path} has an incorrect shopDescriptionIds list on ${location}. Expected ${expectedIds} from ${descriptionPath}.`,
        cause: undefined,
      });
    }
  }

  for (const category of categories) {
    for (const [id, item] of Object.entries(catalog[category])) {
      const expectedItem = expected[category][id]!;
      checkReferences(item, expectedItem, `${category}/${id}`);
      item.editions?.forEach((edition, index) => {
        checkReferences(edition, expectedItem.editions![index]!, `${category}/${id}/${edition.id}`);
      });
    }
  }
}
