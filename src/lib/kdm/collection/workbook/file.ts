import { normalizeWhitespace } from "#lib/helpers.ts";
import type { CellValue, Sheet } from "read-excel-file/universal";
import { Effect, Result, Schema } from "effect";
import mappingJson from "#static/kdm/catalog/workbook-map.json";
import {
  sheets,
  releaseColumns,
  workbookLocator,
  WorkbookRowsSchema,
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
import { prepareWorkbookMapping, TransferError } from "../state/collection-transfer.ts";
import { collectionKey, CopyNumberSchema, copyNumberMaximum } from "#lib/types/collection.ts";
import type { CatalogEntry } from "#lib/catalog-view.ts";
import { workbookIdentities } from "./identity.ts";
import { planTemplateImport, type Draft, type TemplateEdit, type TemplateRow } from "./template-import.ts";
import { miniatureLayout, templateLayout } from "./template-layout.ts";

export type { Draft } from "./template-import.ts";

// The product-only mapping loads after a workbook action; the XLSX reader loads only for imports.
const { map: mapping, byLocator: sources } = prepareWorkbookMapping(mappingJson);
export { mapping };
const decodeCopyNumber = Schema.decodeUnknownResult(CopyNumberSchema);
const decodeMetadata = Schema.decodeUnknownSync(Schema.fromJsonString(MetadataSchema), { onExcessProperty: "error" });

export function workbookSource(locator: Pick<WorkbookRow, "sheet" | "row">) {
  return sources.get(workbookLocator(locator));
}

type Selection = Draft["options"][number];
type Cell = { value: CellValue | null | undefined; address: string; sheet: string };

function cell(sheet: Sheet, row: number, column: string): Cell {
  const index = [...column].reduce((index, letter) => index * 26 + letter.charCodeAt(0) - 64, 0);
  return { value: sheet.data[row - 1]?.[index - 1], address: `${column}${row}`, sheet: sheet.sheet };
}

function invalid(operation: TransferError["operation"], message: string) {
  return new TransferError({ operation, reason: "invalid-data", message });
}

// The parser returns cached formula results and visible text; it never evaluates formulas or follows links.
function text(cell: Cell) {
  const input = cell.value;
  return typeof input === "string" ? normalizeWhitespace(input) : input;
}

function checkbox(cell: Cell): boolean | undefined {
  const input = text(cell);
  if (input === null || input === undefined || input === "") return undefined;
  if (input === true || input === 1) return true;
  if (input === false || input === 0) return false;
  if (typeof input === "string") {
    const token = input.toLowerCase();
    if (["true", "yes", "x", "✓", "1"].includes(token)) return true;
    if (["false", "no", "0"].includes(token)) return false;
  }
  throw invalid("import", `Invalid checkbox at ${cell.sheet}, ${cell.address}. Use true or false.`);
}

function materialSelection(cell: Cell) {
  const input = text(cell);
  if (typeof input === "string" && input !== "") return !["false", "no", "0"].includes(input.toLowerCase());
  return checkbox(cell);
}

function numericCopyNumber(cell: Cell) {
  const input = text(cell);
  if (input === null || input === undefined || input === "") return undefined;
  const number = typeof input === "string" && /^\d+$/u.test(input) ? Number(input) : input;
  const result = decodeCopyNumber(number);
  if (Result.isFailure(result))
    throw invalid("import", `Invalid copy number at ${cell.sheet}, ${cell.address}. Use a whole number from 0 to ${copyNumberMaximum}.`);
  return result.success;
}

function copyNumber(cell: Cell) {
  const input = text(cell);
  if (typeof input === "string" && /^of\s+(?:[\d,]+\*?|\?)$/iu.test(input)) return undefined;
  return numericCopyNumber(cell);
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

function readOriginalWorkbook(workbook: Sheet[]): Draft[] {
  const drafts: Draft[] = [];
  let found = false;
  for (const name of sheets) {
    const sheet = workbook.find((sheet) => sheet.sheet === name);
    if (!sheet) continue;
    found = true;
    const layout = templateLayout(name);
    const miniatures = layout.kind === "miniatures";
    const expected = miniatures ? "Model" : name === "Shirt Catalog" ? "Shirts" : "Death Dice";
    if (text(cell(sheet, layout.firstProductRow - 1, layout.name)) !== expected)
      throw invalid("import", `The ${name} column headings do not match the collection workbook.`);
    sheet.data.forEach((_line, index) => {
      const number = index + 1;
      if (number < layout.firstProductRow) return;
      const getCell = (column: string) => cell(sheet, number, column);
      const owned = checkbox(getCell(layout.owned));
      const materialOwned = miniatures ? materialSelection(getCell(layout.ownedMaterials)) : undefined;
      const wished = miniatures ? materialSelection(getCell(layout.wishedMaterials)) : undefined;
      const copy = miniatures ? (numericCopyNumber(getCell(layout.copyNumber)) ?? copyNumber(getCell(layout.runSize))) : undefined;
      const releases = miniatures ? releaseColumns.filter((column) => checkbox(getCell(column))) : [];
      if (!owned && !materialOwned && !wished && copy === undefined && !releases.length) return;
      const source = workbookSource({ sheet: name, row: number });
      if (!source || text(getCell(layout.name)) !== source.name)
        throw invalid("import", `Selected row ${name}, ${number} does not match the mapping. Use the original collection workbook layout.`);
      const add = (fields: Pick<WorkbookRow, "owned" | "wished" | "copyNumber">, column?: ReleaseColumn, hint = "") => {
        const options = selections(source, column);
        if (!options.length) throw invalid("import", `There is no ${column} release mapping for ${source.name}.`);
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
  if (!found) throw invalid("import", "Choose a KDM Collection Sheets workbook or a workbook exported by Guidepost.");
  return drafts;
}

function templateEdits(layout: ReturnType<typeof templateLayout>, metadata: Metadata, getCell: (column: string) => Cell): TemplateEdit[] {
  const changed = (column: string) => (text(getCell(column)) ?? null) !== (metadata.baseline[column] ?? null);
  const changedCheckbox = (column: string) => (changed(column) ? checkbox(getCell(column)) : undefined);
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
    edits.push({ kind: "material", field, selection: materialSelection(value) ? String(text(value)) : false });
  }
  // Older exports used L for both the copy number and the run-size placeholder.
  let copy: number | undefined;
  if (changed(layout.copyNumber)) copy = numericCopyNumber(getCell(layout.copyNumber));
  else if (!Object.hasOwn(metadata.baseline, layout.copyNumber) && changed(layout.runSize)) copy = copyNumber(getCell(layout.runSize));
  if (copy !== undefined) edits.push({ kind: "copy-number", copyNumber: copy });
  return edits;
}

function readTemplate(workbook: Sheet[]): Draft[] {
  const rows: TemplateRow[] = [];
  for (const sheet of workbook) {
    if (cell(sheet, 1, metadataColumn).value !== templateMarker) continue;
    const layout = templateLayout(sheet.sheet);
    const byRow = new Map<number, Metadata>();
    sheet.data.forEach((_line, index) => {
      const number = index + 1;
      if (number < layout.firstProductRow) return;
      const raw = cell(sheet, number, metadataColumn).value;
      if (raw === null || raw === undefined || raw === "") return;
      byRow.set(number, decodeMetadata(raw));
    });
    const matchProduct = workbookIdentities(byRow);
    sheet.data.forEach((_line, index) => {
      const number = index + 1;
      if (number < layout.firstProductRow) return;
      const getCell = (column: string) => cell(sheet, number, column);
      const name = text(getCell(layout.name));
      if (typeof name !== "string" || !name) return;
      const metadata = matchProduct(number, {
        name,
        ...(layout.kind === "miniatures" ? { material: text(getCell(layout.material)) } : {}),
      });
      if (!metadata) {
        if (byRow.has(number) || checkbox(getCell(layout.owned)))
          throw invalid(
            "import",
            `Product identity changed at ${sheet.sheet}, ${number}. Keep the original product names and materials when editing the workbook.`,
          );
        return;
      }
      rows.push({ sheet: sheet.sheet, number, metadata, edits: templateEdits(layout, metadata, getCell) });
    });
  }
  return planTemplateImport(rows);
}

export function resolveDrafts(drafts: readonly Draft[], selected: Readonly<Record<string, string>> = {}) {
  const rows: WorkbookRow[] = [];
  const firstDirectRows = new Map<string, number>();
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
      const first = firstDirectRows.get(key);
      if (first !== undefined && draft.overlay) {
        rows[first] = { ...rows[first], ...row };
        continue;
      }
      if (first === undefined) firstDirectRows.set(key, rows.length);
    }
    rows.push(row);
  }
  return rows;
}

export const readWorkbook = Effect.fn("WorkbookFile.read")(function* (file: Pick<File, "size" | "arrayBuffer">) {
  if (file.size > 30 * 1024 * 1024) return yield* invalid("import", "The workbook is too large. Choose an XLSX file under 30 MB.");
  const bytes = yield* Effect.tryPromise({
    try: () => file.arrayBuffer(),
    catch: () => invalid("import", "The selected workbook could not be read."),
  });
  const workbook = yield* Effect.tryPromise({
    try: () => import("read-excel-file/universal").then(({ default: readXlsxFile }) => readXlsxFile(bytes, { trim: false })),
    catch: () => invalid("import", "The file could not be opened. Choose an unencrypted XLSX workbook."),
  });
  const drafts = yield* Effect.try({
    try: () => {
      if (workbook.some((sheet) => cell(sheet, 1, metadataColumn).value === templateMarker)) return readTemplate(workbook);
      return readOriginalWorkbook(workbook);
    },
    catch: (error) => (error instanceof TransferError ? error : invalid("import", "The workbook contains invalid collection cells.")),
  });
  yield* validateRows(drafts.map((draft) => draft.row));
  return drafts;
});

const validateRows = (rows: readonly WorkbookRow[]) =>
  Schema.decodeUnknownEffect(WorkbookRowsSchema, { onExcessProperty: "error" })(rows).pipe(
    Effect.mapError(() => invalid("import", "The workbook contains invalid row identities or collection values.")),
  );

export const writeWorkbook = Effect.fn("WorkbookFile.write")(function* (
  input: readonly CollectionWorkbookRow[],
  items: readonly CatalogEntry[],
) {
  const rows = yield* Schema.decodeUnknownEffect(CollectionWorkbookRowsSchema, { onExcessProperty: "error" })(input).pipe(
    Effect.mapError(() => invalid("export", "The workbook contains invalid row identities or collection values.")),
  );
  const { writeTemplate } = yield* Effect.tryPromise({
    try: () => import("./template.ts"),
    catch: () => invalid("export", "The workbook template could not be loaded. Please try again."),
  });
  return yield* Effect.try({
    try: () => writeTemplate(rows, mapping, items),
    catch: () => invalid("export", "The workbook could not be created. Please try again."),
  });
});

export const downloadWorkbook = Effect.fn("WorkbookFile.download")((bytes: Uint8Array<ArrayBuffer>) =>
  Effect.try({
    try: () => {
      const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "KDM Collection Sheets.xlsx";
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        // Give the browser time to begin the download before releasing the Blob.
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    },
    catch: () => invalid("export", "The workbook download could not be started. Please try again."),
  }),
);
