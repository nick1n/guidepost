import { normalizeWhitespace, unique } from "#lib/helpers.ts";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { Document, Element } from "@xmldom/xmldom";
import templateUrl from "./template.xlsx?url&inline";
import {
  sheets,
  releaseColumns,
  metadataColumn,
  templateMarker,
  type WorkbookMap,
  type CollectionWorkbookRow,
  type TemplateEntry,
  type Metadata,
} from "#lib/types/workbook.ts";
import { reviewEditionIsPreorder, reviewEditions, reviewPrice, type CatalogEntry } from "#lib/catalog-view.ts";
import { editionGameplay } from "#lib/kdm-data.ts";
import { columnIndex, elements, parseXml, serializeXml, spreadsheetNamespace } from "./xml.ts";
import { cellValue, cloneRow, serializeWorksheet, setCell, templateRows, templateStyle, type Row } from "./template-rows.ts";
import { addCheckboxProperties, checkboxStyles } from "./checkboxes.ts";
import { workbookProducts } from "./products.ts";
import { addSimulatorSheet } from "./simulator.ts";
import { miniatureLayout, templateLayout } from "./template-layout.ts";

const checked = (entry: TemplateEntry) =>
  !(entry.sharedWith && entry.state.missing) && (entry.state.owned === true || (entry.supplied === true && entry.state.missing !== true));
const materialColumns = `[${miniatureLayout.ownedMaterials}${miniatureLayout.wishedMaterials}]`;
const materialValidationRange = new RegExp(`^${materialColumns}${miniatureLayout.firstProductRow}:${materialColumns}\\d+$`, "u");

export function templateBytes() {
  const base64 = templateUrl.slice(templateUrl.indexOf(",") + 1);
  return strToU8(atob(base64), true);
}

function registerParts(archive: Record<string, Uint8Array>, parts: { id: string; target: string; type: string; contentType: string }[]) {
  const relationships = "xl/_rels/workbook.xml.rels";
  const types = "[Content_Types].xml";
  const links = parseXml(strFromU8(archive[relationships]));
  const manifest = parseXml(strFromU8(archive[types]));
  for (const { id, target, type, contentType } of parts) {
    const link = links.createElementNS(links.documentElement!.namespaceURI, "Relationship");
    link.setAttribute("Id", id);
    link.setAttribute("Type", type);
    link.setAttribute("Target", target);
    links.documentElement!.appendChild(link);
    const override = manifest.createElementNS(manifest.documentElement!.namespaceURI, "Override");
    override.setAttribute("PartName", `/xl/${target}`);
    override.setAttribute("ContentType", contentType);
    manifest.documentElement!.appendChild(override);
  }
  archive[relationships] = strToU8(serializeXml(links));
  archive[types] = strToU8(serializeXml(manifest));
}

function formatWorkbookStyles(styles: Document, header: Row, body: Row, shared: string[]) {
  // The template mixes Arial and condensed Silverado within the same columns.
  for (const name of elements(elements(styles, "fonts")[0], "name")) name.setAttribute("val", "Arial");

  const formats = elements(styles, "cellXfs")[0];
  const originals = elements(formats, "xf");
  const fonts = elements(elements(styles, "fonts")[0], "font");
  const boldFont = originals[Number(templateStyle(header, miniatureLayout.material))].getAttribute("fontId")!;
  const variants = new Map<string, string>();
  // Leave room for the rotated White Box label above Excel's filter button.
  header.height = "63";
  for (const [column, cell] of header.cells) {
    const value = cellValue(header, column, shared);
    if (typeof value !== "string") continue;
    const vertical = /^[AC-GKM-Z]$/u.test(column);
    let label = normalizeWhitespace(value);
    if (column === "C" || column === "D") label = label.replace(/ card$/u, "");
    if (column === "F") label = "Release";
    if (column === "G") label = "Year";
    if (column === "S") label = "Painter's";
    if (column === miniatureLayout.material) label = "Materials\nReleased";
    if (column === "AC") label = "Gameplay\nContent";
    // A rotated label starts at the bottom, where Excel draws the dropdown.
    setCell(header, column, vertical ? "     " + label : label);
    const source = Number(cell.style);
    const bodyStyle = originals[Number(templateStyle(body, column))];
    const centered = vertical || elements(bodyStyle, "alignment")[0]?.getAttribute("horizontal") === "center";
    const key = `${source}:${vertical}:${centered}`;
    let style = variants.get(key);
    if (!style) {
      const format = originals[source].cloneNode(true) as Element;
      const font = fonts[Number(format.getAttribute("fontId"))];
      if (!elements(font, "b").length) format.setAttribute("fontId", boldFont);
      const alignment = elements(format, "alignment")[0];
      alignment.setAttribute("textRotation", vertical ? "90" : "0");
      alignment.setAttribute("horizontal", centered ? "center" : "left");
      alignment.setAttribute("vertical", "bottom");
      alignment.setAttribute("wrapText", vertical ? "0" : "1");
      style = String(originals.length + variants.size);
      variants.set(key, style);
      formats.appendChild(format);
    }
    cell.style = style;
  }
  formats.setAttribute("count", String(originals.length + variants.size));
}

function prepareTemplate(input: readonly CollectionWorkbookRow[] | undefined, mapping: WorkbookMap, items: readonly CatalogEntry[]) {
  const archive = unzipSync(templateBytes(), {
    filter: ({ name }) => input !== undefined || name === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/u.test(name),
  });
  const shared = elements(parseXml(strFromU8(archive["xl/sharedStrings.xml"])), "si").map((node) =>
    elements(node, "t")
      .map((text) => text.textContent)
      .join(""),
  );
  const byId = new Map(items.map((item) => [item.id, item]));
  const products = workbookProducts(items, mapping);
  const documents = sheets.map((name, index) => {
    const path = `xl/worksheets/sheet${index + 1}.xml`;
    const layout = templateLayout(name);
    const columns = input === undefined ? new Set([layout.name, miniatureLayout.material]) : undefined;
    return { name, path, layout, ...templateRows(strFromU8(archive[path]), columns) };
  });
  const { plans, simulator } = products.planRows(
    input ?? [],
    documents.map(({ name, rows, layout }) => ({
      name,
      rows: [...rows].map(([number, row]) => ({
        row: number,
        name: normalizeWhitespace(String(cellValue(row, layout.name, shared) ?? "")),
        material: cellValue(row, miniatureLayout.material, shared),
      })),
    })),
  );
  function shirtLabel(name: string, primary: TemplateEntry) {
    const item = byId.get(primary.contentId);
    const edition = item && reviewEditions(item).find((edition) => edition.id === primary.editionId);
    const release = edition?.releaseDate ?? edition?.releaseWindow ?? item?.releaseDate ?? item?.releaseWindow;
    const year = release?.match(/\b\d{4}\b/u)?.[0];
    const title = name.replace(/ \(\d{4}\)$/u, "");
    return { name: year ? title + " (" + year + ")" : title, year };
  }
  return { archive, shared, byId, products, documents, plans, simulator, shirtLabel };
}

// Recreate visible identities from the same empty collection plan as a fresh export.
// No saved state or workbook row numbers are inferred from the user's sheet.
export function recoveryProducts(mapping: WorkbookMap, items: readonly CatalogEntry[]) {
  const { documents, plans, simulator, shirtLabel, shared, products } = prepareTemplate(undefined, mapping, items);
  const catalog = new Map<string, Metadata[]>();
  function add(kind: string, name: string, entries: TemplateEntry[], material?: unknown) {
    name = normalizeWhitespace(name);
    const key = JSON.stringify([kind, name.toLowerCase()]);
    const matches = catalog.get(key) ?? [];
    matches.push({ name, entries, baseline: { H: normalizeWhitespace(String(material ?? "")) || null } });
    catalog.set(key, matches);
  }
  for (const [index, document] of documents.entries()) {
    const plan = plans[index];
    const kind = document.layout.kind;
    const label = (name: string, entries: TemplateEntry[]) =>
      document.name === "Shirt Catalog" ? shirtLabel(name, entries[0]).name : name;
    for (const [number, { name, entries }] of plan.rows) {
      const row = document.rows.get(number);
      if (row) add(kind, label(name, entries), entries, cellValue(row, miniatureLayout.material, shared));
    }
    for (const { name, entries } of plan.additions) add(kind, label(name, entries), entries, entries[0].material);
  }
  for (const { name, entry } of simulator) add("simulator", name, [entry]);
  function match(kind: string, name: string, material: unknown) {
    const matches = catalog.get(JSON.stringify([kind, name.toLowerCase()])) ?? [];
    const candidates = material ? matches.filter((row) => row.baseline.H === material) : matches;
    if (candidates.length === 1) return candidates[0];
  }
  return { match, coverage: products.coverage };
}

export function writeTemplate(input: readonly CollectionWorkbookRow[], mapping: WorkbookMap, items: readonly CatalogEntry[]) {
  const { archive, shared, byId, products, documents, plans, simulator, shirtLabel } = prepareTemplate(input, mapping, items);
  const styles = parseXml(strFromU8(archive["xl/styles.xml"]));
  const worksheets = documents.map(({ name, path, document, rows, layout }, index) => {
    const plan = plans[index];
    const miniature = layout.kind === "miniatures";
    const first = rows.get(layout.firstProductRow);
    if (!first) throw new Error(`The ${name} template has no styled product row.`);
    const helpers = new Map<number, Row["cells"]>();
    const removed = plan.removed;
    if (miniature) {
      const firstHelperColumn = columnIndex("AI");
      const notesColumns = [
        ["AG", "AF"],
        ["AH", "AG"],
      ] as const;
      // Drop the template's AF spacer without moving the dropdown sources in AI.
      for (const col of elements(document, "col")) {
        const index = Number(col.getAttribute("min"));
        if (index === 32) col.parentNode?.removeChild(col);
        if (index === 33 || index === 34) {
          col.setAttribute("min", String(index - 1));
          col.setAttribute("max", String(index - 1));
        }
        if (index === 35) col.setAttribute("min", "34");
      }
      for (const [number, row] of rows) {
        const { cells } = row;
        cells.delete("AF");
        for (const [source, target] of notesColumns) {
          const cell = cells.get(source);
          if (cell) cells.set(target, cell);
          cells.delete(source);
        }
        if (number === 1) continue;
        for (const [column, cell] of cells) {
          if (column === metadataColumn || columnIndex(column) < firstHelperColumn) continue;
          if (!helpers.has(number)) helpers.set(number, new Map());
          helpers.get(number)!.set(column, cell);
          cells.delete(column);
        }
      }
    }
    const shirts = name === "Shirt Catalog";
    const shirtYears = new Map<Row, number>();
    const preorders = new Map<Row, string>();
    const finish = (row: Row, entries: TemplateEntry[]) => {
      let name = normalizeWhitespace(String(cellValue(row, layout.name, shared) ?? ""));
      if (shirts) {
        const shirt = shirtLabel(name, entries[0]);
        if (shirt.year) shirtYears.set(row, Number(shirt.year));
        name = shirt.name;
        setCell(row, layout.name, name);
      }
      const baseline: Record<string, string | number | boolean | null> = {};
      const put = (column: string, value: string | number | boolean | null) => {
        setCell(row, column, value);
        baseline[column] = value;
      };
      put(layout.owned, entries.some(checked));
      if (miniature) {
        const cardSizes = entries.flatMap(({ contentId, editionId }) => {
          const item = byId.get(contentId);
          return item ? (reviewEditions(item).find((edition) => edition.id === editionId)?.artCards ?? []) : [];
        });
        setCell(row, "C", cardSizes.includes("lg") ? false : null);
        setCell(row, "D", cardSizes.includes("sm") ? false : null);
        baseline[layout.material] = normalizeWhitespace(String(cellValue(row, layout.material, shared) ?? "")) || null;
        for (const [column, checked] of Object.entries(products.classifications(entries))) setCell(row, column, checked ? true : null);
        put(layout.ownedMaterials, unique(entries.filter(checked).map((entry) => entry.material || entry.label)).join(", ") || null);
        put(
          layout.wishedMaterials,
          unique(entries.filter((entry) => entry.state.wished).map((entry) => entry.material || entry.label)).join(", ") || null,
        );
        const primary = entries.find((entry) => entry.column === layout.numberedRelease) ?? entries[0];
        const item = byId.get(primary.contentId);
        const edition = item && reviewEditions(item).find((edition) => edition.id === primary.editionId);
        if (edition && reviewEditionIsPreorder(edition)) {
          const window = edition.releaseDate ?? edition.releaseWindow;
          const key = window?.replace(/[ -]Q([1-4])$/u, (_, quarter) => `-${String(Number(quarter) * 3 - 2).padStart(2, "0")}`);
          preorders.set(row, key && /^\d{4}/u.test(key) ? key : "unknown");
          const note = window ? `Expected release: ${window}` : "Preorder";
          setCell(row, "AG", [cellValue(row, "AG", shared), note].filter(Boolean).join(". "));
        }
        const numbered =
          entries.find(
            (entry) =>
              entry.contentId === primary?.contentId &&
              (entry.sharedWith ?? entry.editionId) === (primary.sharedWith ?? primary.editionId) &&
              entry.state.copyNumber !== undefined,
          ) ?? primary;
        put(layout.copyNumber, numbered.state.copyNumber ?? null);
        const previous = cellValue(row, layout.runSize, shared);
        const unknown = previous === null || previous === "" || (typeof previous === "string" && /^of\s+\?$/iu.test(previous));
        let placeholder = previous;
        if (edition?.runSize && (unknown || edition.runSizeUnconfirmed))
          placeholder = `of ${edition.runSize}${edition.runSizeUnconfirmed ? "*" : ""}`;
        setCell(row, layout.runSize, placeholder);
        for (const column of releaseColumns) {
          if (row.cells.get(column)?.type === "b" || entries.some((entry) => entry.column === column))
            put(
              column,
              entries.some((entry) => entry.column === column && checked(entry)),
            );
        }
      }
      setCell(row, metadataColumn, JSON.stringify({ name, entries, baseline } satisfies Metadata));
    };
    for (const [number, product] of plan.rows) {
      const row = rows.get(number)!;
      if (miniature) setCell(row, layout.name, product.name);
      finish(row, product.entries);
    }
    if (miniature)
      for (const [number, row] of rows) {
        if (number < layout.firstProductRow || removed.has(number) || plan.rows.has(number)) continue;
        for (const [column, checked] of Object.entries(products.classifications([]))) setCell(row, column, checked ? true : null);
      }
    let last = Math.max(...rows.keys());
    for (const addition of plan.additions) {
      const row = cloneRow(first);
      setCell(row, layout.name, addition.name);
      if (miniature) {
        const item = addition.item;
        const edition = reviewEditions(item).find((edition) => edition.id === addition.entries[0].editionId);
        if (edition) {
          const size = edition.size ?? item.size;
          if (size) setCell(row, "E", /^\d+$/u.test(size) ? Number(size) : size);
          setCell(row, layout.material, edition.materials?.join(", ") ?? "");
          const date = edition.releaseDate ?? item.releaseDate;
          if (date) {
            const serial = Date.parse(`${date}T00:00:00Z`) / 86400000 + 25569;
            setCell(row, "F", serial);
            setCell(row, "G", serial);
          }
          const gameplay = editionGameplay(item, edition);
          setCell(row, "AB", item.kind === "box" && !gameplay ? "model" : (item.kind ?? null));
          setCell(row, "AC", gameplay ? "Gameplay" : null);
          const price = reviewPrice(item, edition);
          setCell(row, "AE", price === undefined ? null : price / 100);
        }
      }
      if (miniature) for (const column of releaseColumns) setCell(row, column, null);
      finish(row, addition.entries);
      rows.set(++last, row);
    }
    const orderedRows = [...rows].filter(([number]) => number >= layout.firstProductRow && !removed.has(number));
    if (miniature) {
      // The hidden dropdown source lists stay at their original addresses while the visible table moves.
      const release = (row: Row) => {
        const date = cellValue(row, "F", shared);
        return typeof date === "number" ? date : -Infinity;
      };
      orderedRows.sort(([, a], [, b]) => {
        const aWindow = preorders.get(a);
        const bWindow = preorders.get(b);
        if (aWindow && bWindow) return aWindow.localeCompare(bWindow);
        if (aWindow || bWindow) return aWindow ? 1 : -1;
        const first = release(a);
        const second = release(b);
        return first === second ? 0 : first > second ? -1 : 1;
      });
      const moved = new Map<number, number>();
      for (const [index, [previous, row]] of orderedRows.entries()) {
        const number = index + layout.firstProductRow;
        moved.set(previous, number);
        for (const [column, cell] of helpers.get(number) ?? []) row.cells.set(column, cell);
      }
      // Product notes follow their cells when the inserted releases shift the original rows.
      const comments = parseXml(strFromU8(archive["xl/comments1.xml"]));
      for (const comment of elements(comments, "comment")) {
        const reference = (comment.getAttribute("ref") ?? "").replace(/^AG/u, "AF").replace(/^AH/u, "AG");
        if (removed.has(Number(reference.replace(/\D/gu, "")))) {
          comment.parentNode?.removeChild(comment);
          continue;
        }
        comment.setAttribute(
          "ref",
          reference.replace(/\d+$/u, (row) => String(moved.get(Number(row)) ?? row)),
        );
      }
      archive["xl/comments1.xml"] = strToU8(serializeXml(comments));
      const notes = parseXml(strFromU8(archive["xl/drawings/vmlDrawing1.vml"]));
      const namespace = "urn:schemas-microsoft-com:office:excel";
      for (const note of Array.from(notes.getElementsByTagNameNS(namespace, "ClientData"))) {
        const row = note.getElementsByTagNameNS(namespace, "Row")[0];
        if (!row) continue;
        const original = Number(row.textContent) + 1;
        if (removed.has(original)) {
          const shape = note.parentNode;
          shape?.parentNode?.removeChild(shape);
          continue;
        }
        const delta = (moved.get(original) ?? original) - original;
        const column = note.getElementsByTagNameNS(namespace, "Column")[0];
        if (Number(column?.textContent) > 31) column.textContent = String(Number(column.textContent) - 1);
        row.textContent = String(original + delta - 1);
        const anchor = note.getElementsByTagNameNS(namespace, "Anchor")[0];
        if (anchor) {
          const values = (anchor.textContent ?? "").split(",").map(Number);
          if (values[0] > 31) values[0]--;
          if (values[4] > 31) values[4]--;
          values[2] += delta;
          values[6] += delta;
          anchor.textContent = values.join(", ");
        }
      }
      archive["xl/drawings/vmlDrawing1.vml"] = strToU8(serializeXml(notes));
    } else {
      const label = (row: Row) => String(cellValue(row, layout.name, shared) ?? "");
      // Keep the template's blank border and spacer rows below the combined list.
      orderedRows.sort(([, a], [, b]) => {
        const first = label(a);
        const second = label(b);
        return Number(!first) - Number(!second) || (shirtYears.get(a) ?? 0) - (shirtYears.get(b) ?? 0) || first.localeCompare(second, "en");
      });
    }
    last = orderedRows.length + layout.firstProductRow - 1;
    const header = rows.get(1);
    const headings = rows.get(layout.firstProductRow - 1);
    if (headings) {
      const owned = setCell(headings, layout.owned, "Owned");
      if (miniature) setCell(headings, layout.copyNumber, "Copy #");
      else owned.style = templateStyle(headings, layout.name);
    }
    if (header && miniature) formatWorkbookStyles(styles, header, first, shared);
    if (header) setCell(header, metadataColumn, templateMarker);
    const cols = elements(document, "cols")[0];
    if (cols) {
      const column = document.createElementNS(spreadsheetNamespace, "col");
      const lastColumn = Math.max(...elements(cols, "col").map((column) => Number(column.getAttribute("max"))));
      for (const [key, value] of Object.entries({ min: String(lastColumn + 1), max: "52", hidden: "1", width: "0", customWidth: "1" }))
        column.setAttribute(key, value);
      cols.appendChild(column);
    }
    for (const dimension of elements(document, "dimension")) dimension.setAttribute("ref", `A1:AZ${last}`);
    for (const filter of elements(document, "autoFilter")) filter.setAttribute("ref", `A1:AG${last}`);
    for (const sort of elements(document, "sortState")) sort.setAttribute("ref", `A1:AG${last}`);
    for (const condition of elements(document, "sortCondition")) {
      const range = condition.getAttribute("ref");
      if (range) condition.setAttribute("ref", range.replace(/\d+$/u, String(last)));
    }
    for (const validation of elements(document, "dataValidation")) {
      const range = validation.getAttribute("sqref");
      if (range && materialValidationRange.test(range))
        validation.setAttribute("sqref", `${range[0]}${miniatureLayout.firstProductRow}:${range[0]}${last}`);
    }
    const placed: [number, Row][] = [...rows].filter(([number]) => number < layout.firstProductRow);
    for (const [index, [, row]] of orderedRows.entries()) placed.push([layout.firstProductRow + index, row]);
    return { path, document, rows: placed, last };
  });
  const workbook = parseXml(strFromU8(archive["xl/workbook.xml"]));
  for (const name of elements(workbook, "definedName")) {
    if (name.getAttribute("name") === "_xlnm._FilterDatabase") name.textContent = `'KDM Miniatures'!$A$1:$AG$${worksheets[0].last}`;
  }
  const miniatures = documents[0];
  const header = miniatures.rows.get(1);
  const body = miniatures.rows.get(miniatureLayout.firstProductRow);
  if (!header || !body) throw new Error("The KDM Miniatures template has no styled header or product row.");
  const simulatorSheet = addSimulatorSheet(workbook, styles, miniatures.document, header, body, simulator);
  archive["xl/workbook.xml"] = strToU8(serializeXml(workbook));
  const checkboxStyle = checkboxStyles(styles);
  for (const { path, document, rows } of [...worksheets, simulatorSheet]) {
    archive[path] = strToU8(serializeWorksheet(document, rows, checkboxStyle));
  }
  archive["xl/styles.xml"] = strToU8(serializeXml(styles));
  registerParts(archive, [simulatorSheet.part, addCheckboxProperties(archive)]);
  return zipSync(archive, { level: 6 });
}
