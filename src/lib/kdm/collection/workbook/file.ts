import { downloadBlob } from "#lib/browser.ts";
import { normalizeWhitespace } from "#lib/helpers.ts";
import type { CellValue, Sheet } from "read-excel-file/universal";
import { Effect, Result, Schema } from "effect";
import mappingJson from "#static/kdm/catalog/workbook-map.json";
import {
  releaseColumns,
  workbookLocator,
  CollectionWorkbookRowsSchema,
  MetadataSchema,
  type MappingRow,
  type WorkbookRow,
  type ReleaseColumn,
  type CollectionWorkbookRow,
  type Metadata,
} from "#lib/types/workbook.ts";
import { invalidSpreadsheet, skippedRow, prepareWorkbookMapping, TransferError } from "../state/collection-transfer.ts";
import { collectionKey, CopyNumberSchema, type EntryState } from "#lib/types/collection.ts";
import type { CatalogEntry } from "#lib/catalog-view.ts";
import { workbookIdentities } from "./identity.ts";
import { exportLayout, metadataLocation, visibleExport } from "./export-layout.ts";
import { columnLetter, legacySheets } from "./legacy-layout.ts";
import { readProductLists } from "./product-list.ts";
import { readExport } from "./read-export.ts";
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

const incompatible = "Choose a KDM Collection Sheets file, a Guidepost export, or a list with Name and Owned, Wishlist, or Status columns.";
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

function readOriginalWorkbook(workbook: ReturnType<typeof legacySheets>, warnings: string[]): Draft[] {
  const drafts: Draft[] = [];
  for (const sheet of workbook) {
    const { sheet: name, sourceSheet, sourceColumns, sourceRows } = sheet;
    const layout = templateLayout(name);
    const miniatures = layout.kind === "miniatures";
    sheet.data.forEach((line, index) => {
      const number = index + 1;
      if (number < layout.firstProductRow) return;
      const original = sourceRows.get(number) ?? number;
      const getCell = (column: string): Cell => ({
        value: line[column.charCodeAt(0) - 65],
        address: (sourceColumns.get(column) ?? column) + original,
        sheet: sourceSheet,
      });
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
        warnings.push(skippedRow(sourceSheet, original, product || source?.name, "No unique product match in KDM Collection Sheets."));
        return;
      }
      const unmapped = releases.find((column) => !source.releaseEditions?.[column]?.length);
      if (unmapped) {
        warnings.push(
          skippedRow(sourceSheet, original, product, `No matching release for column ${sourceColumns.get(unmapped) ?? unmapped}.`),
        );
        return;
      }
      const add = (fields: Pick<WorkbookRow, "owned" | "wished" | "copyNumber">, column?: ReleaseColumn, hint = "") => {
        const options = selections(source, column);
        const preferred =
          options.length > 1 && !column && !hint && fields.owned && fields.copyNumber === undefined
            ? options.find((option) => option.editionId === "encore")
            : undefined;
        drafts.push({
          id: JSON.stringify([name, number, column ?? null, drafts.length]),
          row: { sheet: source.sheet, row: number, name: source.name, ...fields, ...(options.length === 1 ? options[0] : {}) },
          options: options.length > 1 ? options : [],
          ...(preferred ? { defaultSelection: JSON.stringify(preferred) } : {}),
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
  return drafts;
}

function templateEdits(
  layout: ReturnType<typeof templateLayout>,
  metadata: Metadata,
  getCell: (column: string) => Cell,
  warnings: string[],
): TemplateEdit[] {
  const changed = (column: string) => {
    const current = getCell(column);
    return current.value !== undefined && (text(current) ?? null) !== (metadata.baseline[column] ?? null);
  };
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

function visibleEdits(layout: ReturnType<typeof templateLayout>, getCell: (column: string) => Cell, warnings: string[]) {
  // Without a baseline, an unchecked box is never evidence of a removal.
  const edits: TemplateEdit[] = [];
  const owned = checkbox(getCell(layout.owned), warnings);
  if (layout.kind === "miniatures") {
    const releases = releaseColumns.filter((column) => checkbox(getCell(column), warnings));
    for (const release of releases) edits.push({ kind: "ownership", release, owned: true });
    const held = getCell(layout.ownedMaterials);
    if (!releases.length && (owned || materialSelection(held, warnings))) {
      edits.push({ kind: "material", field: "owned", selection: String(text(held) || "Owned") });
    }
    const wish = getCell(layout.wishedMaterials);
    if (materialSelection(wish, warnings)) edits.push({ kind: "material", field: "wished", selection: String(text(wish)) });
    const copy = numericCopyNumber(getCell(layout.copyNumber), warnings);
    if (copy !== undefined) edits.push({ kind: "copy-number", copyNumber: copy });
  } else if (owned) edits.push({ kind: "ownership", owned: true });
  else if (layout.kind === "simulator" && checkbox(getCell(layout.wished), warnings))
    edits.push({ kind: "simulator", owned: undefined, wished: true });
  return edits;
}

type VisibleRow = Pick<TemplateRow, "sheet" | "number" | "edits"> & {
  name: string;
  kind: ReturnType<typeof templateLayout>["kind"];
  material: Cell["value"];
};

function recoverRows(
  visible: VisibleRow[],
  { match, coverage }: ReturnType<typeof import("./template.ts").recoveryProducts>,
  intact: Draft[],
  warnings: string[],
) {
  const rows: TemplateRow[] = [];
  const recovered = new Map<string, number>();
  for (const { sheet, number, name, kind, material, edits } of visible) {
    const metadata = match(kind, name, material);
    if (!metadata) {
      warnings.push(skippedRow(sheet, number, name, "No unique match for the visible product data."));
      continue;
    }
    if (
      edits.some((edit) => edit.kind === "ownership" && edit.release && !metadata.entries.some((entry) => entry.column === edit.release))
    ) {
      warnings.push(skippedRow(sheet, number, name, "A checked release did not match this product."));
      continue;
    }
    recovered.set(sheet, (recovered.get(sheet) ?? 0) + 1);
    rows.push({ sheet, number, metadata, edits });
  }
  for (const [sheet, count] of recovered)
    warnings.push(
      `${sheet} had missing product data. Recovered ${count} selected ${count === 1 ? "row" : "rows"} from visible cells. Check editions and included models before importing.`,
    );
  const drafts = planTemplateImport(rows);
  const shared = rows.flatMap(({ metadata }) => metadata.entries.filter((entry) => entry.sharedWith));
  if (!shared.length) return drafts;

  // The same visible check can mean a standalone purchase or coverage from a box.
  // Don't invent a second purchase when another checked row already supplies it.
  const owned: Record<string, EntryState> = {};
  for (const { row, options } of [...intact, ...drafts]) {
    if (row.sheet !== "Guidepost collection" || options.length || row.owned === undefined) continue;
    owned[collectionKey(row.contentId, row.editionId)] = { owned: row.owned };
  }
  const supplied = coverage(owned);
  const included = new Set<string>();
  for (const entry of shared) {
    if (entry.sharedWith && supplied.edition(entry.contentId, entry.editionId).via.some(({ item }) => item.id !== entry.contentId))
      included.add(collectionKey(entry.contentId, entry.sharedWith));
  }
  return drafts.filter(({ row, options }) => {
    if (row.sheet !== "Guidepost collection" || !row.owned || options.length) return true;
    return !included.has(collectionKey(row.contentId, row.editionId));
  });
}

function readTemplate(workbook: Sheet[], warnings: string[], canRecover: boolean) {
  const rows: TemplateRow[] = [];
  const visible: VisibleRow[] = [];
  const remaining: Sheet[] = [];
  for (const sheet of workbook) {
    const location = metadataLocation(sheet);
    const headings = canRecover ? visibleExport(sheet) : undefined;
    if (!location && !headings) {
      remaining.push(sheet);
      continue;
    }
    const byRow = new Map<number, Metadata>();
    const damaged = new Set<number>();
    sheet.data.forEach((line, index) => {
      const number = index + 1;
      if (!location || index < location.start) return;
      const raw = line[location.column];
      if (raw === null || raw === undefined || raw === "") return;
      const decoded = decodeMetadata(raw);
      if (Result.isFailure(decoded)) damaged.add(number);
      else byRow.set(number, decoded.success);
    });
    const first = Math.min(headings?.first ?? Infinity, byRow.keys().next().value ?? Infinity, damaged.keys().next().value ?? Infinity);
    if (!Number.isFinite(first)) {
      warnings.push(`Skipped ${sheet.sheet}. No saved product data remains.`);
      continue;
    }
    const { layout, columns } = exportLayout(sheet, first, byRow.values().next().value, warnings, headings?.layout);
    if (!columns.has(layout.name)) {
      warnings.push(`${sheet.sheet} has no unique product column. Only saved entries were recovered.`);
      for (const [number, metadata] of byRow) rows.push({ sheet: sheet.sheet, number, metadata, edits: [] });
      continue;
    }
    const matchProduct = workbookIdentities(byRow);
    sheet.data.forEach((line, index) => {
      const number = index + 1;
      if (number < first) return;
      const getCell = (column: string): Cell => {
        const position = columns.get(column);
        if (position === undefined) return { value: undefined, sheet: sheet.sheet, address: "" };
        return { value: line[position] ?? null, sheet: sheet.sheet, address: columnLetter(position) + number };
      };
      const name = text(getCell(layout.name));
      if (damaged.has(number)) {
        warnings.push(skippedRow(sheet.sheet, number, name, "Invalid product data."));
        return;
      }
      if (typeof name !== "string" || !name) {
        const original = byRow.get(number);
        if (original || visibleEdits(layout, getCell, warnings).length)
          warnings.push(skippedRow(sheet.sheet, number, original?.name, "The product name is missing."));
        return;
      }
      const metadata = matchProduct(number, {
        name,
        ...(layout.kind === "miniatures" && columns.has(layout.material) ? { material: text(getCell(layout.material)) } : {}),
      });
      if (!byRow.has(number)) {
        const edits = visibleEdits(layout, getCell, warnings);
        if (!edits.length) return;
        if (metadata) warnings.push(skippedRow(sheet.sheet, number, name, "Another row already has saved data for this product."));
        else if (canRecover)
          visible.push({
            sheet: sheet.sheet,
            number,
            name,
            kind: layout.kind,
            edits,
            material: layout.kind === "miniatures" ? text(getCell(layout.material)) : undefined,
          });
        else warnings.push(skippedRow(sheet.sheet, number, name, "No saved product data for this row."));
        return;
      }
      if (!metadata) {
        warnings.push(skippedRow(sheet.sheet, number, name, "The product name or material changed."));
        return;
      }
      rows.push({ sheet: sheet.sheet, number, metadata, edits: templateEdits(layout, metadata, getCell, warnings) });
    });
  }
  return { drafts: planTemplateImport(rows), visible, remaining };
}

export function resolveDrafts(drafts: readonly Draft[], selected: Readonly<Record<string, string>> = {}) {
  const rows: WorkbookRow[] = [];
  const baselines = new Map<string, number>();
  const edits = new Map<string, number>();
  for (const draft of drafts) {
    const selection = selected[draft.id] ?? draft.defaultSelection;
    const option = draft.options.find((option) => JSON.stringify(option) === selection);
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

export const readWorkbook = Effect.fn("WorkbookFile.read")(function* (
  file: Pick<File, "size" | "arrayBuffer">,
  items?: readonly CatalogEntry[],
) {
  if (file.size > 30 * 1024 * 1024) return yield* invalid("This spreadsheet is too large. Choose a file of 30 MB or less.");
  const bytes = yield* Effect.tryPromise({
    try: () => file.arrayBuffer(),
    catch: () => invalid(unreadable, "File read failed"),
  });
  const workbook = yield* Effect.tryPromise({
    try: async () => readExport(bytes) ?? (await import("read-excel-file/universal")).default(bytes, { trim: false }),
    catch: () => invalid(unreadable, "XLSX parsing failed"),
  });
  const warnings: string[] = [];
  const {
    drafts: saved,
    visible,
    remaining,
  } = yield* Effect.try({
    try: () => readTemplate(workbook, warnings, !!items),
    catch: () => invalid(invalidSpreadsheet, "Invalid cells or metadata"),
  });
  if (visible.length && items) {
    const { recoveryProducts } = yield* Effect.tryPromise({
      try: () => import("./template.ts"),
      catch: () => invalid("Could not load the spreadsheet template for product recovery."),
    });
    const recovered = yield* Effect.try({
      try: () => recoverRows(visible, recoveryProducts(mapping, items), saved, warnings),
      catch: () => invalid(invalidSpreadsheet, "Could not match visible product data"),
    });
    saved.push(...recovered);
  }
  const drafts = yield* Effect.try({
    try: () => {
      if (!remaining.length && workbook.length) return saved;
      const legacy = legacySheets(remaining, warnings, mapping.rows);
      const exported = remaining.length < workbook.length;
      if (exported || legacy.length) return [...saved, ...readOriginalWorkbook(legacy, warnings)];
      if (items) {
        const drafts = readProductLists(workbook, items, warnings);
        if (drafts) return drafts;
      }
      throw invalid(incompatible, "No supported sheets");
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
