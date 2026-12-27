import { asset } from "$app/paths";
import { Effect, Result, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "effect/http";
import type { CatalogIndex } from "#lib/catalog-view.ts";
import {
  CollectionEntryStatesSchema,
  collectionKey,
  parseCollectionKey,
  type CollectionSnapshot,
  type EntryState,
} from "#lib/types/index.ts";

import {
  decodeWorkbookMap,
  workbookLocator,
  WorkbookMapSchema,
  WorkbookRowSchema,
  type MappingRow,
  type WorkbookMap,
  type WorkbookRow,
  type CollectionWorkbookRow,
} from "#lib/types/workbook.ts";
import { normalizeEntry } from "#lib/types/collection.ts";
import { acquisitionKey } from "./collection-identity.ts";
export type { WorkbookMap, WorkbookRow } from "#lib/types/workbook.ts";

export class TransferError extends Schema.TaggedError<TransferError>()("TransferError", {
  operation: Schema.Literals(["export", "import", "preview"]),
  reason: Schema.Literals(["invalid-data", "unknown-reference"]),
  message: Schema.String,
  reference: Schema.optionalKey(Schema.String),
  detail: Schema.optionalKey(Schema.String),
}) {
  static creationFailed(detail: string) {
    return new TransferError({
      operation: "export",
      reason: "invalid-data",
      message: "Couldn't create the spreadsheet. Please try again.",
      detail,
    });
  }

  static invalidExport(detail: string, reference?: string) {
    return new TransferError({
      operation: "export",
      reason: "invalid-data",
      message: "Couldn't export your collection. Some saved data is invalid.",
      detail,
      ...(reference ? { reference } : {}),
    });
  }
}

export const invalidSpreadsheet = "This spreadsheet contains invalid collection data.";

const BackupSchema = Schema.Struct({
  formatVersion: Schema.Literal(1),
  entries: CollectionEntryStatesSchema,
});
const BackupJsonSchema = Schema.fromJsonString(BackupSchema);

function invalid(operation: TransferError["operation"], message: string, reference?: string) {
  return new TransferError({ operation, reason: "invalid-data", message, ...(reference === undefined ? {} : { reference }) });
}

type IndexedWorkbookMap = { map: WorkbookMap; byLocator: ReadonlyMap<string, MappingRow> };
const preparedMappings = new WeakMap<object, IndexedWorkbookMap>();

function indexWorkbookMap(map: WorkbookMap): IndexedWorkbookMap {
  return { map, byLocator: new Map(map.rows.map((row) => [workbookLocator(row), row])) };
}

// The XLSX adapter prepares its bundled mapping once and shares it with workbook actions.
export function prepareWorkbookMapping(input: unknown) {
  const indexed = indexWorkbookMap(decodeWorkbookMap(input));
  preparedMappings.set(indexed.map, indexed);
  return indexed;
}

const decodeMapping = Effect.fn("CollectionTransfer.decodeMapping")(function* (mapping?: unknown) {
  const prepared = typeof mapping === "object" && mapping !== null ? preparedMappings.get(mapping) : undefined;
  if (prepared) return prepared;
  const input =
    mapping ??
    (yield* HttpClient.get(asset("kdm/catalog/workbook-map.json")).pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap((response) => response.json),
      Effect.mapError(() => invalid("preview", "Spreadsheet mapping could not be loaded.")),
      Effect.provide(FetchHttpClient.layer),
    ));
  const map = yield* Schema.decodeUnknownEffect(WorkbookMapSchema, { onExcessProperty: "error" })(input).pipe(
    Effect.mapError(() => invalid("preview", "Spreadsheet mapping is invalid.")),
  );
  return indexWorkbookMap(map);
});

function findItem(catalog: CatalogIndex, contentId: string, editionId: string, category?: string) {
  const item = catalog.byId.get(contentId);
  if (!item || (category !== undefined && item.category !== category)) return;
  return item.editions?.some((edition) => edition.id === editionId) ? item : undefined;
}

function unknownEntry(operation: TransferError["operation"], key: string) {
  return new TransferError({
    operation,
    reason: "unknown-reference",
    message: `Collection entry ${key} does not match the current catalog.`,
    reference: key,
  });
}

const resolveKey = Effect.fnUntraced(function* (key: string, catalog: CatalogIndex, operation: TransferError["operation"]) {
  const [contentId, editionId] = yield* Effect.fromResult(parseCollectionKey(key)).pipe(
    Effect.mapError(() =>
      operation === "export"
        ? TransferError.invalidExport("Invalid collection key", key)
        : invalid(operation, "Collection entry has an invalid key.", key),
    ),
  );
  const item = findItem(catalog, contentId, editionId);
  if (!item) return yield* unknownEntry(operation, key);
  return { contentId, editionId, name: item.name };
});

const decodeExport = Schema.decodeUnknownEffect(CollectionEntryStatesSchema, { onExcessProperty: "error" });
const invalidExport = () => TransferError.invalidExport("Invalid collection state");

function preferOwnership(entry: EntryState): EntryState {
  return entry.owned ? { ...entry, wished: false } : entry;
}

const validateBackup = Effect.fn("CollectionTransfer.validateBackup")(function* (
  snapshot: CollectionSnapshot,
  catalog: CatalogIndex,
  operation: "import" | "export",
) {
  const entries: Record<string, EntryState> = {};
  for (const [key, entry] of Object.entries(snapshot)) {
    if (acquisitionKey(key) !== key) return yield* invalid(operation, "Saved entries must use acquisition keys.", key);
    yield* resolveKey(key, catalog, operation);
    const fields = normalizeEntry(preferOwnership(entry));
    if (Object.keys(fields).length) entries[key] = fields;
  }
  return entries;
});

export const encodeBackup = Effect.fn("CollectionTransfer.encodeBackup")(function* (snapshot: CollectionSnapshot, catalog: CatalogIndex) {
  const decoded = yield* decodeExport(snapshot).pipe(Effect.mapError(invalidExport));
  const entries = yield* validateBackup(decoded, catalog, "export");
  return JSON.stringify({ formatVersion: 1, entries });
});

export const decodeBackup = Effect.fn("CollectionTransfer.decodeBackup")(function* (json: string, catalog: CatalogIndex) {
  const backup = yield* Schema.decodeUnknownEffect(BackupJsonSchema, { onExcessProperty: "error" })(json).pipe(
    Effect.mapError(() => invalid("import", "Backup format or collection entries are invalid.")),
  );
  return yield* validateBackup(backup.entries, catalog, "import");
});

export function skippedRow(sheet: string, row: number, name: unknown, reason: string) {
  const product = typeof name === "string" && name ? name : "Unnamed product";
  return `Skipped ${sheet}, row ${row} (${product}). ${reason}`;
}

function sourceSheet(row: WorkbookRow) {
  return row.sheet === "Guidepost collection" ? (row.sourceSheet ?? row.sheet) : row.sheet;
}

function resolveTargets(row: WorkbookRow, byLocator?: ReadonlyMap<string, MappingRow>) {
  if (row.sheet === "Guidepost collection") return [row];
  const source = byLocator?.get(workbookLocator(row));
  if (!source || source.name !== row.name) return "The product did not match this row.";
  const candidates = row.releaseColumn ? source.releaseEditions?.[row.releaseColumn] : [source.primary];
  const selected = candidates?.filter((target) => !row.editionId || target.editionId === row.editionId);
  if (!selected?.length) return "No matching release was found.";
  if (selected.length > 1) return "More than one edition matched this release.";
  return [selected[0], ...(source.related ?? [])];
}

const decodeRow = Schema.decodeUnknownResult(WorkbookRowSchema, { onExcessProperty: "error" });
const fieldLabels = { owned: "ownership", wished: "wish list status", missing: "missing status", copyNumber: "copy number" };

export const previewWorkbookRows = Effect.fn("CollectionTransfer.previewWorkbookRows")(function* (
  input: unknown,
  catalog: CatalogIndex,
  mapping?: unknown,
) {
  if (!Array.isArray(input)) return yield* invalid("preview", invalidSpreadsheet);
  const warnings: string[] = [];
  const rows: WorkbookRow[] = [];
  const invalidRows = new Set<string>();
  for (const [index, value] of input.entries()) {
    const decoded = decodeRow(value);
    if (Result.isSuccess(decoded)) rows.push(decoded.success);
    else {
      const tab = value?.sheet === "Guidepost collection" ? (value.sourceSheet ?? value.sheet) : value?.sheet;
      const sheet = typeof tab === "string" ? tab : "Spreadsheet";
      const number = Number.isInteger(value?.row) ? value.row : index + 1;
      if (Number.isInteger(value?.row)) {
        const locator = workbookLocator({ sheet, row: number });
        if (invalidRows.has(locator)) continue;
        invalidRows.add(locator);
      }
      warnings.push(skippedRow(sheet, number, value?.name, "Invalid collection data."));
    }
  }
  const direct = input.length > 0 && rows.every((row) => row.sheet === "Guidepost collection");
  const indexed = direct ? undefined : yield* decodeMapping(mapping);
  const entries: Record<string, EntryState> = {};
  const origins = new Map<string, WorkbookRow>();

  // One physical row can expand into several releases and related products. Only merge it if every target is valid.
  const groups = Map.groupBy(rows, (row) => workbookLocator({ sheet: sourceSheet(row), row: row.row }));
  nextRow: for (const [locator, group] of groups) {
    if (invalidRows.has(locator)) continue;
    const pending = new Map<string, EntryState>();
    for (const row of group) {
      const skip = (reason: string) => warnings.push(skippedRow(sourceSheet(row), row.row, row.name, reason));
      const targets = resolveTargets(row, indexed?.byLocator);
      if (typeof targets === "string") {
        skip(targets);
        continue nextRow;
      }
      for (const target of targets) {
        const key = collectionKey(target.contentId, target.editionId);
        if (!findItem(catalog, target.contentId, target.editionId, "category" in target ? target.category : undefined)) {
          skip("This edition is missing from the current catalog.");
          continue nextRow;
        }
        const previous = pending.get(key) ?? entries[key];
        const fields: EntryState = {
          ...(row.owned === undefined ? {} : { owned: row.owned }),
          ...(row.wished === undefined ? {} : { wished: row.wished }),
          ...(row.missing === undefined || row.sheet !== "Guidepost collection" ? {} : { missing: row.missing }),
          ...(row.copyNumber === undefined || target !== targets[0] ? {} : { copyNumber: row.copyNumber }),
        };
        if (previous) {
          for (const field of Object.keys(fields) as (keyof EntryState)[]) {
            if (previous[field] === undefined || previous[field] === fields[field]) continue;
            const first = origins.get(JSON.stringify([key, field]));
            const reason = first
              ? `Kept the ${fieldLabels[field]} from ${sourceSheet(first)}, row ${first.row}.`
              : `Conflicting values for ${fieldLabels[field]}.`;
            skip(reason);
            continue nextRow;
          }
        }
        pending.set(key, { ...previous, ...fields });
      }
    }
    for (const [key, entry] of pending) {
      for (const field of Object.keys(entry)) {
        if (!Object.hasOwn(entries[key] ?? {}, field)) origins.set(JSON.stringify([key, field]), group[0]);
      }
      entries[key] = entry;
    }
  }
  for (const [key, entry] of Object.entries(entries)) entries[key] = preferOwnership(entry);
  return { entries, warnings };
});

// Fresh spreadsheets use catalog identities directly, independent of the original spreadsheet's coverage and shared rows.
export const exportCollectionRows = Effect.fn("CollectionTransfer.exportCollectionRows")(function* (
  snapshot: CollectionSnapshot,
  catalog: CatalogIndex,
) {
  const decoded = yield* decodeExport(snapshot).pipe(Effect.mapError(invalidExport));
  const rows: CollectionWorkbookRow[] = [];
  for (const [key, entry] of Object.entries(decoded)) {
    const target = yield* resolveKey(key, catalog, "export");
    const fields = normalizeEntry(preferOwnership(entry));
    if (!Object.keys(fields).length) continue;
    rows.push({ sheet: "Guidepost collection", row: rows.length + 3, ...target, ...fields });
  }
  return rows;
});
