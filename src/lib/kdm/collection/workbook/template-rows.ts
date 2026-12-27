import { parseXml, serializeXml } from "./xml.ts";
import type { Document } from "@xmldom/xmldom";

type Cell = { style?: string; type?: string; value?: string };
export type Row = { height: string; cells: Map<string, Cell> };
export type CellValue = string | number | boolean | null;

const emptySheetData = "<sheetData/>";

// Only read the bundled template here. Its rows use shared strings, booleans and
// numbers. Keep the worksheet envelope in the DOM for namespace-aware edits.
export function templateRows(source: string, columns?: ReadonlySet<string>) {
  const sheetData = /<sheetData>([\s\S]*?)<\/sheetData>/u.exec(source);
  if (!sheetData) throw new Error("Missing worksheet data in the workbook template.");
  const rowXml = sheetData[1];
  const rowPattern = /<row r="(\d+)" ht="([\d.]+)" customHeight="1"(?:\/>|>(.*?)<\/row>)/gsuy;
  const cellPattern = /<c r="([A-Z]+)(\d+)"(?: s="(\d+)")?(?: t="([sb])")?(?:\/>|><v>([^<]*)<\/v><\/c>)/guy;
  const rows = new Map<number, Row>();
  while (rowPattern.lastIndex < rowXml.length) {
    const row = rowPattern.exec(rowXml);
    if (!row) throw new Error("Invalid row in the workbook template.");
    const [, number, height, cellXml = ""] = row;
    const cells = new Map<string, Cell>();
    cellPattern.lastIndex = 0;
    while (cellPattern.lastIndex < cellXml.length) {
      const cell = cellPattern.exec(cellXml);
      if (!cell || cell[2] !== number) throw new Error(`Invalid cell in workbook template row ${number}.`);
      const [, column, , style, type, value] = cell;
      if (!columns || columns.has(column)) cells.set(column, { style, type, value });
    }
    rows.set(Number(number), { height, cells });
  }
  const document = parseXml(source.slice(0, sheetData.index) + emptySheetData + source.slice(sheetData.index + sheetData[0].length));
  return { document, rows };
}

export function cellValue(row: Row, column: string, shared: string[]): CellValue {
  const cell = row.cells.get(column);
  if (cell?.value === undefined) return null;
  if (cell.type === "s") return shared[Number(cell.value)] ?? "";
  if (cell.type === "inlineStr") return cell.value;
  if (cell.type === "b") return cell.value === "1";
  return cell.value === "" ? null : Number(cell.value);
}

export function templateStyle(row: Row, column: string) {
  return row.cells.get(column)?.style ?? "0";
}

export function setCell(row: Row, column: string, value: CellValue) {
  const cell = row.cells.get(column) ?? {};
  cell.type = typeof value === "string" ? "inlineStr" : typeof value === "boolean" ? "b" : undefined;
  cell.value = typeof value === "boolean" ? (value ? "1" : "0") : value?.toString();
  row.cells.set(column, cell);
  return cell;
}

export function cloneRow(source: Row): Row {
  return { height: source.height, cells: new Map([...source.cells].map(([column, { style }]) => [column, { style }])) };
}

const textEntities: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };

export function serializeWorksheet(document: Document, rows: Iterable<[number, Row]>, checkboxStyle: (style?: string) => string) {
  const data = ["<sheetData>"];
  for (const [number, { height, cells }] of rows) {
    let row = `<row r="${number}" ht="${height}" customHeight="1"`;
    if (!cells.size) {
      data.push(row + "/>");
      continue;
    }
    row += ">";
    const ordered = [...cells.keys()].sort((a, b) => a.length - b.length || Number(a > b) - Number(a < b));
    for (const column of ordered) {
      const { style, type, value } = cells.get(column)!;
      const format = type === "b" ? checkboxStyle(style) : style;
      row += `<c r="${column}${number}"${format === undefined ? "" : ` s="${format}"`}${type ? ` t="${type}"` : ""}`;
      if (type === "inlineStr" && value !== undefined) {
        const space = value === value.trim() ? "" : ' xml:space="preserve"';
        row += `><is><t${space}>${value.replace(/[&<>]/gu, (character) => textEntities[character])}</t></is></c>`;
      } else row += value === undefined ? "/>" : `><v>${value}</v></c>`;
    }
    data.push(row + "</row>");
  }
  data.push("</sheetData>");
  const shell = serializeXml(document);
  const start = shell.indexOf(emptySheetData);
  if (start === -1) throw new Error("Missing worksheet data in the workbook template.");
  return shell.slice(0, start) + data.join("") + shell.slice(start + emptySheetData.length);
}
