import type { Category, Edition, Item } from "#lib/types/index.ts";

export type CatalogEntry = Item & { id: string; category: Category };
export type EditionSelection = { item: CatalogEntry; edition: Edition };

export function reviewEditions(item: Item & { category?: string }): Edition[] {
  if (item.editions?.length) return item.editions;

  // Items without catalog editions get one trackable edition named for their category or accessory type.
  let label: Edition["label"] = "Item";
  if (item.category === "bundles") label = "Bundle";
  else if (item.accessoryType === "dice") label = "Dice";
  else if (item.accessoryType === "shirt") label = "Shirts";

  return [
    {
      id: item.category === "bundles" ? "bundle" : "item",
      label,
      format: "physical",
      releaseDate: item.releaseDate,
      releaseWindow: item.releaseWindow,
    },
  ];
}

export function reviewEditionDisplayLabel(item: Pick<Item, "editions">, edition: Edition) {
  if (edition.label !== "Original") return edition.label;
  if ((item.editions?.length ?? 0) > 1) {
    const year = edition.releaseDate?.slice(0, 4) ?? edition.releaseWindow;
    return year ? `${year} Release` : "Edition";
  }
}
