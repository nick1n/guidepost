import assert from "node:assert/strict";
import { it } from "@effect/vitest";
import { Effect, Result } from "effect";
import workbookMap from "#static/kdm/catalog/workbook-map.json";
import catalogJson from "#static/kdm/catalog/data.json";
import {
  decodeBackup,
  encodeBackup,
  previewWorkbookRows,
  exportCollectionRows,
  TransferError,
} from "#lib/kdm/collection/state/collection-transfer.ts";
import { reviewIndex } from "#lib/catalog-view.ts";
import { collectionKey, type Catalog } from "#lib/types/index.ts";

const data = reviewIndex(catalogJson as Catalog);
const mapped = workbookMap.rows[0];
const primaryKey = collectionKey(mapped.primary.contentId, mapped.primary.editionId);

it.effect("workbook export validates even omitted entries and preserves zero and synthetic editions", () =>
  Effect.gen(function* () {
    const catalog = reviewIndex({
      content: {},
      accessories: {},
      "included-only": {},
      homebrew: {},
      bundles: { box: { name: "Box", tags: [] } },
    });
    const key = collectionKey("box", "bundle");
    const rows = yield* exportCollectionRows({ [key]: { owned: false, copyNumber: 0 } }, catalog);
    assert.deepEqual(rows, [{ sheet: "Guidepost collection", row: 3, name: "Box", contentId: "box", editionId: "bundle", copyNumber: 0 }]);
    assert.deepEqual(yield* exportCollectionRows({ [key]: { owned: false } }, catalog), []);
    for (const badKey of ["invalid", '[ "box","bundle"]']) {
      const error = yield* Effect.flip(exportCollectionRows({ [badKey]: {} }, catalog));
      assert.equal(error.reason, "invalid-data");
    }
    const missing = yield* Effect.flip(exportCollectionRows({ [collectionKey("box", "other")]: {} }, catalog));
    assert.equal(missing.reason, "unknown-reference");
  }),
);

it.effect("ownership wins over a wish for the same edition across collection transfers", () =>
  Effect.gen(function* () {
    const core = collectionKey("core", "1-6");
    const sim = collectionKey("core", "sim");
    const entries = { [core]: { owned: true, wished: true, copyNumber: 42 }, [sim]: { wished: true } };
    const expected = { [core]: { owned: true, copyNumber: 42 }, [sim]: { wished: true } };
    const rows = yield* exportCollectionRows(entries, data);
    assert.deepEqual(rows, yield* exportCollectionRows(expected, data));
    assert.deepEqual(JSON.parse(yield* encodeBackup(entries, data)).entries, expected);
    assert.deepEqual(yield* decodeBackup(JSON.stringify({ formatVersion: 1, entries }), data), expected);
  }),
);

it.effect("exports and restores a versioned collection with stable edition IDs", () =>
  Effect.gen(function* () {
    const entries = { [primaryKey]: { owned: true, copyNumber: 42 } };
    const json = yield* encodeBackup(entries, data);
    assert.deepEqual(JSON.parse(json), { formatVersion: 1, entries });
    assert.deepEqual(yield* decodeBackup(json, data), entries);
  }),
);

it.effect("backup boundaries omit false flags and empty entries", () =>
  Effect.gen(function* () {
    const second = workbookMap.rows.find((row) => row.primary.contentId !== mapped.primary.contentId)!;
    const secondKey = collectionKey(second.primary.contentId, second.primary.editionId);
    const entries = { [primaryKey]: { owned: true, wished: false, missing: false }, [secondKey]: { owned: false } };
    const sparse = { [primaryKey]: { owned: true } };
    assert.deepEqual(JSON.parse(yield* encodeBackup(entries, data)).entries, sparse);
    assert.deepEqual(yield* decodeBackup(JSON.stringify({ formatVersion: 1, entries }), data), sparse);
  }),
);

it.effect("rejects malformed, unsupported, and invalid backups as typed errors", () =>
  Effect.gen(function* () {
    for (const json of [
      "{",
      JSON.stringify({ formatVersion: 2, entries: {} }),
      JSON.stringify({ formatVersion: 1, entries: { [` ${primaryKey}`]: {} } }),
      JSON.stringify({ formatVersion: 1, entries: { [collectionKey("kingdom-death-simulator", "dwelling-key")]: { owned: true } } }),
      JSON.stringify({ formatVersion: 1, entries: { [primaryKey]: { copyNumber: "42" } } }),
      JSON.stringify({ formatVersion: 1, entries: {}, extra: true }),
    ]) {
      const result = yield* Effect.result(decodeBackup(json, data));
      assert.ok(Result.isFailure(result));
      assert.ok(result.failure instanceof TransferError && result.failure.reason === "invalid-data");
    }
  }),
);

it.effect("backups preserve zero and numbers above run size", () =>
  Effect.gen(function* () {
    const catalog = reviewIndex({
      content: {
        limited: {
          name: "Limited",
          tags: [],
          editions: [{ id: "limited-run", label: "Renamed label", format: "physical" as const, numbered: true as const, runSize: 5000 }],
        },
      },
      bundles: {},
      homebrew: {},
      accessories: {},
      "included-only": {},
    });
    const key = collectionKey("limited", "limited-run");
    for (const copyNumber of [0, 5001, 9999]) {
      const entries = { [key]: { copyNumber } };
      assert.deepEqual(yield* decodeBackup(yield* encodeBackup(entries, catalog), catalog), entries);
    }
  }),
);

it.effect("merges identical spreadsheet selections without warnings", () =>
  Effect.gen(function* () {
    const row = { sheet: mapped.sheet, row: mapped.row, name: mapped.name, owned: true };
    const result = yield* previewWorkbookRows([row, row], data, workbookMap);
    assert.deepEqual(result, { entries: { [primaryKey]: { owned: true, wished: false } }, warnings: [] });
  }),
);

it.effect("rejects collection keys missing from the current catalog", () =>
  Effect.gen(function* () {
    for (const key of [collectionKey("missing-item", "item"), collectionKey(mapped.primary.contentId, "unknown-edition")]) {
      const json = JSON.stringify({ formatVersion: 1, entries: { [key]: { owned: true } } });
      const error = yield* Effect.flip(decodeBackup(json, data));
      assert.ok(error instanceof TransferError);
      assert.equal(error.reason, "unknown-reference");
      assert.equal(error.reference, key);
    }
  }),
);

it.effect("requires the workbook row name and exact release selection", () =>
  Effect.gen(function* () {
    const mismatch = yield* previewWorkbookRows(
      [{ sheet: mapped.sheet, row: mapped.row, name: "Changed name", owned: true }],
      data,
      workbookMap,
    );
    assert.deepEqual(mismatch.entries, {});
    assert.match(mismatch.warnings[0], /Changed name/u);

    const ambiguous = workbookMap.rows.find((row) =>
      Object.values(row.releaseEditions ?? {}).some((alternatives) => alternatives.length > 1),
    );
    assert.ok(ambiguous);
    const [column, alternatives] = Object.entries(ambiguous.releaseEditions ?? {}).find(([, targets]) => targets.length > 1)!;
    const row = { sheet: ambiguous.sheet, row: ambiguous.row, name: ambiguous.name, owned: true, releaseColumn: column };
    const unresolved = yield* previewWorkbookRows([row], data, workbookMap);
    assert.deepEqual(unresolved.entries, {});
    assert.match(unresolved.warnings[0], /More than one edition/u);

    const selected = yield* previewWorkbookRows([{ ...row, editionId: alternatives[0].editionId }], data, workbookMap);
    assert.deepEqual(selected.entries[collectionKey(alternatives[0].contentId, alternatives[0].editionId)], { owned: true, wished: false });
  }),
);

it.effect("imports only the selected edition of a shared row unless both releases are checked", () =>
  Effect.gen(function* () {
    const source = workbookMap.rows.find(
      (row) => row.related?.length && row.primary.editionId === "first-run" && row.releaseEditions?.N?.[0].editionId === "encore",
    )!;
    const row = { sheet: source.sheet, row: source.row, name: source.name, owned: true };
    const first = { ...row, copyNumber: 7 };
    const encore = { ...row, releaseColumn: "N", editionId: "encore" };
    const firstKey = collectionKey(source.primary.contentId, "first-run");
    const encoreKey = collectionKey(source.primary.contentId, "encore");
    const owned = { owned: true, wished: false };
    const numbered = { ...owned, copyNumber: 7 };
    assert.deepEqual((yield* previewWorkbookRows([first], data, workbookMap)).entries, { [firstKey]: numbered });
    assert.deepEqual((yield* previewWorkbookRows([encore], data, workbookMap)).entries, { [encoreKey]: owned });
    const both = yield* previewWorkbookRows([{ ...first, releaseColumn: "M" }, encore], data, workbookMap);
    assert.deepEqual(both, { entries: { [firstKey]: numbered, [encoreKey]: owned }, warnings: [] });
  }),
);

it.effect("skips the whole row when an explicitly selected release is unavailable and imports other rows", () =>
  Effect.gen(function* () {
    const shared = workbookMap.rows.find((row) => row.related?.length)!;
    const broken = { ...shared, releaseEditions: { M: [shared.primary], N: [{ ...shared.related![0], editionId: "unknown-edition" }] } };
    const mapping = { ...workbookMap, rows: [mapped, broken] };
    const row = { sheet: shared.sheet, row: shared.row, name: shared.name, owned: true };
    const input = [
      { ...row, releaseColumn: "M" },
      { ...row, releaseColumn: "N" },
      { sheet: mapped.sheet, row: mapped.row, name: mapped.name, owned: true },
    ];
    const { entries, warnings } = yield* previewWorkbookRows(input, data, mapping);
    assert.deepEqual(entries, { [primaryKey]: { owned: true, wished: false } });
    assert.equal(warnings.length, 1);
    assert.ok(warnings[0].includes(`${shared.sheet}, row ${shared.row} (${shared.name})`));
    assert.ok(!warnings[0].includes("unknown-edition"));
  }),
);

it.effect("rejects malformed mappings and skips invalid import rows", () =>
  Effect.gen(function* () {
    const source = workbookMap.rows.find((row) => row.related?.length)!;
    const valid = { ...workbookMap, rows: [source] };
    const { ownershipScope: _scope, ...withoutScope } = source;
    for (const mapping of [
      { ...valid, rows: [{ ...source, row: 1 }] },
      { ...valid, rows: [withoutScope] },
      { ...valid, rows: [{ ...source, notes: "Personal cells" }] },
      { ...valid, rows: [{ ...source, releaseEditions: { M: [source.primary, source.primary] } }] },
      { ...valid, source: { ...valid.source, id: "another-workbook" } },
      { ...valid, rows: [source, { ...source, name: "Other product" }] },
    ]) {
      const error = yield* Effect.flip(previewWorkbookRows([], data, mapping));
      assert.ok(error instanceof TransferError);
      assert.equal(error.reason, "invalid-data");
      assert.equal(error.message, "Spreadsheet mapping is invalid.");
    }
    for (const row of [
      { sheet: source.sheet, row: 1, name: source.name },
      { sheet: source.sheet, row: source.row, name: source.name, notes: "Private" },
    ]) {
      const result = yield* previewWorkbookRows([row], data, valid);
      assert.deepEqual(result.entries, {});
      assert.ok(result.warnings[0].includes(source.name));
    }
    const product = { sheet: source.sheet, row: source.row, name: source.name };
    const mixed = yield* previewWorkbookRows(
      [
        { ...product, owned: true },
        { ...product, notes: "Private" },
        { sheet: mapped.sheet, row: mapped.row, name: mapped.name, owned: true },
      ],
      data,
      workbookMap,
    );
    assert.deepEqual(mixed.entries, { [primaryKey]: { owned: true, wished: false } });
    assert.equal(mixed.warnings.length, 1);
    assert.ok(!mixed.warnings[0].includes("Private"));
  }),
);
