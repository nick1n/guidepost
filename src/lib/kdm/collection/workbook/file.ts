import { downloadBlob } from "#lib/browser.ts";
import { normalizeWhitespace } from "#lib/helpers.ts";
import type { CellValue, Sheet } from "read-excel-file/universal";
import { Effect, Result, Schema } from "effect";
import mappingJson from "#static/kdm/catalog/workbook-map.json";
import {
  sheets,
  releaseColumns,
  workbookLocator,
  CollectionWorkbookRowsSchema,
  MetadataSchema,
  metadataColumn,
  templateMarker,
  type MappingRow,
  type WorkbookRow,
  type ReleaseColumn,
  type CollectionWorkbookRow,
  type Metadata,
} from "#lib/types/workbook.ts";
import { invalidSpreadsheet, skippedRow, prepareWorkbookMapping, TransferError } from "../state/collection-transfer.ts";
import { collectionKey, CopyNumberSchema } from "#lib/types/collection.ts";
import type { CatalogEntry } from "#lib/catalog-view.ts";
import { workbookIdentities } from "./identity.ts";
import { planTemplateImport, type Draft, type TemplateEdit, type TemplateRow } from "./template-import.ts";
import { miniatureLayout, templateLayout } from "./template-layout.ts";

export type { Draft } from "./template-import.ts";

// The product-only mapping loads after a workbook action; the XLSX reader loads only for imports.
const { map: mapping, byLocator: sources } = prepareWorkbookMapping(mappingJson);
export { mapping };
const decodeCopyNumber = Schema.decodeUnknownResult(CopyNumberSchema);
const decodeMetadata = Schema.decodeUnknownResult(Schema.fromJsonString(MetadataSchema), { onExcessProperty: "error" });

export function workbookSource(locator: Pick<WorkbookRow, "sheet" | "row">) {
  return sources.get(workbookLocator(locator));
}

type Selection = Draft["options"][number];
type Cell = { value: CellValue | null | undefined; address: string; sheet: string };

function cell(sheet: Sheet, row: number, column: string): Cell {
  const index = [...column].reduce((index, letter) => index * 26 + letter.charCodeAt(0) - 64, 0);
  return { value: sheet.data[row - 1]?.[index - 1], address: `${column}${row}`, sheet: sheet.sheet };
}

const incompatible = "Choose a KDM Collection Sheets file or a spreadsheet exported by Guidepost.";
const unreadable = "Couldn't open this file. Choose an unencrypted .xlsx file.";

function invalid(message: string, detail?: string) {
  return new TransferError({ operation: "import", reason: "invalid-data", message, ...(detail ? { detail } : {}) });
}

// The parser returns cached formula results and visible text; it never evaluates formulas or follows links.
function text(cell: Cell) {
  const input = cell.value;
  return typeof input === "string" ? normalizeWhitespace(input) : input;
}

function checkbox(cell: Cell, warnings: string[]): boolean | undefined {
  const input = text(cell);
  if (input === null || input === undefined || input === "") return undefined;
  if (input === true || input === 1) return true;
  if (input === false || input === 0) return false;
  if (typeof input === "string") {
    const token = input.toLowerCase();
    if (["true", "yes", "x", "✓", "1"].includes(token)) return true;
    if (["false", "no", "0"].includes(token)) return false;
  }
  warnings.push(`${cell.sheet}, ${cell.address} has an invalid checkbox. Treated as unchecked.`);
  return false;
}

function materialSelection(cell: Cell, warnings: string[]) {
  const input = text(cell);
  if (typeof input === "string" && input !== "") return !["false", "no", "0"].includes(input.toLowerCase());
  return checkbox(cell, warnings);
}

function numericCopyNumber(cell: Cell, warnings: string[]) {
  const input = text(cell);
  if (input === null || input === undefined || input === "") return undefined;
  const number = typeof input === "string" && /^\d+$/u.test(input) ? Number(input) : input;
  const result = decodeCopyNumber(number);
  if (Result.isFailure(result)) {
    warnings.push(`${cell.sheet}, ${cell.address} has an invalid copy number. Treated as blank.`);
    return undefined;
  }
  return result.success;
}

function copyNumber(cell: Cell, warnings: string[]) {
  const input = text(cell);
  if (typeof input === "string" && /^of\s+(?:[\d,]+\*?|\?)$/iu.test(input)) return undefined;
  return numericCopyNumber(cell, warnings);
}

function selections(source: MappingRow, column?: ReleaseColumn): Selection[] {
  if (column) return (source.releaseEditions?.[column] ?? []).map((target) => ({ editionId: target.editionId, releaseColumn: column }));
  const options = new Map<string, Selection>([[source.primary.editionId, { editionId: source.primary.editionId }]]);
  for (const releaseColumn of releaseColumns) {
    for (const target of source.releaseEditions?.[releaseColumn] ?? []) {
      if (!options.has(target.editionId)) options.set(target.editionId, { editionId: target.editionId, releaseColumn });
    }
  }
  return [...options.values()];
}

function readOriginalWorkbook(workbook: Sheet[], warnings: string[]): Draft[] {
  const drafts: Draft[] = [];
  let found = false;
  for (const name of sheets) {
    const sheet = workbook.find((sheet) => sheet.sheet === name);
    if (!sheet) continue;
    const layout = templateLayout(name);
    const miniatures = layout.kind === "miniatures";
    const expected = miniatures ? "Model" : name === "Shirt Catalog" ? "Shirts" : "Death Dice";
    if (text(cell(sheet, layout.firstProductRow - 1, layout.name)) !== expected) {
      warnings.push(`Skipped ${name}. The column headings did not match KDM Collection Sheets.`);
      continue;
    }
    found = true;
    sheet.data.forEach((_line, index) => {
      const number = index + 1;
      if (number < layout.firstProductRow) return;
      const getCell = (column: string) => cell(sheet, number, column);
      const owned = checkbox(getCell(layout.owned), warnings);
      const materialOwned = miniatures ? materialSelection(getCell(layout.ownedMaterials), warnings) : undefined;
      const wished = miniatures ? materialSelection(getCell(layout.wishedMaterials), warnings) : undefined;
      let copy: number | undefined;
      if (miniatures) {
        const numberCell = getCell(layout.copyNumber);
        const input = text(numberCell);
        copy =
          input === null || input === undefined || input === ""
            ? copyNumber(getCell(layout.runSize), warnings)
            : numericCopyNumber(numberCell, warnings);
      }
      const releases = miniatures ? releaseColumns.filter((column) => checkbox(getCell(column), warnings)) : [];
      if (!owned && !materialOwned && !wished && copy === undefined && !releases.length) return;
      const source = workbookSource({ sheet: name, row: number });
      const product = text(getCell(layout.name));
      if (!source || product !== source.name) {
        warnings.push(skippedRow(name, number, product || source?.name, "The product did not match this row."));
        return;
      }
      const unmapped = releases.find((column) => !source.releaseEditions?.[column]?.length);
      if (unmapped) {
        warnings.push(skippedRow(name, number, product, `No matching release for column ${unmapped}.`));
        return;
      }
      const add = (fields: Pick<WorkbookRow, "owned" | "wished" | "copyNumber">, column?: ReleaseColumn, hint = "") => {
        const options = selections(source, column);
        drafts.push({
          id: JSON.stringify([name, number, column ?? null, drafts.length]),
          row: { sheet: source.sheet, row: number, name: source.name, ...fields, ...(options.length === 1 ? options[0] : {}) },
          options: options.length > 1 ? options : [],
          hint,
        });
      };
      const numbered = miniatureLayout.numberedRelease;
      const mappedCopyColumn = source.releaseEditions?.[numbered] ? numbered : undefined;
      if (releases.length) {
        for (const column of releases)
          add({ owned: true, ...(column === numbered && copy !== undefined ? { copyNumber: copy } : {}) }, column);
      } else if (owned || materialOwned || copy !== undefined) {
        const materialHint = text(getCell(miniatureLayout.ownedMaterials));
        add(
          { ...(owned || materialOwned ? { owned: true } : {}), ...(copy === undefined ? {} : { copyNumber: copy }) },
          copy === undefined ? undefined : mappedCopyColumn,
          typeof materialHint === "string" ? materialHint : "",
        );
      }
      if (copy !== undefined && releases.length && !releases.includes(numbered)) add({ copyNumber: copy }, mappedCopyColumn);
      if (wished) add({ wished: true }, undefined, String(text(getCell(miniatureLayout.wishedMaterials)) ?? ""));
    });
  }
  if (!found) throw invalid(incompatible, "No supported sheets");
  return drafts;
}

function templateEdits(
  layout: ReturnType<typeof templateLayout>,
  metadata: Metadata,
  getCell: (column: string) => Cell,
  warnings: string[],
): TemplateEdit[] {
  const changed = (column: string) => (text(getCell(column)) ?? null) !== (metadata.baseline[column] ?? null);
  const changedCheckbox = (column: string) => (changed(column) ? checkbox(getCell(column), warnings) : undefined);
  if (layout.kind === "simulator") {
    if (!metadata.entries.length) return [];
    return [{ kind: "simulator", owned: changedCheckbox(layout.owned), wished: changedCheckbox(layout.wished) }];
  }

  const edits: TemplateEdit[] = [];
  const owned = changedCheckbox(layout.owned);
  if (owned !== undefined) edits.push({ kind: "ownership", owned });
  if (layout.kind !== "miniatures") return edits;

  for (const release of releaseColumns) {
    const owned = changedCheckbox(release);
    if (owned !== undefined) edits.push({ kind: "ownership", release, owned });
  }
  for (const [column, field] of [
    [layout.ownedMaterials, "owned"],
    [layout.wishedMaterials, "wished"],
  ] as const) {
    if (!changed(column)) continue;
    const value = getCell(column);
    edits.push({ kind: "material", field, selection: materialSelection(value, warnings) ? String(text(value)) : false });
  }
  // Older exports used L for both the copy number and the run-size placeholder.
  let copy: number | undefined;
  if (changed(layout.copyNumber)) copy = numericCopyNumber(getCell(layout.copyNumber), warnings);
  else if (!Object.hasOwn(metadata.baseline, layout.copyNumber) && changed(layout.runSize))
    copy = copyNumber(getCell(layout.runSize), warnings);
  if (copy !== undefined) edits.push({ kind: "copy-number", copyNumber: copy });
  return edits;
}

function hasSelection(layout: ReturnType<typeof templateLayout>, getCell: (column: string) => Cell, warnings: string[]) {
  if (checkbox(getCell(layout.owned), warnings)) return true;
  if (layout.kind === "simulator") return checkbox(getCell(layout.wished), warnings);
  if (layout.kind === "accessory") return false;
  return (
    materialSelection(getCell(layout.ownedMaterials), warnings) ||
    materialSelection(getCell(layout.wishedMaterials), warnings) ||
    numericCopyNumber(getCell(layout.copyNumber), warnings) !== undefined ||
    releaseColumns.some((column) => checkbox(getCell(column), warnings))
  );
}

function readTemplate(workbook: Sheet[], warnings: string[]): Draft[] {
  const rows: TemplateRow[] = [];
  for (const sheet of workbook) {
    if (cell(sheet, 1, metadataColumn).value !== templateMarker) continue;
    const layout = templateLayout(sheet.sheet);
    const byRow = new Map<number, Metadata>();
    const damaged = new Set<number>();
    sheet.data.forEach((_line, index) => {
      const number = index + 1;
      if (number < layout.firstProductRow) return;
      const raw = cell(sheet, number, metadataColumn).value;
      if (raw === null || raw === undefined || raw === "") return;
      const decoded = decodeMetadata(raw);
      if (Result.isFailure(decoded)) damaged.add(number);
      else byRow.set(number, decoded.success);
    });
    const matchProduct = workbookIdentities(byRow);
    sheet.data.forEach((_line, index) => {
      const number = index + 1;
      if (number < layout.firstProductRow) return;
      const getCell = (column: string) => cell(sheet, number, column);
      const name = text(getCell(layout.name));
      if (damaged.has(number)) {
        warnings.push(skippedRow(sheet.sheet, number, name, "Invalid product data."));
        return;
      }
      if (typeof name !== "string" || !name) {
        const original = byRow.get(number);
        if (original || hasSelection(layout, getCell, warnings))
          warnings.push(skippedRow(sheet.sheet, number, original?.name, "The product name is missing."));
        return;
      }
      const metadata = matchProduct(number, {
        name,
        ...(layout.kind === "miniatures" ? { material: text(getCell(layout.material)) } : {}),
      });
      if (!metadata) {
        if (byRow.has(number) || hasSelection(layout, getCell, warnings))
          warnings.push(skippedRow(sheet.sheet, number, name, "The product name or material changed."));
        return;
      }
      rows.push({ sheet: sheet.sheet, number, metadata, edits: templateEdits(layout, metadata, getCell, warnings) });
    });
  }
  return planTemplateImport(rows);
}

export function resolveDrafts(drafts: readonly Draft[], selected: Readonly<Record<string, string>> = {}) {
  const rows: WorkbookRow[] = [];
  const baselines = new Map<string, number>();
  const edits = new Map<string, number>();
  for (const draft of drafts) {
    const option = draft.options.find((option) => JSON.stringify(option) === selected[draft.id]);
    if (draft.options.length && !option) return;
    const row = {
      ...draft.row,
      ...(option ? { editionId: option.editionId } : {}),
      ...(option?.contentId ? { contentId: option.contentId } : {}),
      ...(option?.releaseColumn ? { releaseColumn: option.releaseColumn } : {}),
    };
    if (row.sheet === "Guidepost collection") {
      const key = collectionKey(row.contentId, row.editionId);
      if (draft.overlay) {
        // Apply edits to the saved baseline once. Keep edits from other rows separate for conflict review.
        const location = JSON.stringify([key, row.sourceSheet, row.row]);
        const index = edits.get(location) ?? baselines.get(key);
        baselines.delete(key);
        edits.set(location, index ?? rows.length);
        if (index !== undefined) {
          rows[index] = { ...rows[index], ...row };
          continue;
        }
      } else if (!baselines.has(key)) {
        baselines.set(key, rows.length);
      }
    }
    rows.push(row);
  }
  return rows;
}

export const readWorkbook = Effect.fn("WorkbookFile.read")(function* (file: Pick<File, "size" | "arrayBuffer">) {
  if (file.size > 30 * 1024 * 1024) return yield* invalid("This spreadsheet is too large. Choose a file of 30 MB or less.");
  const bytes = yield* Effect.tryPromise({
    try: () => file.arrayBuffer(),
    catch: () => invalid(unreadable, "File read failed"),
  });
  const workbook = yield* Effect.tryPromise({
    try: () => import("read-excel-file/universal").then(({ default: readXlsxFile }) => readXlsxFile(bytes, { trim: false })),
    catch: () => invalid(unreadable, "XLSX parsing failed"),
  });
  const warnings: string[] = [];
  const drafts = yield* Effect.try({
    try: () => {
      if (workbook.some((sheet) => cell(sheet, 1, metadataColumn).value === templateMarker)) return readTemplate(workbook, warnings);
      return readOriginalWorkbook(workbook, warnings);
    },
    catch: (error) => (error instanceof TransferError ? error : invalid(invalidSpreadsheet, "Invalid cells or metadata")),
  });
  return { drafts, warnings };
});

export const writeWorkbook = Effect.fn("WorkbookFile.write")(function* (
  input: readonly CollectionWorkbookRow[],
  items: readonly CatalogEntry[],
) {
  const rows = yield* Schema.decodeUnknownEffect(CollectionWorkbookRowsSchema, { onExcessProperty: "error" })(input).pipe(
    Effect.mapError(() => TransferError.invalidExport("Invalid row identities or values")),
  );
  const { writeTemplate } = yield* Effect.tryPromise({
    try: () => import("./template.ts"),
    catch: () => TransferError.creationFailed("Template loading failed"),
  });
  return yield* Effect.try({
    try: () => writeTemplate(rows, mapping, items),
    catch: () => TransferError.creationFailed("Template rendering failed"),
  });
});

export const downloadWorkbook = Effect.fn("WorkbookFile.download")((bytes: Uint8Array<ArrayBuffer>) =>
  Effect.try({
    try: () => {
      const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      downloadBlob(blob, "KDM Collection Sheets.xlsx");
    },
    catch: () =>
      new TransferError({
        operation: "export",
        reason: "invalid-data",
        message: "The spreadsheet download could not be started. Please try again.",
      }),
  }),
);
