import { asset } from "$app/paths";
import { Effect, Schema } from "effect";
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
  releaseColumns,
  WorkbookMapSchema,
  WorkbookRowsSchema,
  type MappingRow,
  type WorkbookMap,
  type WorkbookRow,
  type MappedWorkbookRow,
  type CollectionWorkbookRow,
} from "#lib/types/workbook.ts";
import { normalizeEntry, normalizeSnapshot } from "#lib/types/collection.ts";
import { acquisitionKey, mergeSharedAcquisitions } from "./collection-identity.ts";
export type { WorkbookMap, WorkbookRow } from "#lib/types/workbook.ts";

export class TransferError extends Schema.TaggedError<TransferError>()("TransferError", {
  operation: Schema.Literals(["export", "import", "preview"]),
  reason: Schema.Literals(["invalid-data", "unknown-reference", "ambiguous"]),
  message: Schema.String,
  reference: Schema.optionalKey(Schema.String),
}) {}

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

const decodeMapping = Effect.fn("CollectionTransfer.decodeMapping")(function* (operation: TransferError["operation"], mapping?: unknown) {
  const prepared = typeof mapping === "object" && mapping !== null ? preparedMappings.get(mapping) : undefined;
  if (prepared) return prepared;
  const input =
    mapping ??
    (yield* HttpClient.get(asset("kdm/catalog/workbook-map.json")).pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap((response) => response.json),
      Effect.mapError(() => invalid(operation, "Workbook mapping could not be loaded.")),
      Effect.provide(FetchHttpClient.layer),
    ));
  const map = yield* Schema.decodeUnknownEffect(WorkbookMapSchema, { onExcessProperty: "error" })(input).pipe(
    Effect.mapError(() => invalid(operation, "Workbook mapping is invalid.")),
  );
  return indexWorkbookMap(map);
});

function findItem(catalog: CatalogIndex, contentId: string, editionId: string, category?: string) {
  const item = catalog.byId.get(contentId);
  if (!item || (category !== undefined && item.category !== category)) return;
  return item.editions?.some((edition) => edition.id === editionId) ? item : undefined;
}

function conflictingOwnership(operation: TransferError["operation"], key: string) {
  return invalid(operation, `Collection entry ${key} cannot be both owned and wished.`, key);
}

function unknownEntry(operation: TransferError["operation"], key: string) {
  return new TransferError({
    operation,
    reason: "unknown-reference",
    message: `Collection entry ${key} does not match the current catalog.`,
    reference: key,
  });
}

const validateEntry = Effect.fnUntraced(function* (
  key: string,
  entry: EntryState,
  catalog: CatalogIndex,
  operation: TransferError["operation"],
) {
  if (entry.owned && entry.wished) return yield* conflictingOwnership(operation, key);
  const [contentId, editionId] = yield* Effect.fromResult(parseCollectionKey(key)).pipe(
    Effect.mapError(() => invalid(operation, "Collection entry has an invalid key.", key)),
  );
  const item = findItem(catalog, contentId, editionId);
  if (!item) return yield* unknownEntry(operation, key);
  return { contentId, editionId, name: item.name };
});

// Key validation happens in validateEntry so exports can reuse the parsed IDs.
const decodeExport = Schema.decodeUnknownEffect(CollectionEntryStatesSchema, { onExcessProperty: "error" });
const invalidExport = () => invalid("export", "Collection data is invalid.");

const validateBackup = Effect.fn("CollectionTransfer.validateBackup")(function* (
  snapshot: CollectionSnapshot,
  catalog: CatalogIndex,
  operation: "import" | "export",
) {
  for (const [key, entry] of Object.entries(snapshot)) {
    if (acquisitionKey(key) !== key) return yield* invalid(operation, "Saved entries must use acquisition keys.", key);
    yield* validateEntry(key, entry, catalog, operation);
  }
  return normalizeSnapshot(snapshot);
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

export const previewWorkbookRows = Effect.fn("CollectionTransfer.previewWorkbookRows")(function* (
  input: unknown,
  catalog: CatalogIndex,
  mapping?: unknown,
) {
  const rows = yield* Schema.decodeUnknownEffect(WorkbookRowsSchema, { onExcessProperty: "error" })(input).pipe(
    Effect.mapError(() => invalid("preview", "Workbook rows are invalid.")),
  );
  const direct = rows.length > 0 && rows.every((row) => row.sheet === "Guidepost collection");
  const indexed = direct ? undefined : yield* decodeMapping("preview", mapping);
  return yield* resolveWorkbookRows(rows, catalog, indexed?.byLocator, "preview");
});

// Inputs are decoded at the public boundary; exports reuse the same resolution rules without decoding them again.
const resolveWorkbookRows = Effect.fn("CollectionTransfer.resolveWorkbookRows")(function* (
  rows: readonly WorkbookRow[],
  catalog: CatalogIndex,
  byLocator: ReadonlyMap<string, MappingRow> | undefined,
  operation: "preview" | "export",
) {
  const entries: Record<string, EntryState> = {};
  const seenRows = new Set<string>();
  const directTargets = new Set<string>();
  for (const row of rows) {
    if (row.sheet === "Guidepost collection") {
      const key = collectionKey(row.contentId, row.editionId);
      if (entries[key]) return yield* invalid(operation, `Workbook repeats collection edition ${key}.`, key);
      if (!findItem(catalog, row.contentId, row.editionId)) return yield* unknownEntry(operation, key);
      directTargets.add(key);
      entries[key] = {
        ...(row.owned === undefined ? {} : { owned: row.owned }),
        ...(row.wished === undefined ? {} : { wished: row.wished }),
        ...(row.missing === undefined ? {} : { missing: row.missing }),
        ...(row.copyNumber === undefined ? {} : { copyNumber: row.copyNumber }),
      };
      continue;
    }
    const locator = workbookLocator(row);
    const selection = JSON.stringify([row.sheet, row.row, row.releaseColumn ?? null]);
    if (seenRows.has(selection)) return yield* invalid(operation, `Workbook selection ${selection} appears more than once.`, locator);
    seenRows.add(selection);
    const source = byLocator?.get(locator);
    if (!source || source.name !== row.name) {
      return yield* new TransferError({
        operation,
        reason: "unknown-reference",
        message: `Workbook row ${row.sheet}, ${row.row} does not match the mapping name and location.`,
        reference: locator,
      });
    }
    const alternatives = row.releaseColumn ? source.releaseEditions?.[row.releaseColumn] : undefined;
    if (row.releaseColumn && (!alternatives || alternatives.length === 0)) {
      return yield* new TransferError({
        operation,
        reason: "unknown-reference",
        message: `Workbook row ${row.sheet}, ${row.row} has no ${row.releaseColumn} release mapping.`,
        reference: locator,
      });
    }
    const candidates = alternatives ?? [source.primary];
    const selected = row.editionId ? candidates.filter((candidate) => candidate.editionId === row.editionId) : candidates;
    if (selected.length === 0) {
      return yield* new TransferError({
        operation,
        reason: "unknown-reference",
        message: `Edition ${row.editionId} is not mapped to workbook row ${row.sheet}, ${row.row}.`,
        reference: locator,
      });
    }
    if (selected.length > 1) {
      return yield* new TransferError({
        operation,
        reason: "ambiguous",
        message: `Workbook row ${row.sheet}, ${row.row} has multiple release editions. Select an edition ID.`,
        reference: locator,
      });
    }
    const selectedTarget = selected[0];
    const targets = source.ownershipScope === "source-row" ? [selectedTarget, ...(source.related ?? [])] : selected;
    for (const target of targets) {
      const key = collectionKey(target.contentId, target.editionId);
      if (directTargets.has(key)) return yield* invalid(operation, `Workbook repeats collection edition ${key}.`, key);
      if (!findItem(catalog, target.contentId, target.editionId, target.category)) {
        return yield* new TransferError({
          operation,
          reason: "unknown-reference",
          message: `Mapped edition ${key} does not match the current catalog.`,
          reference: key,
        });
      }
      const entry = {
        ...(row.owned === undefined ? {} : { owned: row.owned }),
        ...(row.owned ? { wished: false } : row.wished === undefined ? {} : { wished: row.wished }),
        ...(row.copyNumber === undefined || target !== selectedTarget ? {} : { copyNumber: row.copyNumber }),
      };
      const previous = entries[key];
      if (
        previous &&
        Object.entries(entry).some(([field, value]) => Object.hasOwn(previous, field) && previous[field as keyof EntryState] !== value)
      ) {
        return yield* invalid(operation, `Workbook rows assign conflicting values to ${key}.`, key);
      }
      entries[key] = { ...previous, ...entry };
    }
  }
  for (const [key, entry] of Object.entries(entries)) {
    if (entry.owned && entry.wished) return yield* conflictingOwnership(operation, key);
  }
  return entries;
});

// These rows contain only collection fields and product locators. The XLSX adapter owns cell handling.
export const exportWorkbookRows = Effect.fn("CollectionTransfer.exportWorkbookRows")(function* (
  snapshot: CollectionSnapshot,
  catalog: CatalogIndex,
  mapping?: unknown,
) {
  const validated = yield* decodeExport(snapshot).pipe(Effect.mapError(invalidExport));
  for (const [key, entry] of Object.entries(validated)) yield* validateEntry(key, entry, catalog, "export");
  const entries = normalizeSnapshot(mergeSharedAcquisitions(validated));
  const { map, byLocator } = yield* decodeMapping("export", mapping);
  const rows: MappedWorkbookRow[] = [];
  const represented = new Set<string>();
  for (const source of map.rows) {
    const selections = [
      { target: source.primary, releaseColumn: undefined },
      ...releaseColumns.flatMap((releaseColumn) =>
        (source.releaseEditions?.[releaseColumn] ?? []).map((target) => ({ target, releaseColumn })),
      ),
    ];
    for (const { target, releaseColumn } of selections) {
      const key = acquisitionKey(collectionKey(target.contentId, target.editionId));
      const entry = entries[key];
      if (!entry || represented.has(key)) continue;
      if (source.ownershipScope === "source-row") {
        for (const related of source.related ?? []) {
          const relatedKey = acquisitionKey(collectionKey(related.contentId, related.editionId));
          const relatedEntry = entries[relatedKey];
          if (
            !relatedEntry ||
            relatedEntry.owned !== entry.owned ||
            relatedEntry.wished !== entry.wished ||
            relatedEntry.copyNumber !== undefined
          ) {
            return yield* invalid(
              "export",
              `Workbook row ${source.sheet}, ${source.row} cannot represent separate collection values for ${relatedKey}.`,
              relatedKey,
            );
          }
          represented.add(relatedKey);
        }
      }
      rows.push({
        sheet: source.sheet,
        row: source.row,
        name: source.name,
        editionId: target.editionId,
        ...entry,
        ...(releaseColumn ? { releaseColumn } : {}),
      });
      represented.add(key);
    }
  }
  for (const key of Object.keys(entries)) {
    if (!represented.has(key))
      return yield* new TransferError({
        operation: "export",
        reason: "unknown-reference",
        message: `Collection entry ${key} has no workbook mapping.`,
        reference: key,
      });
  }
  // Revalidate the chosen row identities so exports cannot silently change collection values.
  const roundtrip = mergeSharedAcquisitions(yield* resolveWorkbookRows(rows, catalog, byLocator, "export"));
  if (
    Object.keys(roundtrip).length !== Object.keys(entries).length ||
    Object.entries(entries).some(
      ([key, entry]) =>
        !roundtrip[key] ||
        Boolean(roundtrip[key].owned) !== Boolean(entry.owned) ||
        Boolean(roundtrip[key].wished) !== Boolean(entry.wished) ||
        Boolean(roundtrip[key].missing) !== Boolean(entry.missing) ||
        roundtrip[key].copyNumber !== entry.copyNumber,
    )
  )
    return yield* invalid("export", "Workbook rows cannot represent this collection without changing its values.");
  return rows;
});

// Fresh workbooks use catalog identities directly, independent of the original spreadsheet's coverage and shared rows.
export const exportCollectionRows = Effect.fn("CollectionTransfer.exportCollectionRows")(function* (
  snapshot: CollectionSnapshot,
  catalog: CatalogIndex,
) {
  const decoded = yield* decodeExport(snapshot).pipe(Effect.mapError(invalidExport));
  const rows: CollectionWorkbookRow[] = [];
  for (const [key, entry] of Object.entries(decoded)) {
    const target = yield* validateEntry(key, entry, catalog, "export");
    const fields = normalizeEntry(entry);
    if (!Object.keys(fields).length) continue;
    rows.push({ sheet: "Guidepost collection", row: rows.length + 3, ...target, ...fields });
  }
  return rows;
});
