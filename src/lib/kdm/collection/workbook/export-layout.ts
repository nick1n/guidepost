import type { Sheet } from "read-excel-file/universal";
import { normalizeWhitespace } from "#lib/helpers.ts";
import { templateMarker, type Metadata } from "#lib/types/workbook.ts";
import { accessoryLayout, miniatureLayout, simulatorLayout, templateLayout } from "./template-layout.ts";

// A sort or a column insertion can move the hidden cells along with the visible table.
export function metadataLocation(sheet: Sheet) {
  for (const [index, cells] of sheet.data.entries()) {
    const column = cells.indexOf(templateMarker);
    if (column >= 0) return { column, start: index + 1 };
    const data = cells.findIndex(
      (value) =>
        typeof value === "string" && value.startsWith('{"name":') && value.includes('"entries":[') && value.includes('"baseline":{'),
    );
    if (data >= 0) return { column: data, start: index };
  }
}

const miniatureHeaders = {
  A: ["owned", "own"],
  B: ["model", "product", "name"],
  H: ["materials released", "material"],
  I: ["in collection"],
  J: ["want", "wanted", "wishlist"],
  K: ["copy #", "copy number"],
  L: ["fr #"],
  M: ["first run"],
  N: ["encore"],
  O: ["general"],
};
const simulatorHeaders = { A: ["owned", "own"], B: ["product", "name"], C: ["wanted", "want", "wishlist"] };
const accessoryHeaders = { B: ["owned", "own"], C: ["shirts", "death dice", "product", "name"] };

export function visibleExport(sheet: Sheet) {
  for (const [index, row] of sheet.data.slice(0, 20).entries()) {
    const labels = new Set(row.map((value) => (typeof value === "string" ? normalizeWhitespace(value).toLowerCase() : "")));
    const has = (...titles: string[]) => titles.every((title) => labels.has(title));
    const first = index + 2;
    const releases = ["first run", "encore", "general"].filter((label) => labels.has(label));
    if (
      has("model") &&
      (has("in collection", "want", "release", "year") ||
        (releases.length && (has("copy #") || has("owned", "materials released") || has("owned", "in collection"))))
    )
      return { first, layout: miniatureLayout };
    if (has("owned") && (has("shirts") || has("death dice"))) return { first, layout: accessoryLayout };
    if (has("product", "owned", "wanted") && (has("release date", "gameplay") || has("type", "msrp", "gameplay")))
      return { first, layout: simulatorLayout };
  }
}

export function exportLayout(
  sheet: Sheet,
  first: number,
  sample: Metadata | undefined,
  warnings: string[],
  fallback = templateLayout(sheet.sheet),
) {
  const baseline = sample?.baseline ?? {};
  const rows = sheet.data
    .slice(0, first - 1)
    .map((row) => row.map((value) => (typeof value === "string" ? normalizeWhitespace(value).toLowerCase() : "")));
  let layout = fallback;
  if ("H" in baseline || "K" in baseline || "I" in baseline) layout = miniatureLayout;
  else if ("C" in baseline && "A" in baseline) layout = simulatorLayout;
  else if ("B" in baseline) layout = accessoryLayout;

  let fields: Record<string, string[]> = accessoryHeaders;
  if (layout.kind === "miniatures") fields = miniatureHeaders;
  if (layout.kind === "simulator") fields = simulatorHeaders;
  const labels = new Set(Object.values(fields).flat());
  const score = (row: string[]) => row.filter((value) => labels.has(value)).length;
  const header = rows.reduce<string[]>((best, row) => (score(row) > score(best) ? row : best), []);
  const columns = new Map<string, number>();
  for (const [column, names] of Object.entries(fields)) {
    const matches = header.flatMap((value, index) => (names.includes(value) ? [index] : []));
    if (matches.length === 1) columns.set(column, matches[0]);
    if (matches.length > 1) warnings.push(`Ignored duplicate ${names[0]} columns on ${sheet.sheet}.`);
  }

  // Early exports left the checkbox and copy headings blank. Only use an unlabeled
  // neighbor when its contents fit the field, never a different labeled column.
  function previous(column: string, anchor: string, valid: (value: unknown) => boolean) {
    const index = (columns.get(anchor) ?? 0) - 1;
    if (index < 0 || header[index] || header.some((name) => fields[column].includes(name))) return;
    if (sheet.data.slice(first - 1).some((row) => valid(row[index]))) columns.set(column, index);
  }
  if (layout.kind !== "simulator") {
    previous(layout.owned, layout.name, (value) => typeof value === "boolean" || value === 0 || value === 1);
  }
  if (layout.kind === "miniatures") {
    previous(
      layout.copyNumber,
      layout.runSize,
      (value) => typeof value === "number" || (typeof value === "string" && /^\d+$/u.test(value)),
    );
    // Minimal exports predate the labeled table. Keep their original cell coordinates.
    if (score(header) <= 1 && (columns.get(layout.name) === 1 || !score(header)) && !("H" in baseline)) {
      for (const column of Object.keys(fields)) columns.set(column, column.charCodeAt(0) - 65);
    }
  }
  return { layout, columns };
}
