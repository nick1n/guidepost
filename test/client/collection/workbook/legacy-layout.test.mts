import assert from "node:assert/strict";
import { it } from "vitest";
import type { Sheet } from "read-excel-file/universal";
import { legacySheets } from "#lib/kdm/collection/workbook/legacy-layout.ts";
import { decodeWorkbookMap } from "#lib/types/workbook.ts";
import workbookMap from "#static/kdm/catalog/workbook-map.json";

const { rows } = decodeWorkbookMap(workbookMap);
const miniatures = rows.filter(({ sheet }) => sheet === "KDM Miniatures");
const read = (workbook: Sheet[], warnings: string[]) => legacySheets(workbook, warnings, rows);

it("recovers a renamed miniature tab with shifted headings, reordered release columns, and moved products", () => {
  const [first, second] = miniatures;
  const workbook: Sheet[] = [
    {
      sheet: "Notes",
      data: [
        ["Model", "Owned", "Wanted"],
        [first.name, true, false],
      ],
    },
    {
      sheet: "My models",
      data: [
        ["personal notes"],
        [null, "  Encore ", "General", null, "Model", "Want", "In\nCollection", "First Run", null, "FR #", "Materials Released"],
        [null, false, true, true, second.name, "Resin", "Plastic", false, 17, "of 500", "Plastic"],
        [null, true, false, false, first.name],
      ],
    },
  ];
  const warnings: string[] = [];
  const [sheet, other] = read(workbook, warnings);
  assert.equal(other, undefined);
  assert.deepEqual(warnings, []);
  assert.equal(sheet.sheet, "KDM Miniatures");
  assert.equal(sheet.sourceSheet, "My models");
  assert.equal(sheet.sourceRows.get(second.row), 3);
  assert.equal(sheet.sourceColumns.get("M"), "H");
  const row = sheet.data[second.row - 1];
  assert.deepEqual(row.slice(0, 2), [true, second.name]);
  assert.deepEqual(row.slice(7, 15), ["Plastic", "Plastic", "Resin", 17, "of 500", false, false, true]);
  assert.deepEqual(sheet.data[first.row - 1].slice(12, 15), [null, true, false]);
});

it("recognizes renamed shirt and dice tabs from the original headings and matching products", () => {
  for (const { sheet, row, name } of workbookMap.rows.filter(({ sheet }) => sheet !== "KDM Miniatures")) {
    const heading = sheet === "Shirt Catalog" ? "Shirts" : "Death Dice";
    const [result] = read(
      [
        {
          sheet: "My accessories",
          data: [
            [null, null, null, heading],
            [null, null, true, name],
          ],
        },
      ],
      [],
    );
    assert.equal(result.sheet, sheet);
    assert.equal(result.data[1][2], heading);
    assert.deepEqual(result.data[row - 1], [null, true, name]);
  }
});

it("keeps generic Model lists available to the generic importer", () => {
  const [{ name }] = miniatures;
  assert.deepEqual(
    read(
      [
        {
          sheet: "Collection",
          data: [
            ["Model", "Owned", "Wanted"],
            [name, true, false],
          ],
        },
      ],
      [],
    ),
    [],
  );
});

it("does not assign moved duplicate names to any canonical row", () => {
  const duplicates = miniatures.filter(({ name }) => name === "Lune");
  const [result] = read(
    [
      {
        sheet: "My miniatures",
        data: [
          [null, "Model", "Materials Released"],
          [true, "Lune"],
          [true, "Lune"],
        ],
      },
    ],
    [],
  );
  for (const { row } of duplicates) assert.notEqual(result.data[row - 1]?.[1], "Lune");
});

it("rejects competing tabs and skips duplicated release headings", () => {
  const [entry] = miniatures;
  const data = [
    [null, "Model", "Materials Released", "First Run", "First Run"],
    [true, entry.name, "Resin", true, true],
  ];
  const warnings: string[] = [];
  const [result] = read([{ sheet: "Original models", data }], warnings);
  assert.equal(result.data[entry.row - 1][12], null);
  assert.match(warnings[0], /first run.*more than once/u);
  warnings.length = 0;
  assert.deepEqual(
    read(
      [
        { sheet: "Original models", data },
        { sheet: "Other models", data },
      ],
      warnings,
    ),
    [],
  );
  assert.match(warnings[0], /More than one tab/u);
});
