import { normalizeWhitespace } from "#lib/helpers.ts";
import { releaseColumns, sheets, type MappingRow, type WorkbookSheet } from "#lib/types/workbook.ts";
import type { CellValue, Sheet } from "read-excel-file/universal";
import { miniatureLayout, templateLayout } from "./template-layout.ts";

const nameHeadings = { "KDM Miniatures": "Model", "Shirt Catalog": "Shirts", "Dice Catalog": "Death Dice" } as const;
const miniatureHeadings = {
  [miniatureLayout.material]: "materials released",
  [miniatureLayout.ownedMaterials]: "in collection",
  [miniatureLayout.wishedMaterials]: "want",
  [miniatureLayout.copyNumber]: "copy #",
  [miniatureLayout.runSize]: "fr #",
  [releaseColumns[0]]: "first run",
  [releaseColumns[1]]: "encore",
  [releaseColumns[2]]: "general",
};

function cellText(value: CellValue | null | undefined) {
  return typeof value === "string" ? normalizeWhitespace(value) : "";
}

function columnIndex(column: string) {
  return column.charCodeAt(0) - 65;
}

export function columnLetter(index: number) {
  let column = "";
  for (let position = index + 1; position > 0; position = Math.floor((position - 1) / 26)) {
    column = String.fromCharCode(65 + ((position - 1) % 26)) + column;
  }
  return column;
}

function legacyCandidate(sheet: Sheet, name: WorkbookSheet, mappedByName: ReadonlyMap<string, MappingRow[]>) {
  const layout = templateLayout(name);
  const header = nameHeadings[name];
  const nameColumn = columnIndex(layout.name);
  const expectedRow = layout.firstProductRow - 2;
  const candidates = sheet.data.flatMap((line, row) => {
    const headings = line.map((value) => cellText(value).toLowerCase());
    const productColumn = headings.indexOf(header.toLowerCase());
    if (productColumn === -1 || headings.lastIndexOf(header.toLowerCase()) !== productColumn) return [];
    const canonical = sheet.sheet === name && row === expectedRow && productColumn === nameColumn;
    const miniature = layout.kind === "miniatures";
    const knownProduct = () => sheet.data.slice(row + 1).some((line) => mappedByName.has(cellText(line[productColumn])));
    const distinctive =
      !miniature ||
      headings.includes(miniatureHeadings.H) ||
      headings.includes(miniatureHeadings.L) ||
      (headings.includes(miniatureHeadings.M) && headings.includes(miniatureHeadings.N)) ||
      (headings.includes(miniatureHeadings.I) && headings.includes(miniatureHeadings.J));
    const minimal = canonical && headings.filter(Boolean).length === 1;
    if (!minimal && (!distinctive || (!canonical && !knownProduct()))) return [];
    return [{ row, headings, productColumn, canonical }];
  });
  if (candidates.length !== 1) return;
  const { row, headings, productColumn, canonical } = candidates[0];
  return { sheet, name, row, headings, productColumn, canonical, mappedByName };
}

type Candidate = NonNullable<ReturnType<typeof legacyCandidate>>;

interface LegacySheet extends Sheet {
  sheet: WorkbookSheet;
  sourceSheet: string;
  sourceRows: ReadonlyMap<number, number>;
  sourceColumns: ReadonlyMap<string, string>;
}

function normalizeSheet(candidate: Candidate, mapped: readonly MappingRow[], warnings: string[]): LegacySheet {
  const { sheet, name, row, headings, productColumn, canonical, mappedByName } = candidate;
  const layout = templateLayout(name);
  const nameColumn = columnIndex(layout.name);
  const ownedColumn = columnIndex(layout.owned);
  const headerRow = layout.firstProductRow - 2;
  const columns = new Map([[nameColumn, productColumn]]);
  const fields = {
    [layout.owned]: "owned",
    ...(layout.kind === "miniatures" ? miniatureHeadings : {}),
  };
  const reports: string[] = [];

  for (const [column, heading] of Object.entries(fields)) {
    const index = headings.indexOf(heading);
    if (index === -1) continue;
    if (headings.lastIndexOf(heading) === index) columns.set(columnIndex(column), index);
    else reports.push(`Skipped the ${heading} column on ${sheet.sheet}. The heading appeared more than once.`);
  }

  const sourceRows = sheet.data.slice(row + 1);
  // Older miniature lists put an unlabeled checkbox after Model and leave the leading column empty.
  if (!headings.includes("owned")) {
    const left = productColumn - 1;
    const right = productColumn + 1;
    if (
      layout.kind === "miniatures" &&
      columns.has(columnIndex(layout.material)) &&
      !headings[right] &&
      sourceRows.every((line) => line[left] == null) &&
      sourceRows.some((line) => typeof line[right] === "boolean") &&
      sourceRows.every((line) => line[right] == null || typeof line[right] === "boolean")
    ) {
      columns.set(ownedColumn, right);
    } else if (left >= 0 && !headings[left]) columns.set(ownedColumn, left);
  }
  if (layout.kind === "miniatures" && !headings.includes("copy #")) {
    const run = columns.get(columnIndex(layout.runSize));
    if (run !== undefined && run > 0 && run - 1 !== columns.get(ownedColumn) && !headings[run - 1])
      columns.set(columnIndex(layout.copyNumber), run - 1);
  }

  const positional = canonical && reports.length === 0 && [...columns].every(([destination, source]) => destination === source);
  if (positional) {
    for (const column of Object.keys(fields)) {
      const index = columnIndex(column);
      if (!columns.has(index) && !headings[index]) columns.set(index, index);
    }
  }
  warnings.push(...reports);

  const mappedByRow = new Map(mapped.map((entry) => [entry.row - 1, entry.name]));
  const countByName = new Map<string, number>();
  let sameOrder = row === headerRow;
  sourceRows.forEach((line, offset) => {
    const product = cellText(line[productColumn]);
    if (!mappedByName.has(product)) return;
    countByName.set(product, (countByName.get(product) ?? 0) + 1);
    if (mappedByRow.get(row + 1 + offset) !== product) sameOrder = false;
  });

  const data: Sheet["data"] = Array.from({ length: headerRow + 1 }, () => []);
  data[headerRow][nameColumn] = nameHeadings[name];
  const sourceRowNumbers = new Map<number, number>();
  const unmatched: { index: number; original: number; line: Sheet["data"][number] }[] = [];
  const place = (index: number, original: number, line: Sheet["data"][number]) => {
    data[index] = line;
    sourceRowNumbers.set(index + 1, original + 1);
  };
  sourceRows.forEach((line, offset) => {
    const product = cellText(line[productColumn]);
    const current = headerRow + 1 + offset;
    const original = row + 1 + offset;
    const matches = mappedByName.get(product);
    const normalized = Array<CellValue | null>(layout.kind === "miniatures" ? columnIndex(releaseColumns[2]) + 1 : nameColumn + 1).fill(
      null,
    );
    for (const [destination, source] of columns) normalized[destination] = line[source] ?? null;
    if (matches?.length === 1 && countByName.get(product) === 1) place(matches[0].row - 1, original, normalized);
    else if (sameOrder && mappedByRow.get(current) === product) place(current, original, normalized);
    else if (normalized.some((value) => value !== null)) unmatched.push({ index: current, original, line: normalized });
  });

  // Leave rejected products for the legacy reader to report. Never let them occupy a matching source row.
  let extra = Math.max(sourceRows.length + headerRow + 1, ...mapped.map(({ row }) => row));
  for (const { index, original, line } of unmatched) {
    if (!data[index] && mappedByRow.get(index) !== cellText(line[nameColumn])) place(index, original, line);
    else place(extra++, original, line);
  }
  return {
    sheet: name,
    data,
    sourceSheet: sheet.sheet,
    sourceRows: sourceRowNumbers,
    sourceColumns: new Map([...columns].map(([canonical, physical]) => [columnLetter(canonical), columnLetter(physical)])),
  };
}

export function legacySheets(workbook: Sheet[], warnings: string[], mapping: readonly MappingRow[]): LegacySheet[] {
  return sheets.flatMap((name) => {
    const mapped = mapping.filter((entry) => entry.sheet === name);
    const names = Map.groupBy(mapped, (entry) => entry.name);
    const candidates = workbook.map((sheet) => legacyCandidate(sheet, name, names)).filter((candidate) => candidate !== undefined);
    if (candidates.length > 1) {
      warnings.push(`Skipped ${name}. More than one tab matched the KDM Collection Sheets layout.`);
      return [];
    }
    if (candidates[0]) return [normalizeSheet(candidates[0], mapped, warnings)];
    if (workbook.some((sheet) => sheet.sheet === name))
      warnings.push(`Skipped ${name}. The column headings did not match KDM Collection Sheets.`);
    return [];
  });
}
