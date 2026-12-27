import { unique } from "#lib/helpers.ts";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import type { Document, Element } from "@xmldom/xmldom";
import { it } from "@effect/vitest";
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { vi } from "vitest";
import { FetchHttpClient } from "effect/http";
import catalogJson from "#static/kdm/catalog/data.json";
import { collectionKey, type Catalog, type Edition } from "#lib/types/index.ts";
import { Collection } from "#lib/kdm/collection/state/collection.svelte.ts";
import { mergeSharedAcquisitions } from "#lib/kdm/collection/state/collection-identity.ts";
import { previewWorkbookRows } from "#lib/kdm/collection/state/collection-transfer.ts";
import { mapping, readWorkbook, writeWorkbook, resolveDrafts, type Draft } from "#lib/kdm/collection/workbook/file.ts";
import { readExport } from "#lib/kdm/collection/workbook/read-export.ts";
import { makeStore } from "../test-store.ts";
import { reviewIndex, reviewEntries, reviewEditions, type CatalogEntry } from "#lib/catalog-view.ts";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { columnIndex, elements, parseXml, serializeXml, setCell } from "#lib/kdm/collection/workbook/xml.ts";
import { templateBytes } from "#lib/kdm/collection/workbook/template.ts";
import { releasePairs, workbookProducts } from "#lib/kdm/collection/workbook/products.ts";
import {
  metadataColumn,
  templateMarker,
  sheets,
  simulatorSheet,
  releaseColumns,
  type WorkbookSheet,
  type TemplateEntry,
} from "#lib/types/workbook.ts";

function readDrafts(file: Pick<File, "size" | "arrayBuffer">) {
  return readWorkbook(file).pipe(
    Effect.map(({ drafts, warnings }) => {
      assert.deepEqual(warnings, []);
      return drafts;
    }),
  );
}

function resolvedRows(...args: Parameters<typeof resolveDrafts>) {
  const rows = resolveDrafts(...args);
  assert.ok(rows, "Expected all workbook choices to be resolved");
  return rows;
}

const data = catalogJson as Catalog;
const catalogIndex = reviewIndex(data);
const exportedSheets = [...sheets, simulatorSheet];
const products = workbookProducts(reviewEntries(data), mapping);
const first = mapping.rows[0];
const key = collectionKey(first.primary.contentId, first.primary.editionId);

it("applies overlays to the first matching direct row and leaves later duplicates in order", () => {
  const base = { sheet: "Guidepost collection", row: 2, name: "Model", contentId: "model", editionId: "first", owned: true } as const;
  const mapped = { sheet: "KDM Miniatures", row: 3, name: "Mapped", editionId: "first" } as const;
  const duplicate = { ...base, row: 4, owned: false };
  const other = { ...base, row: 5, editionId: "second" };
  const option = { contentId: base.contentId, editionId: base.editionId };
  const overlay = { sheet: other.sheet, row: 6, name: other.name, contentId: other.contentId, editionId: other.editionId, copyNumber: 42 };
  const drafts: Draft[] = [base, mapped, duplicate, other].map((row) => ({ id: String(row.row), row, options: [], hint: "" }));
  drafts.push({ id: "6", row: overlay, options: [option], hint: "", overlay: true });

  assert.deepEqual(resolvedRows(drafts, { "6": JSON.stringify(option) }), [{ ...base, ...overlay, ...option }, mapped, duplicate, other]);
});

it("pairs painter and remaster releases within their sculpt families and classifies their scale", () => {
  const editions: Edition[] = [
    { id: "first", label: "Painters: First Run", format: "physical" },
    { id: "encore", label: "Painters: Encore", format: "physical" },
    { id: "remaster-first", label: "Remaster: First Run", format: "physical" },
    { id: "remaster-encore", label: "Remaster: Encore", format: "physical" },
  ];
  assert.deepEqual(
    releasePairs(editions).map((pair) => pair.map((edition) => edition.id)),
    [
      ["first", "encore"],
      ["remaster-first", "remaster-encore"],
    ],
  );
  assert.equal(
    products.classifications([{ contentId: "woe-white-speaker", editionId: "first-run", label: "", material: "", state: {} }]).S,
    true,
  );
  for (const [contentId, editionId, expected] of [
    ["sci-fi-lucy", "painters", true],
    ["sci-fi-lucy", "first-run", false],
    ["death-high-intimacy-couple", "remaster-encore", false],
    ["necromancer-boss", "remaster-first-run", false],
    ["level-2-butcher-prototype", "first-run", false],
    ["sun-claws-esther", "first-run", false],
  ] as const)
    assert.equal(products.classifications([{ contentId, editionId, label: "", material: "", state: {} }]).S, expected, contentId);
});

it.effect("reads the same editable values and identities as the general XLSX reader on a fresh export", () =>
  Effect.gen(function* () {
    const bytes = yield* writeWorkbook(
      [
        {
          sheet: "Guidepost collection",
          row: 2,
          contentId: "questing-aya",
          editionId: "first-run",
          name: "Questing Aya",
          owned: true,
          copyNumber: 42,
        },
      ],
      catalogIndex.entries,
    );
    const fast = readExport(bytes.buffer);
    assert.ok(fast);
    const all = yield* Effect.promise(async () => (await import("read-excel-file/universal")).default(bytes.buffer, { trim: false }));
    for (const [index, sheet] of all.entries()) {
      assert.equal(fast[index].sheet, sheet.sheet);
      assert.equal(fast[index].data.length, sheet.data.length);
      const columns = index === 0 ? [0, 1, 7, 8, 9, 10, 11, 12, 13, 14, 51] : [0, 1, 2, 51];
      sheet.data.forEach((row, i) => {
        for (const column of columns)
          assert.equal(fast[index].data[i][column] ?? "", row[column] ?? "", `${sheet.sheet} row ${i + 1} column ${column + 1}`);
      });
    }
    const moved = editWorkbook(bytes, (worksheet) => {
      const [header] = elements(worksheet("KDM Miniatures"), "row");
      setCell(header, "K", "Notes");
      setCell(header, "Q", "Copy #");
    });
    assert.equal(readExport(moved.buffer), undefined);
  }),
);

it.effect("exports boolean cells as checkbox controls instead of overflowing TRUE/FALSE text", () =>
  Effect.gen(function* () {
    const archive = unzipSync(yield* writeWorkbook([], reviewEntries(data)));
    assert.ok(archive["xl/featurePropertyBag/featurePropertyBag.xml"], "Missing checkbox control definitions");
    const namespace = "http://schemas.microsoft.com/office/spreadsheetml/2022/featurepropertybag";
    const properties = parseXml(strFromU8(archive["xl/featurePropertyBag/featurePropertyBag.xml"]));
    const bags = Array.from(properties.getElementsByTagNameNS(namespace, "bag"));
    assert.deepEqual(
      bags.map((bag) => bag.getAttribute("type")),
      ["Checkbox", "XFControls", "XFComplement", "XFComplements"],
    );
    assert.equal(bags[1].textContent, "0");
    assert.equal(bags[2].textContent, "1");
    assert.equal(bags[3].textContent, "2");
    assert.match(strFromU8(archive["xl/_rels/workbook.xml.rels"]), /Target="featurePropertyBag\/featurePropertyBag.xml"/u);
    assert.match(strFromU8(archive["[Content_Types].xml"]), /ContentType="application\/vnd.ms-excel.featurepropertybag\+xml"/u);
    const styles = elements(parseXml(strFromU8(archive["xl/styles.xml"])), "cellXfs")[0];
    const formats = elements(styles, "xf");
    for (let sheet = 1; sheet <= exportedSheets.length; sheet++) {
      const document = parseXml(strFromU8(archive[`xl/worksheets/sheet${sheet}.xml`]));
      for (const cell of elements(document, "c").filter((cell) => cell.getAttribute("t") === "b")) {
        const style = formats[Number(cell.getAttribute("s"))];
        assert.ok(
          style?.getElementsByTagNameNS(namespace, "xfComplement").length,
          `Missing checkbox formatting on sheet ${sheet}, ${cell.getAttribute("r")}`,
        );
      }
    }
  }),
);

it.effect("excludes homebrew rows and saved homebrew state from the official collection workbook", () =>
  Effect.gen(function* () {
    const item = reviewEntries(data).find((item) => item.category === "homebrew")!;
    const bytes = yield* writeWorkbook(
      [{ sheet: "Guidepost collection", row: 2, name: item.name, contentId: item.id, editionId: reviewEditions(item)[0].id, owned: true }],
      reviewEntries(data),
    );
    const archive = unzipSync(bytes);
    for (let sheet = 1; sheet <= exportedSheets.length; sheet++) {
      const document = parseXml(strFromU8(archive[`xl/worksheets/sheet${sheet}.xml`]));
      for (const cell of elements(document, "c").filter((cell) => cell.getAttribute("r")?.startsWith(metadataColumn))) {
        const raw = elements(cell, "t")
          .map((node) => node.textContent)
          .join("");
        if (!raw.startsWith("{")) continue;
        for (const entry of JSON.parse(raw).entries)
          assert.notEqual(reviewEntries(data).find((item) => item.id === entry.contentId)?.category, "homebrew");
      }
    }
    assert.deepEqual(yield* readDrafts(file(bytes)), []);
  }),
);

it.effect("keeps released miniatures newest first and puts preorders last by expected release", () =>
  Effect.gen(function* () {
    const catalog = structuredClone(data);
    catalog.content["set-pathfinders-of-death"].editions![0].releaseWindow = "2098";
    catalog.content["vignette-of-death-super-survivors"].editions![0].releaseWindow = "2097 Q3";
    const hero = catalog.content["expansion-first-hero"].editions![0];
    delete hero.releaseWindow;
    hero.releaseDate = "2097-09-01";
    const bytes = yield* writeWorkbook([], reviewEntries(catalog));
    const workbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => workbook.xlsx.load(bytes.buffer));
    let previous = Infinity;
    const notes: string[] = [];
    workbook.getWorksheet("KDM Miniatures")!.eachRow((row, number) => {
      if (number === 1 || !row.getCell(metadataColumn).value) return;
      const note = row.getCell("AG").text;
      if (note.includes("Expected release:")) {
        notes.push(note);
        return;
      }
      assert.equal(notes.length, 0, `Released product after preorders at row ${number}`);
      const value = row.getCell("F").value;
      const date = value instanceof Date ? value.getTime() : typeof value === "number" ? value : -Infinity;
      assert.ok(date <= previous, `Release date order breaks at row ${number}: ${row.getCell("B").text}`);
      previous = date;
    });
    assert.deepEqual(notes.slice(-3), [
      "Expected release: 2097 Q3",
      "Expected release: 2097-09-01",
      "Crossover with Pathfinder. Expected release: 2098",
    ]);
  }),
);

it.effect("combines First Run and Encore on one product row with independent release checkboxes and state", () =>
  Effect.gen(function* () {
    const id = "level-2-butcher-prototype";
    const firstRun = collectionKey(id, "first-run");
    const encore = collectionKey(id, "encore");
    const snapshot = { [firstRun]: { owned: true, missing: true, copyNumber: 17 }, [encore]: { wished: true } };
    const collection = new Collection(data);
    yield* collection.setStore(makeStore(snapshot));
    const bytes = yield* writeWorkbook(yield* collection.exportWorkbook(), reviewEntries(data));
    const workbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => workbook.xlsx.load(bytes.buffer));
    const matches = productRows(workbook, id);
    assert.equal(matches.length, 1, "First Run and Encore must share one visible row");
    const row = matches[0];
    assert.equal(row.getCell("B").value, data.content[id].name);
    assert.equal(row.getCell("M").value, true);
    assert.equal(row.getCell("N").value, false);
    assert.equal(row.getCell("K").value, 17);
    const entries = JSON.parse(String(row.getCell(metadataColumn).value)).entries;
    assert.deepEqual(
      entries.map((entry: { editionId: string; column: string }) => [entry.editionId, entry.column]),
      [
        ["first-run", "M"],
        ["encore", "N"],
      ],
    );
    const unchanged = new Collection(data);
    const unchangedStore = makeStore();
    yield* unchanged.setStore(unchangedStore);
    yield* unchanged.importWorkbook(resolvedRows(yield* readDrafts(file(bytes))));
    assert.deepEqual(unchangedStore.state, snapshot);

    const edited = editWorkbook(bytes, (worksheet) => {
      const [row] = xmlProductRows(worksheet("KDM Miniatures"), id, "first-run");
      assert.ok(row);
      setCell(row, "M", false);
      setCell(row, "N", true);
      setCell(row, "K", "23");
      setCell(row, "L", "of 500*");
    });
    const target = new Collection(data);
    const store = makeStore();
    yield* target.setStore(store);
    yield* target.importWorkbook(resolvedRows(yield* readDrafts(file(edited))));
    assert.deepEqual(store.state, { [firstRun]: { copyNumber: 23 }, [encore]: { owned: true } });
  }),
);

it.effect("names colliding releases by edition or source and keeps Reforged separate from the original Cyclops Knight", () =>
  Effect.gen(function* () {
    const id = "cyclops-knight";
    const collection = new Collection(data);
    yield* collection.setStore(
      makeStore({
        [collectionKey(id, "first-run")]: { owned: true },
        [collectionKey(id, "reforged-first-run")]: { owned: true },
      }),
    );
    const bytes = yield* writeWorkbook(yield* collection.exportWorkbook(), reviewEntries(data));
    const workbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => workbook.xlsx.load(bytes.buffer));
    const names = workbook.getWorksheet("KDM Miniatures")!.getColumn("B").values;
    for (const name of [
      "Deathmas Gunborg (Box)",
      "White Speaker Koshka Miniature (Gift of Death)",
      "Allison The Twilight Knight Miniature (Promos of Death)",
      "Beyond the Wall Miniature (Promos of Death)",
      "Holiday White Speaker Nico Miniature",
    ])
      assert.ok(names.includes(name), name);
    const rows = productRows(workbook, id);
    assert.equal(rows.length, 2);
    const reforged = rows.find((row) => row.getCell("B").text === "Cyclops Knight (Reforged)");
    assert.ok(reforged);
    assert.equal(reforged.getCell("M").value, true);
    assert.equal(reforged.getCell("N").value, false);
    const edited = editWorkbook(bytes, (worksheet) => {
      const [row] = xmlProductRows(worksheet("KDM Miniatures"), id, "reforged-first-run");
      setCell(row, "M", false);
      setCell(row, "N", true);
    });
    const target = new Collection(data);
    const store = makeStore();
    yield* target.setStore(store);
    yield* target.importWorkbook(resolvedRows(yield* readDrafts(file(edited))));
    assert.deepEqual(store.state, {
      [collectionKey(id, "first-run")]: { owned: true },
      [collectionKey(id, "reforged-encore")]: { owned: true },
    });
  }),
);

it("adds a missing Encore to the existing First Run row without creating another product line", () => {
  const id = "golden-bat";
  const item = reviewEntries(data).find((item) => item.id === id)!;
  const source = mapping.rows.find((row) => row.primary.contentId === id)!;
  const products = workbookProducts([item], { ...mapping, rows: [source] });
  const {
    plans: [plan],
  } = products.planRows([], [{ name: source.sheet, rows: [{ row: source.row, name: source.name, material: "Resin" }] }]);
  assert.equal(plan.rows.size, 1);
  assert.equal(plan.additions.length, 0);
  assert.equal(plan.rows.get(source.row)?.name, source.name);
  assert.deepEqual(
    plan.rows.get(source.row)?.entries.map(({ editionId, column, state }) => ({ editionId, column, state })),
    [
      { editionId: "first-run", column: "M", state: {} },
      { editionId: "encore", column: "N", state: {} },
    ],
  );
});

it.effect("uses the First Run date for grouped releases and keeps different material releases on separate lines", () =>
  Effect.gen(function* () {
    const id = "level-2-butcher-prototype";
    const catalog = structuredClone(data);
    const editions = catalog.content[id].editions!;
    editions.find((edition) => edition.id === "first-run")!.releaseDate = "2025-01-15";
    const encore = editions.find((edition) => edition.id === "encore")!;
    encore.releaseDate = "2026-08-31";
    const grouped = new ExcelJS.Workbook();
    const bytes = yield* writeWorkbook([], reviewEntries(catalog));
    yield* Effect.promise(() => grouped.xlsx.load(bytes.buffer));
    const rows = productRows(grouped, id);
    assert.equal(rows.length, 1);
    assert.equal((rows[0].getCell("F").value as Date).toISOString().slice(0, 10), "2025-01-15");
    const variants = productRows(grouped, "black-friday-ninja-variant").filter((row) => {
      const entries = JSON.parse(String(row.getCell(metadataColumn).value)).entries as { editionId: string }[];
      return entries.some((entry) => ["first-run", "encore"].includes(entry.editionId));
    });
    assert.equal(variants.length, 2);

    encore.materials = ["Resin"];
    const separate = new ExcelJS.Workbook();
    const distinct = yield* writeWorkbook([], reviewEntries(catalog));
    yield* Effect.promise(() => separate.xlsx.load(distinct.buffer));
    assert.equal(productRows(separate, id).length, 2);
  }),
);

function productRows(workbook: ExcelJS.Workbook, contentId: string) {
  const rows: ExcelJS.Row[] = [];
  const sheet = workbook.getWorksheet("KDM Miniatures");
  assert.ok(sheet);
  sheet.eachRow((row) => {
    const raw = row.getCell(metadataColumn).value;
    if (
      typeof raw === "string" &&
      raw.startsWith("{") &&
      JSON.parse(raw).entries.some((entry: { contentId: string }) => entry.contentId === contentId)
    )
      rows.push(row);
  });
  return rows;
}

function editWorkbook(
  bytes: Uint8Array<ArrayBuffer>,
  edit: (worksheet: (name: WorkbookSheet | typeof simulatorSheet) => Document) => void,
) {
  const archive = unzipSync(bytes);
  const documents = new Map<string, Document>();
  edit((name) => {
    const path = `xl/worksheets/sheet${exportedSheets.indexOf(name) + 1}.xml`;
    let document = documents.get(path);
    if (!document) {
      document = parseXml(strFromU8(archive[path]));
      documents.set(path, document);
    }
    return document;
  });
  for (const [path, document] of documents) archive[path] = strToU8(serializeXml(document));
  return zipSync(archive);
}

function xmlProductRows(document: Document, contentId: string, editionId?: string) {
  return elements(document, "row").filter((row) => {
    const metadata = elements(row, "c").find((cell) => cell.getAttribute("r") === `${metadataColumn}${row.getAttribute("r")}`);
    const raw = metadata?.textContent;
    if (!raw?.startsWith("{")) return false;
    const entries: TemplateEntry[] = JSON.parse(raw).entries;
    return entries.some((entry) => entry.contentId === contentId && (editionId === undefined || entry.editionId === editionId));
  });
}

it.effect("exports painter First Run and Encore releases together with the correct release and scale checkboxes", () =>
  Effect.gen(function* () {
    const bytes = yield* writeWorkbook([], reviewEntries(data));
    const workbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => workbook.xlsx.load(bytes.buffer));
    for (const id of ["death-high-life-model-simone", "death-high-portraitist-snow", "grand-manner-portrait-simon"]) {
      const rows = productRows(workbook, id);
      assert.equal(rows.length, 1, id);
      const row = rows[0];
      assert.equal(row.getCell("B").text, `${data.content[id].name} (Painter's Scale)`);
      assert.equal(row.getCell("H").text, "Photoresin");
      for (const column of ["M", "N"]) assert.equal(row.getCell(column).value, false);
      assert.equal(row.getCell("S").value, true);
      assert.equal(row.getCell("T").value, null);
      const entries = JSON.parse(String(row.getCell(metadataColumn).value)).entries;
      assert.deepEqual(
        entries.map((entry: { editionId: string; column: string }) => [entry.editionId, entry.column]),
        [
          ["painters-first-run", "M"],
          ["painters-encore", "N"],
        ],
      );
    }
  }),
);

it.effect("exports physical sizes for new miniatures and leaves unknown measurements blank", () =>
  Effect.gen(function* () {
    const catalog = structuredClone(data);
    const variant = catalog.content["level-2-butcher-prototype"];
    variant.size = "30";
    for (const edition of variant.editions!) edition.size = "35 & 54";
    const bytes = yield* writeWorkbook([], reviewEntries(catalog));
    const workbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => workbook.xlsx.load(bytes.buffer));
    for (const [id, size] of [
      ["bust-monday", 50],
      ["deathmas-ashbloom", 30],
      ["lucy-of-dedheim", 50],
      ["death-high-simon-jr", 30],
      ["cat-eater-enchantress", 50],
      ["level-2-butcher-prototype", "35 & 54"],
      ["deathmas-erza", null],
    ] as const) {
      const rows = productRows(workbook, id);
      assert.ok(rows.length, id);
      for (const row of rows) assert.equal(row.getCell("E").value, size, id);
    }
  }),
);

it.effect("keeps material variants in Materials Released without repeating the material in Model", () =>
  Effect.gen(function* () {
    const bytes = yield* writeWorkbook([], reviewEntries(data));
    const workbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => workbook.xlsx.load(bytes.buffer));
    const rows = productRows(workbook, "questing-aya");
    assert.equal(rows.length, 2);
    assert.deepEqual(
      rows.map((row) => row.getCell("B").text),
      ["Questing Aya", "Questing Aya"],
    );
    assert.deepEqual(
      rows.map((row) => row.getCell("H").text),
      ["Photoresin", "Deathgrey"],
    );
    const titles: string[] = [];
    workbook.getWorksheet("KDM Miniatures")!.eachRow((row) => titles.push(row.getCell("B").text));
    for (const title of titles.filter((title) => title.endsWith(" (Box)")))
      assert.ok(titles.includes(title.slice(0, -6)), `Unnecessary Box qualifier on ${title}`);
    assert.ok(titles.every((title) => !title.includes("(Alternate release)")));
    assert.ok(titles.some((title) => /\(M2\)$/u.test(title)));
    assert.ok(titles.every((title) => !/Deathgrey M2 Edition/iu.test(title)));
    assert.ok(titles.includes("Experiment of Death (Wet Nurse & Pinup Twilight Knight)"));
    assert.ok(titles.every((title) => !/\(PVC Wet Nurse/iu.test(title)));
    for (const [id, editionId, expected] of [
      ["sci-fi-dwelling-keeper", "painters", "Photoresin"],
      ["philosophies-of-death-gatherism", "box", "Plastic"],
    ]) {
      const row = productRows(workbook, id).find((row) =>
        JSON.parse(String(row.getCell(metadataColumn).value)).entries.some((entry: { editionId: string }) => entry.editionId === editionId),
      );
      assert.ok(row);
      assert.equal(row.getCell("H").text, expected, `${id}/${editionId}`);
    }
  }),
);

it.effect("uses First Run checkboxes for Deathgrey releases while preserving Encore and ownership round trips", () =>
  Effect.gen(function* () {
    const snapshot = {
      [collectionKey("questing-aya", "first-run")]: { owned: true, copyNumber: 12 },
      [collectionKey("questing-aya", "encore")]: { wished: true },
      [collectionKey("questing-aya", "deathgrey")]: { owned: true, copyNumber: 7 },
      [collectionKey("sci-fi-erza", "deathgrey-m2")]: { owned: true, copyNumber: 13 },
      [collectionKey("sun-claws-esther", "encore")]: { owned: true },
    };
    const collection = new Collection(data);
    yield* collection.setStore(makeStore(snapshot));
    const bytes = yield* writeWorkbook(yield* collection.exportWorkbook(), reviewEntries(data));
    const workbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => workbook.xlsx.load(bytes.buffer));
    workbook.getWorksheet("KDM Miniatures")!.eachRow((row) => {
      const raw = row.getCell(metadataColumn).value;
      if (typeof raw !== "string" || !raw.startsWith("{")) return;
      for (const entry of JSON.parse(raw).entries as TemplateEntry[]) {
        if (!/(?:^|: )Deathgrey(?: M2)?$/u.test(entry.label)) continue;
        assert.equal(entry.column, "M", `${entry.contentId}/${entry.editionId}`);
        assert.equal(typeof row.getCell("M").value, "boolean");
        assert.equal(row.getCell("M").value, entry.state.owned === true);
      }
    });
    const aya = productRows(workbook, "questing-aya");
    assert.equal(aya.length, 2, "Photoresin First Run and Encore stay paired separately from Deathgrey");
    const grey = aya.find((row) => row.getCell("H").text === "Deathgrey")!;
    assert.equal(grey.getCell("O").value, null, "Deathgrey has no unused General checkbox");
    assert.ok(productRows(workbook, "sci-fi-erza").some((row) => /\(M2\)$/u.test(row.getCell("B").text)));
    const encore = productRows(workbook, "sun-claws-esther").find((row) =>
      JSON.parse(String(row.getCell(metadataColumn).value)).entries.some((entry: TemplateEntry) => entry.editionId === "encore"),
    )!;
    assert.equal(encore.getCell("N").value, true, "Deathgrey material does not turn an Encore into First Run");

    const target = new Collection(data);
    const store = makeStore();
    yield* target.setStore(store);
    yield* target.importWorkbook(resolvedRows(yield* readDrafts(file(bytes))));
    assert.deepEqual(store.state, snapshot);
    const edited = editWorkbook(bytes, (worksheet) => {
      for (const row of xmlProductRows(worksheet("KDM Miniatures"), "questing-aya", "deathgrey")) setCell(row, "M", false);
    });
    yield* target.importWorkbook(resolvedRows(yield* readDrafts(file(edited))));
    assert.deepEqual(store.state[collectionKey("questing-aya", "deathgrey")], { copyNumber: 7 });
    assert.deepEqual(store.state[collectionKey("questing-aya", "first-run")], snapshot[collectionKey("questing-aya", "first-run")]);
  }),
);

it.effect("reattaches identical model titles by material after Excel sorts only the visible table", () =>
  Effect.gen(function* () {
    const id = "questing-aya";
    const snapshot = {
      [collectionKey(id, "first-run")]: { owned: true, copyNumber: 12 },
      [collectionKey(id, "encore")]: { wished: true },
      [collectionKey(id, "deathgrey")]: { owned: true, missing: true, copyNumber: 7 },
    };
    const collection = new Collection(data);
    yield* collection.setStore(makeStore(snapshot));
    const bytes = yield* writeWorkbook(yield* collection.exportWorkbook(), reviewEntries(data));
    const edited = editWorkbook(bytes, (worksheet) => {
      const document = worksheet("KDM Miniatures");
      const rows = xmlProductRows(document, id);
      assert.equal(rows.length, 2);
      const visible = rows.map((row) =>
        elements(row, "c").filter((cell) => columnIndex((cell.getAttribute("r") ?? "").replace(/\d+/gu, "")) <= 33),
      );
      for (const [index, row] of rows.entries()) {
        for (const cell of visible[index]) row.removeChild(cell);
        const following = elements(row, "c")[0] ?? null;
        for (const cell of visible[1 - index]) row.insertBefore(cell.cloneNode(true), following);
        for (const cell of elements(row, "c")) {
          const column = (cell.getAttribute("r") ?? "").replace(/\d+/gu, "");
          cell.setAttribute("r", `${column}${row.getAttribute("r")}`);
        }
      }
    });
    const drafts = resolvedRows(yield* readDrafts(file(edited)));
    assert.ok(drafts);
    const target = new Collection(data);
    const store = makeStore();
    yield* target.setStore(store);
    yield* target.importWorkbook(drafts);
    assert.deepEqual(store.state, snapshot);
  }),
);

it.effect("limits the miniatures tab to physical models and model-containing products, retaining shirts and dice", () =>
  Effect.gen(function* () {
    const bytes = yield* writeWorkbook([], reviewEntries(data));
    const workbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => workbook.xlsx.load(bytes.buffer));
    for (const id of [
      "dung-beetle-knight-gameplay",
      "slenderman-gameplay",
      "core-gameplay",
      "core-upgrade",
      "kingdom-death-monster-rulebook",
      "legendary-card-pack",
      "kingdom-death-simulator",
      "black-knight-citadel-board-travel-edition",
      "adversaries-and-allies-bundle",
      "expansion-of-death-vol-1-6",
      "pinups-of-death-collection",
      "satan-pledge",
      "starting-survivor-set",
      "starting-survivor-set-kingdom-death-monster-1-6-and-gamblers-chest",
      "vignette-of-death-collection",
    ])
      assert.equal(productRows(workbook, id).length, 0, id);
    for (const id of [
      "core",
      "expansion-gamblers-chest",
      "philosophies-of-death-gatherism",
      "questing-aya",
      "naked-future-bundle",
      "halloween-trick-or-treat-bag",
      "black-friday-black-grab-bag-of-death",
    ])
      assert.ok(productRows(workbook, id).length, id);
    const nakedFutureEditions = productRows(workbook, "naked-future-bundle").flatMap((row) =>
      JSON.parse(String(row.getCell(metadataColumn).value)).entries.map((entry: { editionId: string }) => entry.editionId),
    );
    assert.deepEqual(nakedFutureEditions.sort(), ["2023", "2024", "plastic"]);
    const native = workbook.getWorksheet("KDM Miniatures")!;
    const byId = new Map(reviewEntries(data).map((item) => [item.id, item]));
    native.eachRow((row) => {
      const raw = row.getCell(metadataColumn).value;
      if (typeof raw !== "string" || !raw.startsWith("{")) return;
      for (const entry of JSON.parse(raw).entries) {
        const item = byId.get(entry.contentId)!;
        const edition = reviewEditions(item).find((edition) => edition.id === entry.editionId)!;
        assert.equal(edition.format, "physical", `${item.id}/${edition.id}`);
      }
    });
    const shirts = workbook.getWorksheet("Shirt Catalog")!;
    const labels = shirts
      .getColumn("C")
      .values.slice(3)
      .filter((value): value is string => typeof value === "string");
    assert.equal(labels[0], "Team Death Shirt");
    assert.ok(labels.includes("Verdant Lord Shirt (2020)"));
    assert.deepEqual(labels.slice(-6), [
      "Dungeon Deck Shirt (2025)",
      "Ivory Dragon Shirt (2025)",
      "Parasite Queen Shirt (2025)",
      "Screaming Nukealope Shirt (2025)",
      "Golden Bat Shirt (2026)",
      "Honeycomb Weaver Shirt (2026)",
    ]);
    let previousYear = 0;
    for (const [index, label] of labels.entries()) {
      assert.equal(shirts.getRow(index + 3).getCell("C").value, label);
      if (index === 0) continue;
      const year = Number(label.match(/\((\d{4})\)$/u)?.[1]);
      assert.ok(year >= previousYear, label);
      previousYear = year;
    }
    const dice = workbook.getWorksheet("Dice Catalog")!;
    const names = dice
      .getColumn("C")
      .values.slice(3)
      .filter((value): value is string => typeof value === "string");
    assert.ok(names.length > 10);
    assert.ok(names.includes("Black and Red Dice"));
    assert.ok(names.includes("Golden Bat Death Dice"));
    assert.deepEqual(
      names.map((_, index) => dice.getRow(index + 3).getCell("C").value),
      names.toSorted((a, b) => a.localeCompare(b, "en")),
    );
  }),
);

it.effect("exports Simulator releases and reimports edited ownership and wishes", () =>
  Effect.gen(function* () {
    const key = collectionKey("kingdom-death-simulator", "master-dwelling-key");
    const core = collectionKey("core", "sim");
    const gorm = collectionKey("expansion-gorm", "sim");
    const snapshot = { [key]: { owned: true, copyNumber: 42 }, [gorm]: { wished: true } };
    const collection = new Collection(data);
    yield* collection.setStore(makeStore(snapshot));
    const bytes = yield* writeWorkbook(yield* collection.exportWorkbook(), reviewEntries(data));
    const workbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => workbook.xlsx.load(bytes.buffer));
    const sheet = workbook.getWorksheet(simulatorSheet)!;
    assert.deepEqual(
      Array.from({ length: 7 }, (_, index) => sheet.getRow(1).getCell(index + 1).value),
      ["Owned", "Product", "Wanted", "Release date", "Type", "Gameplay", "MSRP"],
    );
    const header = sheet.getRow(1);
    assert.equal(header.getCell("B").alignment.horizontal, "left");
    for (const column of ["A", "C", "E", "F"]) assert.equal(header.getCell(column).alignment.horizontal, "center", column);
    for (let column = 1; column <= 7; column++) assert.equal(header.getCell(column).font.bold, true);
    assert.deepEqual(
      sheet.columns.slice(0, 7).map((column) => column.width),
      [9.5, 34, 10, 12, 8.5, 12, 7.5],
    );
    assert.ok(sheet.getColumn(metadataColumn).hidden);
    const view = sheet.views[0];
    assert.equal(view.state, "frozen");
    assert.ok(view.state === "frozen");
    assert.deepEqual([view.xSplit, view.ySplit], [2, 1]);
    assert.equal(sheet.autoFilter, `A1:G${sheet.rowCount}`);
    const coreRow = sheet.getRows(2, sheet.rowCount - 1)?.find((row) => row.getCell("B").value === "Kingdom Death: Monster");
    assert.ok(coreRow);
    assert.equal(coreRow.getCell("A").value, false);
    assert.deepEqual(coreRow.getCell("D").value, new Date("2022-11-25T00:00:00Z"));
    assert.equal(typeof coreRow.getCell("G").value, "number");

    const edited = editWorkbook(bytes, (worksheet) => {
      const document = worksheet(simulatorSheet);
      const [coreRow] = xmlProductRows(document, "core", "sim");
      const [gormRow] = xmlProductRows(document, "expansion-gorm", "sim");
      assert.ok(coreRow && gormRow);
      setCell(coreRow, "A", true);
      setCell(coreRow, "C", true);
      setCell(gormRow, "C", false);
    });
    const target = new Collection(data);
    const store = makeStore();
    yield* target.setStore(store);
    yield* target.importWorkbook(resolvedRows(yield* readDrafts(file(edited))));
    assert.deepEqual(store.state, { [key]: snapshot[key], [core]: { owned: true } });
  }),
);

it.effect("shows checked model classifications using catalog data and leaves nonmatching classifications blank", () =>
  Effect.gen(function* () {
    const bytes = yield* writeWorkbook([], reviewEntries(data));
    const workbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => workbook.xlsx.load(bytes.buffer));
    const gunborg = productRows(workbook, "deathmas-gunborg");
    for (const id of ["deathmas-ashbloom", "rune", "woe-white-speaker", "deathmas-erza", "bust-monday", "woe-grimmory"]) {
      const rows = productRows(workbook, id);
      assert.ok(rows.length, id);
      for (const row of rows) {
        const edition = JSON.parse(row.getCell(metadataColumn).text).entries[0].editionId;
        const hasPrint = id !== "bust-monday";
        const hasCharacterArt = hasPrint && id !== "deathmas-erza" && edition !== "box";
        assert.equal(row.getCell("C").value, hasPrint ? false : null, `${id}/${edition}`);
        assert.equal(row.getCell("D").value, hasCharacterArt ? false : null, `${id}/${edition}`);
      }
    }
    for (const edition of ["plastic", "painters", "box"]) {
      const row = gunborg.find((row) => JSON.parse(row.getCell(metadataColumn).text).entries[0].editionId === edition);
      assert.ok(row, edition);
      assert.equal(row.getCell("AB").value, edition === "box" ? "box" : "model", edition);
      assert.equal(row.getCell("AC").value, edition === "box" ? "Gameplay" : null, edition);
    }
    const cases = [
      { id: "pinup-lioness", edition: "resin", checked: ["P", "Q"], unchecked: ["S", "T"] },
      { id: "thief-variant", edition: "painters", checked: ["Q", "R", "S"], unchecked: ["T"] },
      { id: "pinup-lioness", edition: "bust-first-run", checked: ["P", "T"], unchecked: ["S"] },
      { id: "hell-dorado-twilight-knight", edition: "metal", checked: ["U"], unchecked: [] },
      { id: "butcher", edition: "plastic", checked: ["W"], unchecked: [] },
      { id: "summer-aya", edition: "first-run", checked: ["V", "X"], unchecked: [] },
      { id: "allison-the-twilight-knight", edition: "box", checked: ["Y"], unchecked: [] },
      { id: "philosophies-of-death-gatherism", edition: "box", checked: ["Y"], unchecked: [] },
      { id: "the-gambler", edition: "plastic", checked: ["Z"], unchecked: [] },
    ];
    for (const sample of cases) {
      const row = productRows(workbook, sample.id).find((row) =>
        JSON.parse(String(row.getCell(metadataColumn).value)).entries.some(
          (entry: { editionId: string }) => entry.editionId === sample.edition,
        ),
      );
      assert.ok(row, `${sample.id}/${sample.edition}`);
      for (const column of sample.checked) assert.equal(row.getCell(column).value, true, `${sample.id}: ${column}`);
      for (const column of sample.unchecked) assert.equal(row.getCell(column).value, null, `${sample.id}: ${column}`);
      for (const column of ["P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z"])
        assert.ok(row.getCell(column).value === true || row.getCell(column).value === null, `${sample.id}: ${column}`);
    }
    workbook.getWorksheet("KDM Miniatures")!.eachRow((row) => {
      if (row.number <= 1 || !row.getCell("B").text) return;
      for (const column of ["P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z"])
        assert.ok(row.getCell(column).value === true || row.getCell(column).value === null, `${row.number}: ${column}`);
    });
  }),
);

it.effect("fills missing workbook run counts from catalog facts while preserving saved copy numbers", () =>
  Effect.gen(function* () {
    const snapshot = { [collectionKey("grimmory", "first-run")]: { owned: true, copyNumber: 124 } };
    const collection = new Collection(data);
    yield* collection.setStore(makeStore(snapshot));
    const bytes = yield* writeWorkbook(yield* collection.exportWorkbook(), reviewEntries(data));
    const workbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => workbook.xlsx.load(bytes.buffer));
    const samples = [
      ["sci-fi-lucy", "painters", "of 300"],
      ["rune", "first-run", "of 500"],
      ["rune", "deathgrey", "of 250*"],
      ["bust-monday", "bust-first-run", "of 250*"],
      ["flower-knight", "bust", "of 200"],
      ["bust-deathking-armor", "bust", "of 250"],
      ["bust-forgot", "bust", "of 300"],
      ["ashbloom-of-dedheim", "bust", "of 500"],
      ["grimmory", "first-run", "of 500"],
      ["grimmory", "deathgrey", "of 150"],
      ["pinup-screaming-god-armor", "first-run", "of 900"],
      ["pinup-savior-variant", "first-run", "of 100"],
    ];
    for (const [id, editionId, expected] of samples) {
      const row = productRows(workbook, id).find((row) =>
        JSON.parse(String(row.getCell(metadataColumn).value)).entries.some((entry: { editionId: string }) => entry.editionId === editionId),
      );
      assert.ok(row, `${id}/${editionId}`);
      assert.equal(row.getCell("K").value, snapshot[collectionKey(id, editionId)]?.copyNumber ?? null, `${id}/${editionId}`);
      assert.equal(row.getCell("L").text, expected, `${id}/${editionId}`);
    }
    const target = new Collection(data);
    const store = makeStore();
    yield* target.setStore(store);
    yield* target.importWorkbook(resolvedRows(yield* readDrafts(file(bytes))));
    assert.deepEqual(store.state, snapshot);
  }),
);

function file(bytes: Uint8Array<ArrayBuffer>) {
  return new File([bytes], "collection.xlsx");
}

it.effect("shares included and standalone material rows without changing their independent saved records", () =>
  Effect.gen(function* () {
    const id = "pinup-storm-knight-armor";
    const standalone = collectionKey(id, "plastic");
    const included = collectionKey(id, "plastic-included");
    const painters = collectionKey(id, "painters");
    const snapshot = { [standalone]: { wished: true }, [included]: { owned: true, copyNumber: 42 }, [painters]: { owned: true } };
    const collection = new Collection(data);
    yield* collection.setStore(makeStore(snapshot));
    const bytes = yield* writeWorkbook(yield* collection.exportWorkbook(), reviewEntries(data));
    const workbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => workbook.xlsx.load(bytes.buffer));
    const rows = productRows(workbook, id);
    assert.equal(rows.length, 3, "One Plastic row, one Resin row, and one Photoresin painter's-scale row");
    const plastic = rows.find((row) => row.getCell("H").text === "Plastic")!;
    assert.equal(plastic.getCell("A").value, true);
    assert.equal(plastic.getCell("O").value, true);
    assert.equal(plastic.getCell("K").value, 42);
    assert.doesNotMatch(plastic.getCell("B").text, /included/iu);
    assert.deepEqual(
      JSON.parse(String(plastic.getCell(metadataColumn).value)).entries.map((entry: TemplateEntry) => entry.editionId),
      ["plastic", "plastic-included"],
    );
    const target = new Collection(data);
    const store = makeStore();
    yield* target.setStore(store);
    yield* target.importWorkbook(resolvedRows(yield* readDrafts(file(bytes))));
    assert.deepEqual(store.state, snapshot, "Unchanged import preserves acquisition source and separate wish/copy fields");
    const edited = editWorkbook(bytes, (worksheet) => {
      for (const row of xmlProductRows(worksheet("KDM Miniatures"), id, "plastic")) setCell(row, "O", false);
    });
    yield* target.importWorkbook(resolvedRows(yield* readDrafts(file(edited))));
    assert.deepEqual(store.state, { [standalone]: { wished: true }, [included]: { copyNumber: 42 }, [painters]: { owned: true } });
  }),
);

it.effect("shows included model coverage on shared rows while reimport preserves the owning box and missing overrides", () =>
  Effect.gen(function* () {
    const parent = collectionKey("set-pinups-of-death-series-3", "box");
    const included = collectionKey("pinup-storm-knight-armor", "plastic-included");
    const standalone = collectionKey("pinup-storm-knight-armor", "plastic");
    const snapshot = { [parent]: { owned: true } };
    const collection = new Collection(data);
    const store = makeStore(snapshot);
    yield* collection.setStore(store);
    const bytes = yield* writeWorkbook(yield* collection.exportWorkbook(), reviewEntries(data));
    const workbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => workbook.xlsx.load(bytes.buffer));
    const row = productRows(workbook, "pinup-storm-knight-armor").find((row) => row.getCell("H").text === "Plastic")!;
    assert.equal(row.getCell("A").value, true);
    assert.equal(row.getCell("O").value, true);
    yield* collection.importWorkbook(resolvedRows(yield* readDrafts(file(bytes))));
    assert.deepEqual(store.state, snapshot, "Derived model coverage must not become standalone ownership");
    const edited = editWorkbook(bytes, (worksheet) => {
      for (const row of xmlProductRows(worksheet("KDM Miniatures"), "pinup-storm-knight-armor", "plastic")) setCell(row, "O", false);
    });
    yield* collection.importWorkbook(resolvedRows(yield* readDrafts(file(edited))));
    assert.deepEqual(store.state, { ...snapshot, [included]: { missing: true } });
    assert.equal(store.state[standalone], undefined);

    const missing = yield* writeWorkbook(yield* collection.exportWorkbook(), reviewEntries(data));
    const restored = editWorkbook(missing, (worksheet) => {
      for (const row of xmlProductRows(worksheet("KDM Miniatures"), "pinup-storm-knight-armor", "plastic")) setCell(row, "O", true);
    });
    yield* collection.importWorkbook(resolvedRows(yield* readDrafts(file(restored))));
    assert.deepEqual(store.state, snapshot, "Checking a supplied missing component clears its override without inventing an acquisition");
  }),
);

it.effect("editing unowned shared model fields records only its standalone edition", () =>
  Effect.gen(function* () {
    const bytes = yield* writeWorkbook([], reviewEntries(data));
    for (const [column, value, expected] of [
      ["A", true, { owned: true }],
      ["O", true, { owned: true }],
      ["I", "Plastic", { owned: true }],
      ["J", "Plastic", { wished: true }],
      ["K", 17, { copyNumber: 17 }],
    ] as const) {
      const edited = editWorkbook(bytes, (worksheet) => {
        const rows = xmlProductRows(worksheet("KDM Miniatures"), "pinup-storm-knight-armor", "plastic");
        assert.equal(rows.length, 1);
        for (const row of rows) setCell(row, column, value);
      });
      const collection = new Collection(data);
      const store = makeStore();
      yield* collection.setStore(store);
      yield* collection.importWorkbook(resolvedRows(yield* readDrafts(file(edited))));
      assert.deepEqual(store.state, { [collectionKey("pinup-storm-knight-armor", "plastic")]: expected }, column);
    }
  }),
);

it.effect("clearing Wanted on a shared model row removes both wishes while preserving missing status and copy numbers", () =>
  Effect.gen(function* () {
    const id = "pinup-storm-knight-armor";
    const standalone = collectionKey(id, "plastic");
    const included = collectionKey(id, "plastic-included");
    const parent = collectionKey("set-pinups-of-death-series-3", "box");
    const snapshot = {
      [parent]: { owned: true },
      [standalone]: { wished: true, copyNumber: 12 },
      [included]: { missing: true, wished: true, copyNumber: 42 },
    };
    const collection = new Collection(data);
    const store = makeStore(snapshot);
    yield* collection.setStore(store);
    const bytes = yield* writeWorkbook(yield* collection.exportWorkbook(), reviewEntries(data));
    const edited = editWorkbook(bytes, (worksheet) => {
      const [row] = xmlProductRows(worksheet("KDM Miniatures"), id, "plastic");
      assert.ok(row);
      setCell(row, "J", null);
    });

    yield* collection.importWorkbook(resolvedRows(yield* readDrafts(file(edited))));
    assert.deepEqual(store.state, {
      [parent]: { owned: true },
      [standalone]: { copyNumber: 12 },
      [included]: { missing: true, copyNumber: 42 },
    });
  }),
);

it.effect("preserves both copy numbers on a shared model and requires a choice when editing them", () =>
  Effect.gen(function* () {
    const standalone = collectionKey("pinup-storm-knight-armor", "plastic");
    const included = collectionKey("pinup-storm-knight-armor", "plastic-included");
    const snapshot = { [standalone]: { owned: true, copyNumber: 12 }, [included]: { owned: true, copyNumber: 42 } };
    const collection = new Collection(data);
    const store = makeStore(snapshot);
    yield* collection.setStore(store);
    const bytes = yield* writeWorkbook(yield* collection.exportWorkbook(), reviewEntries(data));
    yield* collection.importWorkbook(resolvedRows(yield* readDrafts(file(bytes))));
    assert.deepEqual(store.state, snapshot);
    const edited = editWorkbook(bytes, (worksheet) => {
      for (const row of xmlProductRows(worksheet("KDM Miniatures"), "pinup-storm-knight-armor", "plastic")) setCell(row, "K", 99);
    });
    const drafts = yield* readDrafts(file(edited));
    assert.equal(resolveDrafts(drafts), undefined);
    const choice = drafts.find((draft) => draft.options.length)!;
    const option = choice.options.find((option) => option.editionId === "plastic-included")!;
    yield* collection.importWorkbook(resolvedRows(drafts, { [choice.id]: JSON.stringify(option) }));
    assert.deepEqual(store.state, { [standalone]: snapshot[standalone], [included]: { owned: true, copyNumber: 99 } });
  }),
);

it.effect("keeps explicitly missing included models unchecked even when their acquisition is recorded", () =>
  Effect.gen(function* () {
    const snapshot = {
      [collectionKey("set-pinups-of-death-series-3", "box")]: { owned: true },
      [collectionKey("pinup-storm-knight-armor", "plastic-included")]: { owned: true, missing: true },
    };
    const collection = new Collection(data);
    const store = makeStore(snapshot);
    yield* collection.setStore(store);
    const bytes = yield* writeWorkbook(yield* collection.exportWorkbook(), reviewEntries(data));
    const workbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => workbook.xlsx.load(bytes.buffer));
    const row = productRows(workbook, "pinup-storm-knight-armor").find((row) => row.getCell("H").text === "Plastic")!;
    assert.equal(row.getCell("A").value, false);
    assert.equal(row.getCell("O").value, false);
    yield* collection.importWorkbook(resolvedRows(yield* readDrafts(file(bytes))));
    assert.deepEqual(store.state, snapshot);
  }),
);

it("keeps ambiguous releases, named variants, and differently scaled models separate", () => {
  const edition = (id: string, label: string, size: string, includedOnly = false): Edition => ({
    id,
    label,
    size,
    materials: ["Resin"],
    format: "physical",
    ...(includedOnly ? { includedOnly: true } : {}),
  });
  const fixtures = {
    exact: [edition("resin", "Resin", "30"), edition("included", "Resin", "30", true)],
    naked: [edition("box", "Box", "30"), edition("included", "Naked", "30", true)],
    namedMatch: [
      { ...edition("resin", "Resin", "30"), name: "remaster", releaseDate: "2020-12-12" },
      { ...edition("included", "Resin", "30", true), releaseDate: "2020-12-12" },
    ],
    unknownVariant: [{ ...edition("resin", "Resin", "30"), name: "remaster" }, edition("included", "Resin", "30", true)],
    ambiguous: [edition("first", "First Run", "30"), edition("encore", "Encore", "30"), edition("included", "Resin", "30", true)],
    scaled: [edition("painters", "Painters", "50"), edition("included", "Resin", "30", true)],
    named: [edition("resin", "Resin", "30"), edition("variant", "Early Variant", "30", true)],
  };
  const items: CatalogEntry[] = Object.entries(fixtures).map(([id, editions]) => ({
    id,
    editions,
    name: id,
    category: "content",
    kind: "model",
    tags: ["generic"],
  }));
  const projection = workbookProducts(items, { ...mapping, rows: [] });
  const {
    plans: [plan],
  } = projection.planRows([], [{ name: "KDM Miniatures", rows: [] }]);
  for (const id of ["exact", "naked", "namedMatch"]) assert.equal(plan.additions.filter((row) => row.item.id === id).length, 1, id);
  for (const id of ["ambiguous", "scaled", "named", "unknownVariant"]) {
    const rows = plan.additions.filter((row) => row.item.id === id);
    assert.equal(rows.length, 2, id);
    assert.ok(
      rows.flatMap((row) => row.entries).every((entry) => !entry.sharedWith),
      id,
    );
  }
  const mapped = workbookProducts(items, {
    ...mapping,
    rows: [{ sheet: "KDM Miniatures", row: 2, name: "naked", primary: { category: "content", contentId: "naked", editionId: "included" } }],
  });
  const {
    plans: [retained],
  } = mapped.planRows([], [{ name: "KDM Miniatures", rows: [{ row: 2, name: "naked", material: "Resin" }] }]);
  assert.deepEqual(
    retained.rows.get(2)!.entries.map(({ editionId, column }) => [editionId, column]),
    [
      ["box", "O"],
      ["included", "O"],
    ],
  );
  assert.equal(retained.additions.filter((row) => row.item.id === "naked").length, 0);
});

it.effect("skips shared model rows with invalid metadata", () =>
  Effect.gen(function* () {
    const bytes = yield* writeWorkbook([], reviewEntries(data));
    for (const changes of [{ sharedWith: "painters" }, { material: "Deathgrey" }, { column: "M" }]) {
      const edited = editWorkbook(bytes, (worksheet) => {
        const row = xmlProductRows(worksheet("KDM Miniatures"), "pinup-storm-knight-armor", "plastic")[0];
        const raw = elements(row, "c").find((cell) => cell.getAttribute("r")?.startsWith(metadataColumn))!;
        const metadata = JSON.parse(raw.textContent!);
        const index = metadata.entries.findIndex((entry: TemplateEntry) => entry.sharedWith);
        metadata.entries[index] = { ...metadata.entries[index], ...changes };
        setCell(row, metadataColumn, JSON.stringify(metadata));
      });
      const { drafts, warnings } = yield* readWorkbook(file(edited));
      assert.deepEqual(drafts, []);
      assert.equal(warnings.length, 1);
      assert.match(warnings[0], /KDM Miniatures, row \d+.*Storm Knight.*invalid/iu);
    }
  }),
);

function legacy() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("KDM Miniatures");
  sheet.getCell("B1").value = "Model";
  for (const source of mapping.rows.filter((source) => source.sheet === sheet.name)) {
    sheet.getCell(`B${source.row}`).value = source.name;
    sheet.getCell(`A${source.row}`).value = false;
  }
  return { workbook, sheet };
}

const legacyFile = (workbook: ExcelJS.Workbook) =>
  Effect.promise(() => workbook.xlsx.writeBuffer()).pipe(Effect.map((bytes) => file(new Uint8Array(bytes))));

it.effect("reads unlabeled ownership after Model separately from card checkboxes and defaults to Encore", () =>
  Effect.gen(function* () {
    const workbook = new ExcelJS.Workbook();
    const models = workbook.addWorksheet("Old models");
    const source = mapping.rows.find((row) => row.primary.editionId === "first-run" && row.releaseEditions?.N?.[0].editionId === "encore")!;
    models.addRow([null, "Model", null, "Card", "Materials Released", "Want"]);
    models.addRow([null, first.name, false, true, "Plastic", false]);
    models.addRow([null, source.name, true, false, "Resin", false]);
    const { drafts, warnings } = yield* readWorkbook(yield* legacyFile(workbook), catalogIndex.entries);
    assert.deepEqual(warnings, []);
    assert.equal(drafts.length, 1);
    const preview = yield* previewWorkbookRows(resolvedRows(drafts), catalogIndex, mapping);
    assert.deepEqual(preview.warnings, []);
    assert.deepEqual(preview.entries, { [collectionKey(source.primary.contentId, "encore")]: { owned: true, wished: false } });
    const [draft] = drafts;
    const original = draft.options.find((option) => option.editionId === "first-run");
    assert.equal(resolvedRows(drafts, { [draft.id]: JSON.stringify(original) })[0].editionId, "first-run");
  }),
);

it.effect("recovers checked products from renamed old sheets alongside a simulator tab without hidden data", () =>
  Effect.gen(function* () {
    const workbook = new ExcelJS.Workbook();
    const models = workbook.addWorksheet("Old models");
    models.addRow(["Notes"]);
    models.addRow(["Materials Released", "Copy #", "Model", "Owned"]);
    models.addRow(["Resin", 12, first.name, true]);
    models.addRow(["Resin", null, "Unknown model", true]);
    const simulator = workbook.addWorksheet("Online");
    simulator.addRow(["Gameplay", "Owned", "Product", "MSRP", "Release date", "Wanted"]);
    simulator.addRow([null, true, "Kingdom Death: Monster"]);
    simulator.addRow([null, "maybe", "Illusionist Key", null, null, true]);
    const { drafts, warnings } = yield* readWorkbook(yield* legacyFile(workbook), catalogIndex.entries);
    assert.ok(warnings.some((warning) => warning.includes("Old models, row 4")));
    assert.ok(warnings.some((warning) => warning.includes("Online")));
    assert.equal(warnings.filter((warning) => warning.includes("Online, B3")).length, 1);
    const preview = yield* previewWorkbookRows(resolvedRows(drafts), catalogIndex, mapping);
    assert.deepEqual(preview.warnings, []);
    assert.deepEqual(preview.entries[key], { owned: true, wished: false, copyNumber: 12 });
    assert.equal(preview.entries[collectionKey("core", "sim")].owned, true);
  }),
);

it.effect("recovers moved old exports without their marker and ignores inserted copies without identities", () =>
  Effect.gen(function* () {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Reorganized");
    sheet.addRow(["Notes"]);
    sheet.addRow(["Tags", null, "Model", "FR #", "Materials Released", "First Run", "Data"]);
    const { contentId, editionId } = first.primary;
    const metadata = {
      name: first.name,
      entries: [{ contentId, editionId, label: "Box", material: "Plastic", state: { wished: true, copyNumber: 12 } }],
      baseline: { A: false, H: "Plastic", I: null, J: "Plastic", K: 12 },
    };
    sheet.addRow(["Ignore", false, first.name, "of 500", "Plastic", false, JSON.stringify(metadata)]);
    sheet.addRow(["Inserted", true, first.name, "of 500", "Plastic"]);
    const { drafts, warnings } = yield* readWorkbook(yield* legacyFile(workbook), catalogIndex.entries);
    const [row] = resolvedRows(drafts);
    assert.equal(drafts.length, 1);
    assert.equal(row.wished, true);
    assert.equal(row.copyNumber, 12);
    assert.equal(row.owned, false);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /Reorganized, row 4.*Another row already has saved data/u);
  }),
);

it.effect("keeps saved state when the product heading is deleted or an edit column is duplicated", () =>
  Effect.gen(function* () {
    const workbook = new ExcelJS.Workbook();
    const { contentId, editionId } = first.primary;
    const metadata = JSON.stringify({
      name: first.name,
      entries: [{ contentId, editionId, label: "Box", material: "Plastic", state: { owned: true } }],
      baseline: { A: true, H: "Plastic", J: null },
    });
    const sheet = workbook.addWorksheet("My boxes");
    sheet.addRow(["Owned", "Owned", "Model", templateMarker]);
    sheet.addRow([false, false, first.name, metadata]);
    const noNames = workbook.addWorksheet("Deleted names");
    noNames.addRow(["Owned", templateMarker]);
    noNames.addRow([
      false,
      JSON.stringify({
        name: "Core",
        entries: [{ contentId: "core", editionId: "sim", label: "Sim", material: "", state: { wished: true } }],
        baseline: { A: false, C: true },
      }),
    ]);
    const { drafts, warnings } = yield* readWorkbook(yield* legacyFile(workbook));
    assert.deepEqual(
      resolvedRows(drafts).map((row) => [row.owned, row.wished]),
      [
        [true, false],
        [false, true],
      ],
    );
    assert.equal(warnings.length, 2);
    assert.match(warnings[0], /duplicate owned/u);
    assert.match(warnings[1], /no unique product column/u);
  }),
);

it.effect("accepts material names in material fields and treats invalid checkboxes as unchecked", () =>
  Effect.gen(function* () {
    const { workbook, sheet } = legacy();
    sheet.getCell(`I${first.row}`).value = "Resin";
    const drafts = yield* readDrafts(yield* legacyFile(workbook));
    assert.equal(drafts[0].row.owned, true);
    sheet.getCell(`I${first.row}`).value = null;
    sheet.getCell(`A${first.row}`).value = "Resin";
    const result = yield* readWorkbook(yield* legacyFile(workbook));
    assert.deepEqual(result.drafts, []);
    assert.match(result.warnings[0], /A2.*invalid checkbox.*unchecked/iu);
  }),
);

it.effect("imports copy numbers stored as numbers or text and ignores run-size placeholders", () =>
  Effect.gen(function* () {
    for (const [value, expected] of [
      [0, 0],
      ["0", 0],
      [9999, 9999],
      ["731", 731],
      ["of 500", 17],
      ["of 250*", 17],
      ["of ?", 17],
    ] as const) {
      const { workbook, sheet } = legacy();
      sheet.getCell(`A${first.row}`).value = true;
      sheet.getCell(`L${first.row}`).value = value;
      const collection = new Collection(data);
      const store = makeStore({ [key]: { copyNumber: 17 } });
      yield* collection.setStore(store);
      const rows = resolvedRows(yield* readDrafts(yield* legacyFile(workbook)));
      yield* collection.importWorkbook(rows, mapping);
      assert.deepEqual(store.state[key], { owned: true, copyNumber: expected });
    }
  }),
);

it.effect("reads edits in L on older Guidepost exports but ignores edits to the separate run total", () =>
  Effect.gen(function* () {
    const bytes = yield* writeWorkbook([], reviewEntries(data));
    const edited = editWorkbook(bytes, (worksheet) => {
      const sheet = worksheet("KDM Miniatures");
      const [oldRow] = xmlProductRows(sheet, "grimmory", "first-run");
      const [newRow] = xmlProductRows(sheet, "grimmory", "deathgrey");
      const cell = elements(oldRow, "c").find((cell) => cell.getAttribute("r") === `${metadataColumn}${oldRow.getAttribute("r")}`)!;
      const metadata = JSON.parse(cell.textContent!);
      delete metadata.baseline.K;
      metadata.baseline.L = "of 500";
      setCell(oldRow, metadataColumn, JSON.stringify(metadata));
      setCell(oldRow, "L", 124);
      setCell(newRow, "L", 150);
    });
    const collection = new Collection(data);
    const store = makeStore();
    yield* collection.setStore(store);
    yield* collection.importWorkbook(resolvedRows(yield* readDrafts(file(edited))));
    assert.deepEqual(store.state, { [collectionKey("grimmory", "first-run")]: { copyNumber: 124 } });
  }),
);

it.effect("blanking an exported copy-number cell preserves the saved copy number on reimport", () =>
  Effect.gen(function* () {
    const snapshot = { [key]: { owned: true, copyNumber: 731 } };
    const collection = new Collection(data);
    const store = makeStore(snapshot);
    yield* collection.setStore(store);
    const bytes = yield* writeWorkbook(yield* collection.exportWorkbook(), reviewEntries(data));
    const edited = editWorkbook(bytes, (worksheet) => {
      const [row] = xmlProductRows(worksheet("KDM Miniatures"), first.primary.contentId, first.primary.editionId);
      assert.ok(row);
      setCell(row, "K", null);
    });
    const rows = resolvedRows(yield* readDrafts(file(edited)));
    yield* collection.importWorkbook(rows);
    assert.deepEqual(store.state, snapshot);
  }),
);

it.effect("a spreadsheet marking Core 1.6 both owned and wanted clears its saved wish and keeps its copy number", () =>
  Effect.gen(function* () {
    const core = collectionKey("core", "1-6");
    const bytes = yield* writeWorkbook([], reviewEntries(data));
    const edited = editWorkbook(bytes, (worksheet) => {
      const [row] = xmlProductRows(worksheet("KDM Miniatures"), "core", "1-6");
      setCell(row, "A", true);
      setCell(row, "J", "Plastic");
      setCell(row, "K", 42);
    });
    const target = new Collection(data);
    const store = makeStore({ [core]: { wished: true } });
    yield* target.setStore(store);
    const rows = resolvedRows(yield* readDrafts(file(edited)));
    const review = yield* target.prepareWorkbook(rows);
    const preview = review.preview()!;
    assert.deepEqual(preview.patch[core], { owned: true, wished: false, missing: false, copyNumber: 42 });
    yield* preview.commit;
    assert.deepEqual(store.state, { [core]: { owned: true, copyNumber: 42 } });
    const [exported] = yield* target.exportWorkbook();
    assert.equal(exported.owned, true);
    assert.equal(exported.wished, undefined);
  }),
);

it.effect("original sheet ownership and wanted cells for one edition resolve to owned in either order", () =>
  Effect.gen(function* () {
    const { workbook, sheet } = legacy();
    const source = mapping.rows.find((row) => row.sheet === "KDM Miniatures" && !row.releaseEditions)!;
    const id = collectionKey(source.primary.contentId, source.primary.editionId);
    sheet.getCell(`A${source.row}`).value = true;
    sheet.getCell(`J${source.row}`).value = "Resin";
    const rows = resolvedRows(yield* readDrafts(yield* legacyFile(workbook)));
    for (const input of [rows, rows.toReversed()]) {
      const { entries: patch } = yield* previewWorkbookRows(input, catalogIndex, mapping);
      assert.deepEqual(patch[id], { owned: true, wished: false });
    }
  }),
);

it.effect("legacy ownership, wishes, copy numbers, shirts, and dice use the reviewed row mappings", () =>
  Effect.gen(function* () {
    const { workbook, sheet } = legacy();
    sheet.getCell(`O${first.row}`).value = true;
    const wished = mapping.rows.find((source) => source.sheet === "KDM Miniatures" && source.row !== first.row && !source.releaseEditions)!;
    sheet.getCell(`J${wished.row}`).value = "Resin";
    const numbered = mapping.rows.find((source) => source.releaseEditions?.M?.length === 1)!;
    sheet.getCell(`M${numbered.row}`).value = true;
    sheet.getCell(`K${numbered.row}`).value = "42";
    sheet.getCell(`L${numbered.row}`).value = "of 500";
    for (const name of ["Shirt Catalog", "Dice Catalog"] as const) {
      const accessory = workbook.addWorksheet(name);
      accessory.getCell("C2").value = name === "Shirt Catalog" ? "Shirts" : "Death Dice";
      const source = mapping.rows.find((source) => source.sheet === name)!;
      accessory.getCell(`C${source.row}`).value = ` ${source.name} `;
      accessory.getCell(`B${source.row}`).value = true;
    }
    const drafts = yield* readDrafts(yield* legacyFile(workbook));
    const resolved = drafts.map((draft) => draft.row);
    const { entries: patch } = yield* previewWorkbookRows(resolved, catalogIndex, mapping);
    assert.equal(patch[key].owned, true);
    assert.equal(patch[collectionKey(wished.primary.contentId, wished.primary.editionId)].wished, true);
    const target = numbered.releaseEditions!.M![0];
    assert.equal(patch[collectionKey(target.contentId, target.editionId)].copyNumber, 42);
    assert.ok(drafts.some((draft) => draft.row.sheet === "Shirt Catalog"));
    assert.ok(drafts.some((draft) => draft.row.sheet === "Dice Catalog"));
  }),
);

it.effect("importing a mapped workbook uses the ownership recorded after preview", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const store = makeStore();
    yield* collection.setStore(store);
    const rows = [{ sheet: first.sheet, row: first.row, name: first.name, wished: true }];
    const preview = yield* collection.previewWorkbook(rows, mapping);
    assert.deepEqual(preview[key], { wished: true });
    yield* collection.setOwned(key, true);
    yield* collection.importWorkbook(rows, mapping);
    assert.deepEqual(store.state[key], { owned: true });
  }),
);

it.effect("ambiguous releases require an explicit edition selection", () =>
  Effect.gen(function* () {
    const { workbook, sheet } = legacy();
    const source = mapping.rows.find((source) => Object.values(source.releaseEditions ?? {}).some((targets) => targets.length > 1))!;
    const column = releaseColumns.find((column) => (source.releaseEditions?.[column]?.length ?? 0) > 1)!;
    sheet.getCell(`${column}${source.row}`).value = true;
    const [draft] = yield* readDrafts(yield* legacyFile(workbook));
    assert.ok(draft.options.length > 1);
    assert.equal(draft.row.editionId, undefined);
    const unmatched = yield* previewWorkbookRows([{ ...draft.row, releaseColumn: column }], catalogIndex, mapping);
    assert.deepEqual(unmatched.entries, {});
    assert.equal(unmatched.warnings.length, 1);
    const { entries } = yield* previewWorkbookRows([{ ...draft.row, ...draft.options[0] }], catalogIndex, mapping);
    assert.ok(Object.values(entries).some((entry) => entry.owned));
  }),
);

it.effect("warns about bad cells and skipped products while importing the remaining rows", () =>
  Effect.gen(function* () {
    const { workbook, sheet } = legacy();
    sheet.getCell("A2").value = "maybe";
    sheet.getCell("K2").value = -1;
    sheet.getCell("L2").value = 500;
    sheet.getCell("O2").value = true;
    sheet.getCell("A3").value = true;
    sheet.getCell("B3").value = "Moved product";
    sheet.getCell("A900").value = true;
    sheet.getCell("B900").value = "Unknown";
    sheet.getCell("L4").value = "3.5";
    const { drafts, warnings } = yield* readWorkbook(yield* legacyFile(workbook));
    assert.equal(warnings.length, 5);
    assert.match(warnings[0], /KDM Miniatures, A2.*unchecked/u);
    assert.match(warnings[1], /K2.*blank/u);
    assert.match(warnings[2], /row 3.*Moved product/u);
    assert.match(warnings[3], /L4.*blank/u);
    assert.match(warnings[4], /row 900.*Unknown/u);
    const collection = new Collection(data);
    const store = makeStore({ [key]: { copyNumber: 17 } });
    yield* collection.setStore(store);
    yield* collection.importWorkbook(resolvedRows(drafts), mapping);
    assert.deepEqual(store.state, { [key]: { owned: true, copyNumber: 17 } });
  }),
);

it.effect("skips damaged and renamed Guidepost rows and treats bad edits as unchecked or blank", () =>
  Effect.gen(function* () {
    const { workbook, sheet } = legacy();
    sheet.getCell("AZ1").value = templateMarker;
    const product = {
      name: first.name,
      entries: [
        {
          contentId: first.primary.contentId,
          editionId: first.primary.editionId,
          label: "Box",
          material: "Plastic",
          state: { owned: true },
        },
      ],
      baseline: { A: true },
    };
    sheet.getCell("AZ2").value = JSON.stringify(product);
    sheet.getCell("A2").value = "maybe";
    sheet.getCell("K2").value = 10000;
    sheet.getCell("AZ3").value = "{";
    sheet.getCell("AZ4").value = JSON.stringify({ ...product, name: "Original" });
    sheet.getCell("B4").value = "Renamed";
    sheet.getCell("J5").value = "Plastic";
    const { drafts, warnings } = yield* readWorkbook(yield* legacyFile(workbook));
    assert.equal(warnings.length, 5);
    assert.ok(warnings.some((w) => w.includes("row 5")));
    assert.ok(warnings.some((w) => w.includes("row 3") && w.includes(String(sheet.getCell("B3").value))));
    assert.ok(warnings.some((w) => w.includes("row 4") && w.includes("Renamed")));
    const [row] = resolvedRows(drafts);
    assert.equal(row.owned, false);
    assert.equal(row.copyNumber, undefined);
  }),
);

it.effect("keeps the first copy number, skips the conflicting row and imports other products", () =>
  Effect.gen(function* () {
    const { workbook, sheet } = legacy();
    sheet.getCell("K30").value = 7;
    sheet.getCell("K115").value = 12;
    sheet.getCell("A115").value = true;
    sheet.getCell("A2").value = true;
    const rows = resolvedRows(yield* readDrafts(yield* legacyFile(workbook)));
    const { entries, warnings } = yield* previewWorkbookRows(rows, catalogIndex, mapping);
    assert.deepEqual(entries, { [key]: { owned: true, wished: false }, [collectionKey("apotheosis", "deathmas-2024")]: { copyNumber: 7 } });
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /row 115.*Apotheosis.*copy number.*row 30/iu);
  }),
);

it.effect("checks conflicting edits across Guidepost rows after applying the first edit to the saved value", () =>
  Effect.gen(function* () {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("KDM Miniatures");
    sheet.getCell("AZ1").value = templateMarker;
    const { contentId, editionId } = first.primary;
    for (const [row, copy] of [
      [2, 7],
      [3, 12],
    ]) {
      sheet.getCell(`B${row}`).value = first.name;
      sheet.getCell(`K${row}`).value = copy;
      sheet.getCell(`AZ${row}`).value = JSON.stringify({
        name: first.name,
        entries: [{ contentId, editionId, label: "Box", material: "Plastic", state: { copyNumber: 4 } }],
        baseline: { K: 4 },
      });
    }
    const rows = resolvedRows(yield* readDrafts(yield* legacyFile(workbook)));
    const { entries, warnings } = yield* previewWorkbookRows(rows, catalogIndex);
    assert.equal(entries[key].copyNumber, 7);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /KDM Miniatures, row 3.*Paleun.*copy number.*row 2/u);
  }),
);

it.effect("reads cached formula results without evaluating workbook formulas", () =>
  Effect.gen(function* () {
    const { workbook, sheet } = legacy();
    sheet.getCell(`O${first.row}`).value = { formula: "1=1", result: true };
    const [draft] = yield* readDrafts(yield* legacyFile(workbook));
    assert.equal(draft.row.owned, true);
  }),
);

it.effect("preserves the original tabs, styles, drawings, columns, views, and retained model rows", () =>
  Effect.gen(function* () {
    const bytes = yield* writeWorkbook([], reviewEntries(data));
    const original = unzipSync(templateBytes());
    const exported = unzipSync(bytes);
    const modified = new Set([
      "xl/workbook.xml",
      "xl/styles.xml",
      "xl/_rels/workbook.xml.rels",
      "[Content_Types].xml",
      "xl/comments1.xml",
      "xl/drawings/vmlDrawing1.vml",
    ]);
    for (const [name, content] of Object.entries(original)) {
      if (modified.has(name) || /^xl\/worksheets\/sheet\d+\.xml$/u.test(name)) continue;
      assert.deepEqual(exported[name], content, name);
    }
    const originalFormats = elements(elements(parseXml(strFromU8(original["xl/styles.xml"])), "cellXfs")[0], "xf");
    const exportedFormats = elements(elements(parseXml(strFromU8(exported["xl/styles.xml"])), "cellXfs")[0], "xf");
    for (const [index, format] of originalFormats.entries()) assert.equal(exportedFormats[index].toString(), format.toString());
    const originalWorkbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => originalWorkbook.xlsx.load(templateBytes().buffer));
    const workbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => workbook.xlsx.load(bytes.buffer));
    const miniatures = workbook.worksheets[0];
    miniatures.eachRow((row, number) => {
      const material = row.getCell("H");
      if (number === 1 || !material.text) return;
      assert.equal(material.font.name, "Arial", material.address);
      assert.equal(material.font.size, 9, material.address);
    });
    const header = miniatures.getRow(1);
    assert.equal(header.getCell("A").text.trim(), "Owned");
    assert.equal(header.getCell("K").text.trim(), "Copy #");
    assert.equal(header.getCell("B").alignment.horizontal, "left");
    for (const sheet of workbook.worksheets) {
      const headerRow = sheet.name === "KDM Miniatures" || sheet.name === simulatorSheet ? 1 : 2;
      sheet.getRow(headerRow).eachCell((cell) => {
        if (cell.text && cell.text !== templateMarker) assert.equal(cell.font.bold, true, `${sheet.name} ${cell.address}`);
      });
    }
    for (const sheet of [miniatures, workbook.worksheets[3]]) {
      sheet.getRow(1).eachCell((cell, column) => {
        if (sheet.getRow(2).getCell(column).alignment?.horizontal === "center")
          assert.equal(cell.alignment.horizontal, "center", `${sheet.name} ${cell.address}`);
      });
    }
    assert.equal(header.getCell("H").text, "Materials\nReleased");
    assert.equal(header.getCell("H").alignment.wrapText, true);
    assert.equal(header.height, 63);
    const shortened: Record<string, string> = { C: '6x4"', D: '5,75x3,5"', F: "Release", G: "Year", S: "Painter's" };
    for (const column of ["C", "D", "E", "F", "G", ..."MNOPQRSTUVWXYZ"]) {
      const cell = header.getCell(column);
      assert.equal(cell.alignment.textRotation, 90, column);
      assert.equal(cell.alignment.vertical, "bottom", column);
      assert.equal(cell.text.trim(), shortened[column] ?? originalWorkbook.worksheets[0].getRow(1).getCell(column).text.trim());
    }
    assert.equal(header.getCell("AF").text, "# Duplicates (copies owned)");
    assert.equal(header.getCell("AG").text, "Notes");
    assert.ok(workbook.worksheets[0].getColumn("AH").hidden);
    assert.equal(workbook.worksheets[0].autoFilter, `A1:AG${workbook.worksheets[0].rowCount}`);
    for (const column of ["B", "H", "I", "J", "L", "AA", "AB", "AC", "AD", "AE", "AF", "AG"]) {
      assert.equal(header.getCell(column).alignment.textRotation ?? 0, 0, column);
      assert.equal(header.getCell(column).alignment.vertical, "bottom", column);
    }
    workbook.worksheets[3].getRow(1).eachCell((cell) => {
      if (cell.text === templateMarker) return;
      assert.equal(cell.alignment.textRotation ?? 0, 0);
      assert.equal(cell.alignment.vertical, "bottom");
    });
    assert.deepEqual(
      workbook.worksheets.map((sheet) => sheet.name),
      exportedSheets,
    );
    for (let sheet = 1; sheet <= sheets.length; sheet++) {
      const path = `xl/worksheets/sheet${sheet}.xml`;
      const source = parseXml(strFromU8(original[path]));
      const result = parseXml(strFromU8(exported[path]));
      for (const tag of ["sheetPr", "sheetViews", "sheetFormatPr", "drawing", "conditionalFormatting", "mergeCells"])
        assert.deepEqual(
          elements(result, tag).map((node) => node.toString()),
          elements(source, tag).map((node) => node.toString()),
          tag,
        );
      const sourceColumns = elements(source, "col")
        .filter((node) => sheet !== 1 || Number(node.getAttribute("min")) < 32)
        .map((node) => node.toString());
      if (sheet === 1) {
        for (const [from, to] of [
          ["AG", "AF"],
          ["AH", "AG"],
        ])
          assert.equal(workbook.worksheets[0].getColumn(to).width, originalWorkbook.worksheets[0].getColumn(from).width);
      }
      assert.deepEqual(
        elements(result, "col")
          .filter((node) => node.getAttribute("max") !== "52" && (sheet !== 1 || Number(node.getAttribute("min")) < 32))
          .map((node) => node.toString()),
        sourceColumns,
      );
      assert.ok(elements(result, "col").some((node) => node.getAttribute("max") === "52" && node.getAttribute("hidden") === "1"));
      const originalRows = elements(source, "row");
      const exportedRows = new Map(elements(result, "row").map((node) => [node.getAttribute("r"), node]));
      const name = workbook.worksheets[sheet - 1].name;
      const nameColumn = sheet === 1 ? "B" : "C";
      const positions = new Map<string, number[]>();
      const identities = new Map<string, number[]>();
      workbook.worksheets[sheet - 1].eachRow((row, number) => {
        const name = row.getCell(nameColumn).text.trim();
        positions.set(name, [...(positions.get(name) ?? []), number]);
        const raw = row.getCell(metadataColumn).value;
        if (typeof raw === "string" && raw.startsWith("{"))
          for (const entry of JSON.parse(raw).entries) {
            const key = collectionKey(entry.contentId, entry.editionId);
            identities.set(key, [...(identities.get(key) ?? []), number]);
          }
      });
      const moved = new Map<number, number>();
      const used = new Set<number>();
      let previous = 0;
      for (const row of originalRows) {
        const number = Number(row.getAttribute("r"));
        const product = originalWorkbook.getWorksheet(name)!.getRow(number).getCell(nameColumn).text.trim();
        for (const cell of elements(row, "c").filter((cell) => columnIndex((cell.getAttribute("r") ?? "").replace(/\d+/gu, "")) > 34)) {
          const current = elements(exportedRows.get(String(number))!, "c").find(
            (current) => current.getAttribute("r") === cell.getAttribute("r"),
          );
          assert.equal(current?.toString(), cell.toString(), "Hidden dropdown source stays in place");
        }
        const source = mapping.rows.find((source) => source.sheet === name && source.row === number);
        let position = product ? positions.get(product)?.shift() : number;
        if (sheet !== 1 && !product && number >= 3) position = number + exportedRows.size - originalRows.length;
        if (source) {
          const targets = [source.primary, ...Object.values(source.releaseEditions ?? {}).flat()].filter((entry) =>
            products.accepts(entry.contentId, entry.editionId),
          );
          if (!targets.length) continue;
          const candidates = unique(targets.flatMap((entry) => identities.get(collectionKey(entry.contentId, entry.editionId)) ?? []));
          const date = elements(row, "c").find((cell) => cell.getAttribute("r") === `F${number}`);
          const value = date && elements(date, "v")[0]?.textContent;
          const material = originalWorkbook.worksheets[sheet - 1].getRow(number).getCell("H").text;
          position = candidates.find((number) => {
            if (used.has(number)) return false;
            const current = exportedRows.get(String(number))!;
            const date = elements(current, "c").find((cell) => cell.getAttribute("r") === `F${number}`);
            return (
              (date && elements(date, "v")[0]?.textContent) === value &&
              workbook.worksheets[sheet - 1].getRow(number).getCell("H").text === material
            );
          });
        }
        assert.ok(position, `${name}, ${number}: ${product}`);
        used.add(position);
        moved.set(number, position);
        if (product && sheet === 1 && !workbook.worksheets[0].getRow(position).getCell("AG").text.includes("Expected release:")) {
          assert.ok(position > previous, "The original product order is retained");
          previous = position;
        }
        const current = exportedRows.get(String(position));
        assert.ok(current);
        if (sheet === 1 && number > 1) {
          // Catalog evidence can add checkboxes to the template's original assignments.
          for (const column of ["C", "D"]) {
            const original = originalWorkbook.worksheets[0].getRow(number).getCell(column).value;
            if (original === false)
              assert.equal(workbook.worksheets[0].getRow(position).getCell(column).value, false, `${product} ${column}`);
          }
        }
        const miniatureHeader = sheet === 1 && number === 1;
        if (!miniatureHeader) assert.equal(current.getAttribute("ht"), row.getAttribute("ht"));
        for (const originalCell of elements(row, "c")) {
          const column = (originalCell.getAttribute("r") ?? "").replace(/\d+/gu, "");
          if (columnIndex(column) > 34 || column === "AF") continue;
          const targetColumn = column.replace(/^AG$/u, "AF").replace(/^AH$/u, "AG");
          const cellRow: Element = current;
          const cell: Element | undefined = elements(cellRow, "c").find(
            (node) => node.getAttribute("r") === `${targetColumn}${cellRow.getAttribute("r")}`,
          );
          assert.ok(cell, `${name}, ${column}${position}`);
          const style = Number(cell.getAttribute("s"));
          const originalStyle = Number(originalCell.getAttribute("s"));
          if (sheet !== 1 && number === 2 && column === "B") {
            assert.equal(cell.textContent, "Owned");
            assert.equal(
              style,
              Number(
                elements(row, "c")
                  .find((node) => node.getAttribute("r") === "C2")
                  ?.getAttribute("s"),
              ),
            );
            continue;
          }
          if (miniatureHeader && style !== originalStyle) {
            const format = parseXml(exportedFormats[style].toString());
            if (column === "B" || column === "AB")
              format.documentElement!.setAttribute("fontId", originalFormats[originalStyle].getAttribute("fontId")!);
            const alignment = elements(format, "alignment")[0];
            alignment.parentNode!.replaceChild(elements(originalFormats[originalStyle], "alignment")[0].cloneNode(true), alignment);
            assert.equal(format.documentElement?.toString(), originalFormats[originalStyle].toString());
            continue;
          }
          if (style !== originalStyle) {
            assert.equal(
              cell.getAttribute("t"),
              "b",
              `${name} ${column}${number} -> ${position}, ${product}, styles ${originalStyle}/${style}`,
            );
            const format = parseXml(exportedFormats[style].toString());
            for (const extension of elements(format, "extLst")) extension.parentNode?.removeChild(extension);
            assert.equal(format.documentElement?.toString(), originalFormats[originalStyle].toString());
          }
        }
      }
      if (sheet === 1) {
        const originalComments = elements(parseXml(strFromU8(original["xl/comments1.xml"])), "comment");
        const comments = elements(parseXml(strFromU8(exported["xl/comments1.xml"])), "comment");
        const notes = parseXml(strFromU8(exported["xl/drawings/vmlDrawing1.vml"]));
        const anchors = Array.from(notes.getElementsByTagNameNS("urn:schemas-microsoft-com:office:excel", "Row"));
        for (const comment of originalComments) {
          const oldRow = Number(comment.getAttribute("ref")?.replace(/\D/gu, ""));
          const newRow = moved.get(oldRow);
          const retained = comments.find((current) => current.textContent === comment.textContent);
          if (newRow === undefined) {
            assert.equal(retained, undefined, "Notes for excluded products are removed with their rows");
            continue;
          }
          assert.ok(retained);
          assert.equal(retained.getAttribute("ref"), comment.getAttribute("ref")?.replace(/^AH/u, "AG").replace(/\d+$/u, String(newRow)));
          assert.equal(Number(anchors[comments.indexOf(retained)].textContent), newRow - 1);
        }
      }
    }
  }),
);

it.effect("adds every workbook edition to the correct tab even when it is not owned", () =>
  Effect.gen(function* () {
    const bytes = yield* writeWorkbook([], reviewEntries(data));
    const workbook = new ExcelJS.Workbook();
    yield* Effect.promise(() => workbook.xlsx.load(bytes.buffer));
    const identities = new Map<string, string>();
    const pairs = new Set<string>();
    for (const sheet of workbook.worksheets) {
      assert.equal(sheet.getCell(`${metadataColumn}1`).value, templateMarker);
      sheet.eachRow((row, number) => {
        const raw = row.getCell(metadataColumn).value;
        if (number < 2 || typeof raw !== "string") return;
        const metadata = JSON.parse(raw);
        for (const entry of metadata.entries) identities.set(collectionKey(entry.contentId, entry.editionId), sheet.name);
        for (const first of metadata.entries.filter((entry: { column?: string }) => entry.column === "M"))
          for (const encore of metadata.entries.filter((entry: { column?: string }) => entry.column === "N"))
            if (first.contentId === encore.contentId) pairs.add(JSON.stringify([first.contentId, first.editionId, encore.editionId]));
      });
    }
    for (const item of reviewEntries(data)) {
      if (item.category === "homebrew") continue;
      let sheet = "KDM Miniatures";
      if (item.accessoryType === "shirt") sheet = "Shirt Catalog";
      else if (item.accessoryType === "dice") sheet = "Dice Catalog";
      for (const edition of reviewEditions(item)) {
        let expected = products.accepts(item.id, edition.id) ? sheet : undefined;
        if (item.category !== "bundles" && (edition.simulator || item.kind === "simulator")) expected = simulatorSheet;
        assert.equal(identities.get(collectionKey(item.id, edition.id)), expected, `${item.id}/${edition.id}`);
      }
      const first = item.editions?.find((edition) => edition.label === "First Run");
      const encore = item.editions?.find((edition) => edition.label === "Encore");
      if (
        first &&
        encore &&
        products.accepts(item.id, first.id) &&
        first.format === encore.format &&
        JSON.stringify(first.materials) === JSON.stringify(encore.materials)
      ) {
        assert.ok(pairs.has(JSON.stringify([item.id, first.id, encore.id])), `${item.id} has no combined First Run and Encore row`);
      }
    }
    assert.deepEqual(yield* readDrafts(file(bytes)), []);
  }),
);

it.effect("imports edits to added shirts, dice, and content without losing independent saved edition fields", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const core = collectionKey("core", "1-6");
    yield* collection.setStore(makeStore({ [core]: { owned: true, missing: true, copyNumber: 42 } }));
    const bytes = yield* writeWorkbook(yield* collection.exportWorkbook(), reviewEntries(data));
    const changes = [
      { sheet: "KDM Miniatures", id: "core", edition: "1-6", column: "A", value: false },
      { sheet: "Shirt Catalog", id: "shirt-honeycomb-weaver", edition: "item", column: "B", value: true },
      { sheet: "Dice Catalog", id: "dice-parasite-queen", edition: "item", column: "B", value: true },
    ] as const;
    const edited = editWorkbook(bytes, (worksheet) => {
      for (const change of changes) {
        const [row] = xmlProductRows(worksheet(change.sheet), change.id, change.edition);
        assert.ok(row);
        setCell(row, change.column, change.value);
      }
    });
    const drafts = yield* readDrafts(file(edited));
    const rows = resolvedRows(drafts);
    assert.ok(rows);
    const target = new Collection(data);
    const store = makeStore();
    yield* target.setStore(store);
    yield* target.importWorkbook(rows);
    assert.deepEqual(store.state[core], { copyNumber: 42 });
    assert.equal(store.state[collectionKey("shirt-honeycomb-weaver", "item")].owned, true);
    assert.equal(store.state[collectionKey("dice-parasite-queen", "item")].owned, true);
  }),
);

it.effect("keeps stable product identities when Excel sorts the visible table without moving the hidden metadata", () =>
  Effect.gen(function* () {
    const collection = new Collection(data);
    const second = mapping.rows.find(
      (row) =>
        row.sheet === first.sheet &&
        row.primary.contentId !== first.primary.contentId &&
        products.accepts(row.primary.contentId, row.primary.editionId),
    )!;
    const other = collectionKey(second.primary.contentId, second.primary.editionId);
    const snapshot = { [key]: { owned: true }, [other]: { wished: true } };
    yield* collection.setStore(makeStore(snapshot));
    const bytes = yield* writeWorkbook(yield* collection.exportWorkbook(), reviewEntries(data));
    const edited = editWorkbook(bytes, (worksheet) => {
      const document = worksheet("KDM Miniatures");
      const [firstRow] = xmlProductRows(document, first.primary.contentId, first.primary.editionId);
      const [secondRow] = xmlProductRows(document, second.primary.contentId, second.primary.editionId);
      assert.ok(firstRow);
      assert.ok(secondRow);
      const firstCells = elements(firstRow, "c").filter((cell) => !cell.getAttribute("r")?.startsWith(metadataColumn));
      const secondCells = elements(secondRow, "c").filter((cell) => !cell.getAttribute("r")?.startsWith(metadataColumn));
      for (const [target, cells] of [
        [firstRow, secondCells],
        [secondRow, firstCells],
      ] as const) {
        for (const cell of elements(target, "c").filter((cell) => !cell.getAttribute("r")?.startsWith(metadataColumn)))
          target.removeChild(cell);
        for (const cell of cells) {
          const clone = cell.cloneNode(true);
          const metadata = elements(target, "c").find((cell) => cell.getAttribute("r")?.startsWith(metadataColumn));
          target.insertBefore(clone, metadata ?? null);
        }
        for (const cell of elements(target, "c")) {
          const column = (cell.getAttribute("r") ?? "").replace(/\d+/gu, "");
          cell.setAttribute("r", `${column}${target.getAttribute("r")}`);
        }
      }
    });
    const drafts = yield* readDrafts(file(edited));
    const resolved = resolvedRows(drafts);
    const target = new Collection(data);
    const store = makeStore();
    yield* target.setStore(store);
    yield* target.importWorkbook(resolved);
    assert.deepEqual(store.state, snapshot);
  }),
);

it.effect("file reads are deferred, report failures, and can be interrupted before parsing", () =>
  Effect.gen(function* () {
    const started = yield* Deferred.make<void>();
    const pending = Promise.withResolvers<ArrayBuffer>();
    const arrayBuffer = vi.fn(() => {
      Effect.runSync(Deferred.succeed(started, undefined));
      return pending.promise;
    });
    const read = readWorkbook({ size: 1, arrayBuffer });
    assert.equal(arrayBuffer.mock.calls.length, 0);
    const active = yield* Effect.forkChild(read);
    yield* Deferred.await(started);
    yield* Fiber.interrupt(active);
    const result = yield* Fiber.await(active);
    assert.ok(Exit.isFailure(result) && Cause.hasInterrupts(result.cause));
    pending.reject(new Error("Read failed after cancellation"));
    const error = yield* Effect.flip(readWorkbook({ size: 1, arrayBuffer: () => Promise.reject(new Error("Read failed")) }));
    assert.equal(error.message, "Couldn't open this file. Choose an unencrypted .xlsx file.");
    const malformed = yield* Effect.flip(readWorkbook(file(new Uint8Array([1, 2, 3]))));
    assert.equal(malformed.message, error.message);
    assert.notEqual(malformed.detail, error.detail);
  }),
);

for (const fails of [false, true]) {
  it.effect(`a file read completing after an owner switch cannot import or report its ${fails ? "failure" : "success"}`, () =>
    Effect.gen(function* () {
      const collection = new Collection(data);
      collection.setUser("first");
      const firstStore = makeStore();
      yield* collection.setStore(firstStore);
      const started = yield* Deferred.make<void>();
      const pending = Promise.withResolvers<ArrayBuffer>();
      const active = yield* Effect.forkChild(
        collection
          .forSession(
            readWorkbook({
              size: 1,
              arrayBuffer: () => {
                Effect.runSync(Deferred.succeed(started, undefined));
                return pending.promise;
              },
            }),
          )
          .pipe(
            Effect.flatMap(({ drafts }) =>
              collection.importWorkbook(
                drafts.map((draft) => draft.row),
                mapping,
              ),
            ),
            Effect.exit,
          ),
      );
      yield* Deferred.await(started);
      collection.setUser("second");
      const secondStore = makeStore();
      yield* collection.setStore(secondStore);
      if (fails) pending.reject(new Error("Superseded read"));
      else
        pending.resolve(
          (yield* writeWorkbook(
            [
              {
                sheet: "Guidepost collection",
                row: 3,
                name: first.name,
                contentId: first.primary.contentId,
                editionId: first.primary.editionId,
                owned: true,
              },
            ],
            reviewEntries(data),
          )).buffer,
        );
      const result = yield* Fiber.join(active);
      assert.ok(Exit.isFailure(result) && Cause.hasInterrupts(result.cause));
      assert.equal(firstStore.writes, 0);
      assert.equal(secondStore.writes, 0);
    }),
  );
}

it.effect("workbook exports round trip all listed editions without changing excluded local entries", () =>
  Effect.gen(function* () {
    let index = 0;
    const snapshot = Object.fromEntries(
      reviewEntries(data).flatMap((item) =>
        reviewEditions(item).map((edition) => {
          const state = index++ % 3;
          return [
            collectionKey(item.id, edition.id),
            {
              ...(state === 0 ? { owned: true } : {}),
              ...(state === 1 ? { wished: true } : {}),
              ...(state === 2 ? { missing: true } : {}),
              ...(edition.numbered ? { copyNumber: 1 } : {}),
            },
          ];
        }),
      ),
    );
    snapshot[collectionKey("core", "1-6")] = { owned: true };
    const collection = new Collection(data);
    yield* collection.setStore(makeStore(snapshot));
    const rows = yield* collection.exportWorkbook();
    const drafts = yield* readDrafts(file(yield* writeWorkbook(rows, reviewEntries(data))));
    const target = new Collection(data);
    const store = makeStore();
    yield* target.setStore(store);
    yield* target.importWorkbook(drafts.map((draft) => draft.row));
    assert.equal(store.writes, 1);
    const expected = Object.fromEntries(
      reviewEntries(data)
        .filter((item) => item.category !== "homebrew")
        .flatMap((item) =>
          reviewEditions(item)
            .filter(
              (edition) =>
                products.accepts(item.id, edition.id) || (item.category !== "bundles" && (edition.simulator || item.kind === "simulator")),
            )
            .map((edition) => {
              const key = collectionKey(item.id, edition.id);
              return [key, snapshot[key]];
            }),
        ),
    );
    assert.deepEqual(store.state, mergeSharedAcquisitions(expected));
    assert.deepEqual(yield* collection.exportWorkbook(), rows);
  }).pipe(
    Effect.provideService(FetchHttpClient.Fetch, () => {
      throw new Error("Native workbook transfers must not fetch");
    }),
  ),
);

it.effect("native rows skip unknown editions, merge identical values and retain explicit false flags", () =>
  Effect.gen(function* () {
    const row = {
      sheet: "Guidepost collection",
      row: 3,
      name: "Core",
      contentId: "core",
      editionId: "1-6",
      owned: false,
      wished: false,
      missing: false,
    };
    const { entries: patch } = yield* previewWorkbookRows([row], catalogIndex);
    assert.deepEqual(patch[collectionKey("core", "1-6")], { owned: false, wished: false, missing: false });
    const result = yield* previewWorkbookRows([row, { ...row, row: 4 }, { ...row, row: 5, editionId: "unknown-edition" }], catalogIndex);
    assert.deepEqual(result.entries, patch);
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0], /row 5.*Core.*catalog/u);
  }),
);

it.effect("rejects unrelated spreadsheets as invalid workbook imports", () =>
  Effect.gen(function* () {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet("Inventory").addRow(["Name", "Quantity"]);
    const error = yield* Effect.flip(readWorkbook(yield* legacyFile(workbook)));
    assert.equal(error.reason, "invalid-data");
    assert.match(error.message, /Choose a KDM Collection Sheets file/u);
  }),
);

it.effect("reads headerless ownership and distinct wishes without treating sale plans or price cells as collection data", () =>
  Effect.gen(function* () {
    const workbook = new ExcelJS.Workbook();
    const wishlist = workbook.addWorksheet("Wishlist");
    wishlist.addRow(["Priority", "Name", "Link"]);
    wishlist.addRow(["Meh", "Sample A"]);
    wishlist.addRow(["Want", "Sample B"]);
    wishlist.addRow(["Need", "Sample C"]);
    wishlist.addRow(["Want", "Sample-A"]);
    workbook
      .addWorksheet("Own")
      .addRow(["Meh", "Old title", 99, "https://shop.kingdomdeath.com/products/kingdom-death-monster-1-5?variant=1"]);
    workbook.addWorksheet("Next Sale").addRow(["Want", "Sample D"]);
    const samples: CatalogEntry[] = ["A", "B", "C", "D"].map((letter) => ({
      id: letter.toLowerCase(),
      name: "Sample " + letter,
      category: "content",
      kind: "model",
      tags: ["generic"],
    }));
    const { drafts, warnings } = yield* readWorkbook(yield* legacyFile(workbook), [...catalogIndex.entries, ...samples]);
    assert.deepEqual(warnings, []);
    const rows = resolvedRows(drafts);
    const owned = rows.find((row) => row.owned);
    assert.ok(owned);
    const wishes = rows.filter((row) => row.wished);
    const preview = yield* previewWorkbookRows([owned], catalogIndex);
    assert.deepEqual(preview.warnings, []);
    assert.deepEqual(preview.entries, { [collectionKey("core", "1-6")]: { owned: true, wished: false, missing: false } });
    assert.deepEqual(
      wishes.map((row) => [row.name, row.wished, row.owned]),
      samples.slice(0, 3).map((item) => [item.name, true, undefined]),
    );
  }),
);

it.effect("defaults wishlist releases to Encore and warns about conflicting or unknown rows", () =>
  Effect.gen(function* () {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Wishlist");
    const link = "https://shop.kingdomdeath.com/products/sample";
    sheet.addRow(["Priority", "Name", "Link"]);
    sheet.addRow(["Need", "Sample", link]);
    sheet.addRow(["Want", "Other", link]);
    sheet.addRow(["Want", "Unknown"]);
    sheet.addRow(["Skip", "Sample"]);
    const items: CatalogEntry[] = [
      {
        id: "sample",
        name: "Sample",
        handle: "sample",
        category: "content",
        kind: "model",
        tags: ["generic"],
        editions: [
          { id: "first", label: "First Run", format: "physical" },
          { id: "encore", label: "Encore", format: "physical" },
        ],
      },
      { id: "other", name: "Other", category: "content", kind: "model", tags: ["generic"] },
    ];
    const { drafts, warnings } = yield* readWorkbook(yield* legacyFile(workbook), items);
    assert.equal(drafts.length, 1);
    assert.equal(resolvedRows(drafts)[0].editionId, "encore");
    const [draft] = drafts;
    assert.equal(resolvedRows(drafts, { [draft.id]: JSON.stringify(draft.options[0]) })[0].editionId, "first");
    assert.equal(resolveDrafts(drafts, { [draft.id]: "" }), undefined);
    assert.equal(warnings.length, 3);
    assert.match(warnings[0], /Wishlist, row 3.*different products/u);
    assert.match(warnings[1], /row 4.*No matching/u);
    assert.match(warnings[2], /row 5.*priority/u);
  }),
);

it.effect("defaults shared simulator links to Core Sim and leaves other unknown releases open", () =>
  Effect.gen(function* () {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet("Wishlist").addRow(["Priority", "Name", "Link"]);
    const own = workbook.addWorksheet("Own");
    own.addRow(["Want", "Digital access", "https://shop.kingdomdeath.com/products/kingdom-death-simulator-1"]);
    own.addRow(["Want", "Kingdom Death: Monster"]);
    const { drafts, warnings } = yield* readWorkbook(yield* legacyFile(workbook), catalogIndex.entries);
    assert.deepEqual(warnings, []);
    assert.equal(resolveDrafts(drafts), undefined);
    const [sim] = resolvedRows([drafts[0]]);
    assert.ok(sim.sheet === "Guidepost collection");
    assert.equal(sim.contentId, "core");
    assert.equal(sim.editionId, "sim");
    assert.equal(sim.owned, true);
  }),
);

const genericSamples: CatalogEntry[] = ["A", "B", "C", "D"].map((letter) => ({
  id: letter.toLowerCase(),
  name: "Sample " + letter,
  category: "content",
  kind: "model",
  tags: ["generic"],
}));

it.effect("imports reordered inventory columns after introductory rows", () =>
  Effect.gen(function* () {
    const workbook = new ExcelJS.Workbook();
    const inventory = workbook.addWorksheet("Inventory");
    inventory.addRow(["My collection"]);
    inventory.addRow(["Wishlist", "Product Name", "Owned", "Link"]);
    inventory.addRow(["No", "Sample A", "Yes"]);
    inventory.addRow(["Yes", "Sample B", "No"]);
    inventory.addRow([false, "Sample C", false]);
    inventory.addRow([true, "Sample D", true]);

    const { drafts, warnings } = yield* readWorkbook(yield* legacyFile(workbook), genericSamples);
    assert.deepEqual(warnings, []);
    assert.deepEqual(
      resolvedRows(drafts).map((row) => [row.row, row.name, row.owned === true, row.wished === true]),
      [
        [3, "Sample A", true, false],
        [4, "Sample B", false, true],
        [6, "Sample D", true, false],
      ],
    );
  }),
);

it.effect("imports products from separate Owned and Want List tabs", () =>
  Effect.gen(function* () {
    const workbook = new ExcelJS.Workbook();
    const owned = workbook.addWorksheet("Owned");
    owned.addRow(["Product"]);
    owned.addRow(["Sample A"]);
    const wanted = workbook.addWorksheet("Want List");
    wanted.addRow(["Product"]);
    wanted.addRow(["Sample B"]);

    const { drafts, warnings } = yield* readWorkbook(yield* legacyFile(workbook), genericSamples);
    assert.deepEqual(warnings, []);
    assert.deepEqual(
      resolvedRows(drafts).map((row) => [row.name, row.owned === true, row.wished === true]),
      [
        ["Sample A", true, false],
        ["Sample B", false, true],
      ],
    );
  }),
);

it.effect("imports recognized item statuses and reports an unknown status", () =>
  Effect.gen(function* () {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Collection");
    sheet.addRow(["Status", "Item"]);
    sheet.addRow(["Owned", "Sample A"]);
    sheet.addRow(["Wanted", "Sample B"]);
    sheet.addRow(["Undecided", "Sample C"]);

    const { drafts, warnings } = yield* readWorkbook(yield* legacyFile(workbook), genericSamples);
    assert.deepEqual(
      resolvedRows(drafts).map((row) => [row.name, row.owned === true, row.wished === true]),
      [
        ["Sample A", true, false],
        ["Sample B", false, true],
      ],
    );
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /Collection, row 4.*status/iu);
  }),
);

it.effect("uses explicit editions before defaults and merges a later acquisition with an earlier wish", () =>
  Effect.gen(function* () {
    const workbook = new ExcelJS.Workbook();
    const list = workbook.addWorksheet("My games");
    list.addRow(["Model", "Edition", "Owned", "Wanted"]);
    list.addRow(["Kingdom Death: Monster", "1.6", "", "✓"]);
    list.addRow(["Kingdom Death: Monster", "1.6", "x"]);
    list.addRow(["Kingdom Death: Monster", "Unknown", true]);
    list.addRow(["Kingdom Death: Monster", "1.6", "maybe"]);
    const { drafts, warnings } = yield* readWorkbook(yield* legacyFile(workbook), catalogIndex.entries);
    assert.equal(warnings.length, 2);
    assert.match(warnings[0], /row 4.*edition/u);
    assert.match(warnings[1], /row 5.*checkbox/u);
    const preview = yield* previewWorkbookRows(resolvedRows(drafts), catalogIndex);
    assert.deepEqual(preview.warnings, []);
    assert.deepEqual(preview.entries, { [collectionKey("core", "1-6")]: { owned: true, wished: false, missing: false } });
  }),
);
