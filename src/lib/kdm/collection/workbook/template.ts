import { normalizeWhitespace } from "#lib/helpers.ts";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { Element } from "@xmldom/xmldom";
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
import {
  cloneRow,
  columnIndex,
  elements,
  parseXml,
  renumberRow,
  serializeXml,
  setCell,
  spreadsheetNamespace,
  templateStyle,
} from "./xml.ts";
import { addCheckboxes } from "./checkboxes.ts";
import { workbookProducts } from "./products.ts";
import { addSimulatorSheet } from "./simulator.ts";
import { miniatureLayout, templateLayout } from "./template-layout.ts";

const checked = (entry: TemplateEntry) =>
  !(entry.sharedWith && entry.state.missing) && (entry.state.owned === true || (entry.supplied === true && entry.state.missing !== true));
const materialColumns = `[${miniatureLayout.ownedMaterials}${miniatureLayout.wishedMaterials}]`;
const materialValidationRange = new RegExp(`^${materialColumns}${miniatureLayout.firstProductRow}:${materialColumns}\\d+$`, "u");

export function templateBytes() {
  const base64 = templateUrl.slice(templateUrl.indexOf(",") + 1);
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

function cellValue(row: Element, column: string, shared: string[]) {
  const cell = elements(row, "c").find((cell) => cell.getAttribute("r") === `${column}${row.getAttribute("r")}`);
  if (!cell) return null;
  const value = elements(cell, "v")[0]?.textContent ?? "";
  if (cell.getAttribute("t") === "s") return shared[Number(value)] ?? "";
  if (cell.getAttribute("t") === "inlineStr")
    return elements(cell, "t")
      .map((node) => node.textContent)
      .join("");
  if (cell.getAttribute("t") === "b") return value === "1";
  return value === "" ? null : Number(value);
}

function formatWorkbookStyles(archive: Record<string, Uint8Array>, header: Element, body: Element, shared: string[]) {
  const styles = parseXml(strFromU8(archive["xl/styles.xml"]));
  // The template mixes Arial and condensed Silverado within the same columns.
  for (const name of elements(elements(styles, "fonts")[0], "name")) name.setAttribute("val", "Arial");

  const formats = elements(styles, "cellXfs")[0];
  const originals = elements(formats, "xf");
  const fonts = elements(elements(styles, "fonts")[0], "font");
  const boldFont = originals[Number(templateStyle(header, miniatureLayout.material))].getAttribute("fontId")!;
  const variants = new Map<string, string>();
  // Leave room for the rotated White Box label above Excel's filter button.
  header.setAttribute("ht", "63");
  for (const cell of elements(header, "c")) {
    const column = cell.getAttribute("r")!.slice(0, -1);
    const value = cellValue(header, column, shared);
    if (typeof value !== "string") continue;
    const vertical = /^[C-GM-Z]$/u.test(column);
    let label = normalizeWhitespace(value);
    if (column === "C" || column === "D") label = label.replace(/ card$/u, "");
    if (column === "F") label = "Release";
    if (column === "G") label = "Year";
    if (column === "S") label = "Painter's";
    if (column === miniatureLayout.material) label = "Materials\nReleased";
    if (column === "AC") label = "Gameplay\nContent";
    // A rotated label starts at the bottom, where Excel draws the dropdown.
    setCell(header, column, vertical ? "     " + label : label);
    const source = Number(cell.getAttribute("s"));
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
    cell.setAttribute("s", style);
  }
  formats.setAttribute("count", String(originals.length + variants.size));
  archive["xl/styles.xml"] = strToU8(serializeXml(styles));
}

export function writeTemplate(input: readonly CollectionWorkbookRow[], mapping: WorkbookMap, items: readonly CatalogEntry[]) {
  const archive = unzipSync(templateBytes());
  const shared = elements(parseXml(strFromU8(archive["xl/sharedStrings.xml"])), "si").map((node) =>
    elements(node, "t")
      .map((text) => text.textContent)
      .join(""),
  );
  const byId = new Map(items.map((item) => [item.id, item]));
  const products = workbookProducts(items, mapping);
  const documents = sheets.map((name, index) => {
    const path = `xl/worksheets/sheet${index + 1}.xml`;
    const document = parseXml(strFromU8(archive[path]));
    const data = elements(document, "sheetData")[0];
    const rows = new Map(elements(document, "row").map((row) => [Number(row.getAttribute("r")), row]));
    return { name, path, document, data, rows, layout: templateLayout(name) };
  });
  const { plans, simulator } = products.planRows(
    input,
    documents.map(({ name, rows, layout }) => ({
      name,
      rows: [...rows].map(([number, row]) => ({
        row: number,
        name: normalizeWhitespace(String(cellValue(row, layout.name, shared) ?? "")),
        material: cellValue(row, miniatureLayout.material, shared),
      })),
    })),
  );
  const lastRows = new Map<string, number>();
  for (const [index, { name, path, document, data, rows, layout }] of documents.entries()) {
    const plan = plans[index];
    const miniature = layout.kind === "miniatures";
    const first = rows.get(layout.firstProductRow);
    if (!first) throw new Error(`The ${name} template has no styled product row.`);
    const helpers = new Map<number, Element[]>();
    const removed = plan.removed;
    if (miniature) {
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
        const cells: Element[] = [];
        for (const cell of elements(row, "c")) {
          const column = (cell.getAttribute("r") ?? "").replace(/\d+/gu, "");
          if (column === "AF") row.removeChild(cell);
          else if (column === "AG") cell.setAttribute("r", `AF${number}`);
          else if (column === "AH") cell.setAttribute("r", `AG${number}`);
          else if (number !== 1 && columnIndex(column) > 34 && column !== metadataColumn) cells.push(cell);
        }
        helpers.set(number, cells);
        for (const cell of cells) row.removeChild(cell);
      }
    }
    const shirts = name === "Shirt Catalog";
    const shirtYears = new Map<Element, number>();
    const preorders = new Map<Element, string>();
    const finish = (row: Element, entries: TemplateEntry[]) => {
      let name = normalizeWhitespace(String(cellValue(row, layout.name, shared) ?? ""));
      if (shirts) {
        const primary = entries[0];
        const item = byId.get(primary.contentId);
        const edition = item && reviewEditions(item).find((edition) => edition.id === primary.editionId);
        const release = edition?.releaseDate ?? edition?.releaseWindow ?? item?.releaseDate ?? item?.releaseWindow;
        const year = release?.match(/\b\d{4}\b/u)?.[0];
        if (year) shirtYears.set(row, Number(year));
        name = name.replace(/ \(\d{4}\)$/u, "");
        if (year) name += ` (${year})`;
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
        put(layout.ownedMaterials, [...new Set(entries.filter(checked).map((entry) => entry.material || entry.label))].join(", ") || null);
        put(
          layout.wishedMaterials,
          [...new Set(entries.filter((entry) => entry.state.wished).map((entry) => entry.material || entry.label))].join(", ") || null,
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
          const existing = elements(row, "c").find((cell) => cell.getAttribute("r") === `${column}${row.getAttribute("r")}`);
          if (existing?.getAttribute("t") === "b" || entries.some((entry) => entry.column === column))
            put(
              column,
              entries.some((entry) => entry.column === column && checked(entry)),
            );
        }
      }
      setCell(row, metadataColumn, JSON.stringify({ name, entries, baseline } satisfies Metadata));
    };
    for (const number of removed) data.removeChild(rows.get(number)!);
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
      const row = cloneRow(first, ++last);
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
      data.appendChild(row);
    }
    if (miniature) {
      const products = elements(data, "row").filter((row) => Number(row.getAttribute("r")) >= layout.firstProductRow);
      // The hidden dropdown source lists stay at their original addresses while the visible table moves.
      const release = (row: Element) => {
        const date = cellValue(row, "F", shared);
        return typeof date === "number" ? date : -Infinity;
      };
      products.sort((a, b) => {
        const aWindow = preorders.get(a);
        const bWindow = preorders.get(b);
        if (aWindow && bWindow) return aWindow.localeCompare(bWindow);
        if (aWindow || bWindow) return aWindow ? 1 : -1;
        const first = release(a);
        const second = release(b);
        return first === second ? 0 : first > second ? -1 : 1;
      });
      const moved = new Map<number, number>();
      for (const [index, row] of products.entries()) {
        const number = index + layout.firstProductRow;
        moved.set(Number(row.getAttribute("r")), number);
        data.removeChild(row);
        renumberRow(row, number);
        const metadata = elements(row, "c").find((cell) => cell.getAttribute("r") === `${metadataColumn}${number}`);
        for (const cell of helpers.get(number) ?? []) row.insertBefore(cell, metadata ?? null);
        data.appendChild(row);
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
      last = products.length + layout.firstProductRow - 1;
    } else {
      const accessories = elements(data, "row")
        .filter((row) => Number(row.getAttribute("r")) >= layout.firstProductRow)
        .map((row) => ({
          row,
          label: String(cellValue(row, layout.name, shared) ?? ""),
          year: shirtYears.get(row) ?? 0,
        }));
      // Keep the template's blank border and spacer rows below the combined list.
      accessories.sort((a, b) => Number(!a.label) - Number(!b.label) || a.year - b.year || a.label.localeCompare(b.label, "en"));
      last = layout.firstProductRow - 1;
      for (const { row } of accessories) {
        data.removeChild(row);
        renumberRow(row, ++last);
        data.appendChild(row);
      }
    }
    const header = rows.get(1);
    if (header && miniature) formatWorkbookStyles(archive, header, first, shared);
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
    archive[path] = strToU8(serializeXml(document));
    lastRows.set(name, last);
  }
  const workbook = parseXml(strFromU8(archive["xl/workbook.xml"]));
  for (const name of elements(workbook, "definedName")) {
    if (name.getAttribute("name") === "_xlnm._FilterDatabase")
      name.textContent = `'KDM Miniatures'!$A$1:$AG$${lastRows.get("KDM Miniatures")}`;
  }
  const miniatures = documents[0];
  const header = miniatures.rows.get(1);
  const body = miniatures.rows.get(miniatureLayout.firstProductRow);
  if (!header || !body) throw new Error("The KDM Miniatures template has no styled header or product row.");
  const simulatorPath = addSimulatorSheet(archive, workbook, miniatures.document, header, body, simulator);
  archive["xl/workbook.xml"] = strToU8(serializeXml(workbook));
  addCheckboxes(archive, [...documents.map(({ path }) => path), simulatorPath]);
  return zipSync(archive, { level: 6 });
}
