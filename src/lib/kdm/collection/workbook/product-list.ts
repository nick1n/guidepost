import type { Sheet } from "read-excel-file/universal";
import { reviewEditions, reviewShopUrl, reviewEditionDisplayLabel, type CatalogEntry } from "#lib/catalog-view.ts";
import { normalizeWhitespace } from "#lib/helpers.ts";
import { skippedRow } from "../state/collection-transfer.ts";
import type { Draft } from "./template-import.ts";
import { listIntent, listLayout } from "./list-layout.ts";

function productName(value: string) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

function shopHandle(value: unknown) {
  if (typeof value !== "string") return;
  return /^https?:\/\/shop\.kingdomdeath\.com\/products\/([\w-]+)\/?(?:[?#].*)?$/iu.exec(value.trim())?.[1]?.toLowerCase();
}

export function readProductLists(workbook: Sheet[], items: readonly CatalogEntry[], warnings: string[]) {
  const lists = workbook.flatMap((tab) => {
    const layout = listLayout(tab);
    return layout ? [{ tab, layout }] : [];
  });
  if (!lists.length) return;

  const products = items.flatMap((item) =>
    reviewEditions(item)
      .filter((edition) => !edition.includedOnly)
      .map((edition) => ({
        name: productName(item.name),
        release: productName(item.name + " " + edition.label),
        edition: productName(edition.label),
        handle: shopHandle(reviewShopUrl(item, edition)),
        option: {
          contentId: item.id,
          editionId: edition.id,
          label: item.name + " (" + (reviewEditionDisplayLabel(item, edition) ?? edition.label) + ")",
        },
      })),
  );
  const names = Map.groupBy(products, (product) => product.name);
  const releases = Map.groupBy(products, (product) => product.release);
  const links = Map.groupBy(products, (product) => product.handle);
  const drafts: Draft[] = [];
  const wishes = new Set<string>();

  for (const { tab, layout } of lists) {
    tab.data.forEach((cells, index) => {
      if (index < layout.start) return;
      const row = index + 1;
      const value = cells[layout.name];
      const name = typeof value === "string" ? normalizeWhitespace(value) : "";
      const handles = new Set(cells.map(shopHandle).filter((value) => value !== undefined));
      if (!name && !handles.size && ![layout.owned, layout.wanted, layout.status, layout.priority].some((column) => cells[column])) return;
      const skip = (reason: string) => warnings.push(skippedRow(tab.sheet, row, name, reason));
      const selection = listIntent(layout, cells);
      if (!selection) return;
      if (selection.warning) return skip(selection.warning);
      const { owned } = selection;
      if (!name) return skip("The product name is missing.");
      if (handles.size > 1) return skip("Multiple shop links.");

      const key = productName(name);
      const named = names.get(key) ?? releases.get(key);
      const [handle] = handles;
      const linked = handle ? links.get(handle) : undefined;
      let matches = linked ?? named;
      if (linked && named) {
        matches = linked.filter((product) => named.includes(product));
        if (!matches.length) return skip("The name and shop link identify different products.");
      }
      if (!matches?.length) return skip("No matching catalog product.");
      const edition = String(cells[layout.edition] ?? "").trim();
      if (edition) {
        const label = productName(edition);
        matches = matches.filter((product) => product.edition === label || productName(product.option.editionId) === label);
        if (!matches.length) return skip("No matching edition for " + edition + ".");
      }

      const options = matches.map(({ option }) => option);
      if (!owned) {
        const identity = JSON.stringify(options);
        if (wishes.has(identity)) return;
        wishes.add(identity);
      }
      const sameProduct = options.every((option) => option.contentId === options[0].contentId);
      const preferred = options.find((option) =>
        sameProduct ? option.editionId === "encore" : option.contentId === "core" && option.editionId === "sim",
      );
      const { contentId, editionId } = preferred ?? options[0];
      drafts.push({
        id: JSON.stringify([tab.sheet, row]),
        row: {
          sheet: "Guidepost collection",
          sourceSheet: tab.sheet,
          row,
          name,
          contentId,
          editionId,
          // The transfer planner clears wishes after merging all rows for the same acquisition.
          ...(owned ? { owned: true, missing: false } : { wished: true }),
        },
        options: options.length > 1 ? options : [],
        ...(options.length > 1 && preferred ? { defaultSelection: JSON.stringify(preferred) } : {}),
        hint: tab.sheet + ", row " + row,
      });
    });
  }
  return drafts;
}
