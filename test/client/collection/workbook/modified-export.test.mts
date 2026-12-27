import assert from "node:assert/strict";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import ExcelJS from "exceljs";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { reviewIndex } from "#lib/catalog-view.ts";
import { Collection } from "#lib/kdm/collection/state/collection.svelte.ts";
import { mapping, readWorkbook, resolveDrafts, writeWorkbook } from "#lib/kdm/collection/workbook/file.ts";
import { collectionKey, type Catalog } from "#lib/types/index.ts";
import { metadataColumn, sheets, simulatorSheet } from "#lib/types/workbook.ts";
import catalogJson from "#static/kdm/catalog/data.json";
import { makeStore } from "../test-store.ts";

const catalog = catalogJson as Catalog;
const catalogIndex = reviewIndex(catalog);
const core = collectionKey("core", "1-6");
const grimmory = collectionKey("grimmory", "first-run");
const aya = collectionKey("questing-aya", "first-run");
const dice = collectionKey("dice-parasite-queen", "item");
const shirt = collectionKey("shirt-honeycomb-weaver", "item");
const digital = collectionKey("core", "sim");
const catEater = collectionKey("cat-eater-knight", "plastic");

function productRow(sheet: ExcelJS.Worksheet, contentId: string, editionId: string) {
  let found: ExcelJS.Row | undefined;
  sheet.eachRow((row) => {
    const text = row.getCell(metadataColumn).text;
    if (
      text.startsWith("{") &&
      JSON.parse(text).entries.some((entry: Record<string, unknown>) => entry.contentId === contentId && entry.editionId === editionId)
    ) {
      assert.equal(found, undefined, `${contentId} ${editionId} has more than one row on ${sheet.name}`);
      found = row;
    }
  });
  assert.ok(found, `${contentId} ${editionId} is missing from ${sheet.name}`);
  return found;
}

it.effect.each([19, 271, 3701])("preserves edition identity and explicit edits in a reorganized export (seed %i)", (seed) =>
  Effect.gen(function* () {
    const snapshot = {
      [core]: { owned: true },
      [grimmory]: { owned: true, copyNumber: 124 },
      [aya]: { owned: true, copyNumber: 12 },
      [dice]: { owned: true },
      [digital]: { wished: true },
    };
    const collection = new Collection(catalog);
    const store = makeStore(snapshot);
    yield* collection.setStore(store);
    const bytes = yield* writeWorkbook(yield* collection.exportWorkbook(), catalogIndex.entries);
    const source = new ExcelJS.Workbook();
    yield* Effect.promise(() => source.xlsx.load(bytes.buffer));

    let state = seed;
    function choose(max: number) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state % max;
    }

    const edited = new ExcelJS.Workbook();
    const variants = [
      {
        original: sheets[0],
        name: "Models I keep",
        columns: "ABCDEFGHIJKLMNO",
        drop: ["J", "K", "CDEFGHILMNO"[choose(11)]],
        headerRows: 1,
      },
      { original: sheets[1], name: "Merch", columns: "ABC", drop: ["A"], headerRows: 2 },
      { original: simulatorSheet, name: "Digital library", columns: "ABCDEFG", drop: ["D", "E"], headerRows: 1 },
    ];
    assert.ok(source.getWorksheet(sheets[2]), "The omitted Dice Catalog was exported");
    for (const variant of variants) {
      const original = source.getWorksheet(variant.original);
      assert.ok(original);
      const sheet = edited.addWorksheet(variant.name);
      for (let index = choose(4); index > 0; index--) sheet.addRow(["Personal notes"]);
      const columns = [...variant.columns.split("").filter((column) => !variant.drop.includes(column)), metadataColumn, "Notes", "Trade"];
      for (let index = columns.length - 1; index > 0; index--) {
        const other = choose(index + 1);
        [columns[index], columns[other]] = [columns[other], columns[index]];
      }
      const position = (column: string) => columns.indexOf(column) + 1;
      sheet.getColumn(position(metadataColumn)).hidden = true;

      const keep = new Set<number>();
      let deleted: number | undefined;
      const accessory = variant.original === sheets[1];
      const name = accessory ? "C" : "B";
      let unselectedName: string;
      if (variant.original === sheets[0]) {
        const selected = productRow(original, "core", "1-6");
        assert.equal(selected.getCell("A").value, true);
        selected.getCell("A").value = false;
        keep.add(selected.number);
        keep.add(productRow(original, "questing-aya", "first-run").number);
        const removed = productRow(original, "grimmory", "first-run");
        deleted = removed.number;
        unselectedName = removed.getCell(name).text;
      } else if (variant.original === sheets[1]) {
        const selected = productRow(original, "shirt-honeycomb-weaver", "item");
        assert.equal(selected.getCell("B").value, false);
        selected.getCell("B").value = true;
        keep.add(selected.number);
        unselectedName = selected.getCell(name).text;
      } else {
        const selected = productRow(original, "core", "sim");
        assert.equal(selected.getCell("C").value, true);
        keep.add(selected.number);
        unselectedName = selected.getCell(name).text;
      }

      original.eachRow((row) => {
        const header = row.number <= variant.headerRows;
        if (!header && (row.number === deleted || (!keep.has(row.number) && choose(11) === 0))) return;
        if (!header && choose(31) === 0) {
          const inserted = sheet.addRow([]);
          inserted.getCell(position(name)).value = "Extra " + row.number;
          inserted.getCell(position("Trade")).value = true;
        }
        const cells = columns.map((column) => {
          if (column === "Notes") return header ? "Notes" : "Personal note";
          if (column === "Trade") return header ? "Trade" : choose(2) === 0;
          return row.getCell(column).value;
        });
        sheet.addRow(cells);
      });

      const nameColumn = position(name);
      const ownedColumn = position(accessory ? "B" : "A");
      const junk = sheet.addRow([]);
      junk.getCell(nameColumn).value = "Uncataloged test product";
      junk.getCell(ownedColumn).value = true;
      const unselected = sheet.addRow([]);
      unselected.getCell(nameColumn).value = unselectedName;
    }

    const rewritten = yield* Effect.promise(() => edited.xlsx.writeBuffer());
    const { drafts, warnings } = yield* readWorkbook(new File([new Uint8Array(rewritten)], "reorganized.xlsx"), catalogIndex.entries);
    assert.equal(warnings.length, variants.length);
    for (const warning of warnings) assert.match(warning, /Uncataloged test product/u);
    const rows = resolveDrafts(drafts);
    assert.ok(
      rows,
      `Unexpected release choices: ${drafts
        .filter((draft) => draft.options.length)
        .map((draft) => draft.row.name)
        .join(", ")}`,
    );
    assert.deepEqual(
      rows
        .map((row) => {
          assert.equal(row.sheet, "Guidepost collection");
          return [collectionKey(row.contentId, row.editionId), row.sourceSheet, row.owned, row.wished, row.copyNumber];
        })
        .sort(([a], [b]) => String(a).localeCompare(String(b))),
      [
        [core, "Models I keep", false, false, undefined],
        [aya, "Models I keep", true, false, 12],
        [shirt, "Merch", true, false, undefined],
        [digital, "Digital library", false, true, undefined],
      ].sort(([a], [b]) => String(a).localeCompare(String(b))),
    );

    yield* collection.importWorkbook(rows);
    assert.deepEqual(store.state, {
      [grimmory]: snapshot[grimmory],
      [aya]: snapshot[aya],
      [dice]: snapshot[dice],
      [digital]: snapshot[digital],
      [shirt]: { owned: true },
    });
  }),
);

it.effect.each(["all", "selected rows"])("recovers visible values from a real export after stripping metadata from %s", (strip) =>
  Effect.gen(function* () {
    const source = new Collection(catalog);
    yield* source.setStore(
      makeStore({
        [core]: { owned: true },
        [aya]: { owned: true, copyNumber: 12 },
        [shirt]: { owned: true },
        [dice]: { owned: true },
        [digital]: { wished: true },
        [catEater]: { wished: true },
      }),
    );
    const bytes = yield* writeWorkbook(yield* source.exportWorkbook(), catalogIndex.entries);
    // Modify only the exported XML. Loading a second editable workbook here
    // retains all of its cells and styles while the importer builds its own view.
    const archive = unzipSync(bytes);
    let manifest = strFromU8(archive["xl/workbook.xml"]);
    let removed = 0;
    for (const [index, name] of [...sheets, simulatorSheet].entries()) {
      manifest = manifest.replace(`name="${name}"`, `name="Renamed ${index}"`);
      const path = `xl/worksheets/sheet${index + 1}.xml`;
      const xml = strFromU8(archive[path]).replace(/<c r="AZ\d+"[^>]*>[\s\S]*?<\/c>/gu, (cell) => {
        const selected = /"state":\{[^}]/u.test(cell);
        const blank = cell.includes('"contentId":"grimmory","editionId":"first-run"');
        if (strip !== "all" && !selected && !blank) return cell;
        removed++;
        return "";
      });
      archive[path] = strToU8(xml);
    }
    assert.ok(strip === "all" ? removed > 600 : removed === 7, `Removed ${removed} cells`);
    archive["xl/workbook.xml"] = strToU8(manifest);
    const edited = zipSync(archive, { level: 1 });
    const { drafts, warnings } = yield* readWorkbook(new File([new Uint8Array(edited)], "stripped.xlsx"), catalogIndex.entries);
    assert.equal(warnings.filter((warning) => warning.includes("visible cells")).length, 4);
    assert.equal(warnings.length, 4);
    const rows = resolveDrafts(drafts);
    assert.ok(
      rows,
      `Unexpected release choices: ${drafts
        .filter((draft) => draft.options.length)
        .map((draft) => draft.row.name)
        .join(", ")}`,
    );

    const target = new Collection(catalog);
    const store = makeStore({ [grimmory]: { owned: true } });
    yield* target.setStore(store);
    const preview = yield* target.previewWorkbook(rows, mapping);
    assert.deepEqual(Object.keys(preview).sort(), [core, aya, shirt, dice, digital, catEater].sort());
    yield* target.importWorkbook(rows, mapping);
    assert.deepEqual(store.state, {
      [core]: { owned: true },
      [aya]: { owned: true, copyNumber: 12 },
      [shirt]: { owned: true },
      [dice]: { owned: true },
      [digital]: { wished: true },
      [catEater]: { wished: true },
      [grimmory]: { owned: true },
    });
  }),
);

it.effect("does not turn supplied models into purchases and asks which release a visible wish belongs to", () =>
  Effect.gen(function* () {
    const box = collectionKey("set-pinups-of-death-series-3", "box");
    const source = new Collection(catalog);
    yield* source.setStore(makeStore({ [box]: { owned: true }, [aya]: { wished: true } }));
    const bytes = yield* writeWorkbook(yield* source.exportWorkbook(), catalogIndex.entries);
    const original = new ExcelJS.Workbook();
    yield* Effect.promise(() => original.xlsx.load(bytes.buffer));
    const sheet = original.getWorksheet(sheets[0]);
    assert.ok(sheet);
    assert.equal(productRow(sheet, "pinup-storm-knight-armor", "plastic").getCell("A").value, true);
    const stripped = new ExcelJS.Workbook();
    const visible = stripped.addWorksheet("Reordered");
    const columns = ["O", "H", "A", "J", "B", "I", "N", "M", "K"];
    sheet.eachRow((row) => {
      visible.addRow(columns.map((column) => row.getCell(column).value));
    });
    const buffer = yield* Effect.promise(() => stripped.xlsx.writeBuffer());
    const { drafts, warnings } = yield* readWorkbook(new File([new Uint8Array(buffer)], "visible.xlsx"), catalogIndex.entries);
    assert.equal(warnings.length, 1, warnings.join("\n"));
    const choices = drafts.filter((draft) => draft.options.length);
    assert.equal(choices.length, 1);
    const [wish] = choices;
    assert.equal(wish.row.wished, true);
    const release = wish.options.find((option) => option.editionId === "first-run");
    assert.ok(release);
    const rows = resolveDrafts(drafts, { [wish.id]: JSON.stringify(release) });
    assert.ok(rows);
    const target = new Collection(catalog);
    const store = makeStore();
    yield* target.setStore(store);
    yield* target.importWorkbook(rows, mapping);
    assert.deepEqual(store.state, { [box]: { owned: true }, [aya]: { wished: true } });
  }),
);
