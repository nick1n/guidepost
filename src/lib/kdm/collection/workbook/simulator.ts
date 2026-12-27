import { capitalize, normalizeWhitespace } from "#lib/helpers.ts";
import type { Document, Element } from "@xmldom/xmldom";
import { reviewPrice } from "#lib/catalog-view.ts";
import { editionGameplay } from "#lib/kdm-data.ts";
import { metadataColumn, sheets, simulatorSheet, templateMarker, type Metadata } from "#lib/types/workbook.ts";
import type { workbookProducts } from "./products.ts";
import { miniatureLayout, simulatorLayout } from "./template-layout.ts";
import { elements, parseXml, spreadsheetNamespace } from "./xml.ts";
import { setCell, templateStyle, type CellValue, type Row } from "./template-rows.ts";

const relationshipNamespace = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
// Centered titles need equal clearance on both sides for Excel's filter button.
const centeredHeader = miniatureLayout.ownedMaterials;
const columns = [
  { column: simulatorLayout.owned, title: "Owned", header: centeredHeader, body: miniatureLayout.owned, width: 9.5 },
  { column: simulatorLayout.name, title: "Product", header: miniatureLayout.name, body: miniatureLayout.name, width: 34 },
  { column: simulatorLayout.wished, title: "Wanted", header: centeredHeader, body: miniatureLayout.owned, width: 10 },
  { column: "D", title: "Release date", header: "AE", body: "F", width: 12 },
  { column: "E", title: "Type", header: centeredHeader, body: "AB", width: 8.5 },
  { column: "F", title: "Gameplay", header: centeredHeader, body: "AC", width: 12 },
  { column: "G", title: "MSRP", header: "AE", body: "AE", width: 7.5 },
];

type SimulatorRows = ReturnType<ReturnType<typeof workbookProducts>["planRows"]>["simulator"];

export function addSimulatorSheet(
  workbook: Document,
  styles: Document,
  miniatures: Document,
  header: Row,
  body: Row,
  products: SimulatorRows,
) {
  const filter = `A1:${columns.at(-1)!.column}${products.length + 1}`;
  const document = parseXml(
    `<worksheet xmlns="${spreadsheetNamespace}">
      ${elements(miniatures, "sheetPr")[0]}
      <dimension ref="A1:${metadataColumn}${products.length + 1}"/>
      ${elements(miniatures, "sheetViews")[0]}
      ${elements(miniatures, "sheetFormatPr")[0]}
      <cols>${columns.map(({ width }, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join("")}
        <col min="52" max="52" hidden="1" width="0" customWidth="1"/>
      </cols>
      <sheetData/>
      <autoFilter ref="${filter}"/>
    </worksheet>`,
  );
  const formats = elements(styles, "cellXfs")[0];
  const numberStyle = (style: string, format: string) => {
    const formatsList = elements(formats, "xf");
    const formatted = formatsList[Number(style)].cloneNode(true) as Element;
    formatted.setAttribute("numFmtId", format);
    formats.appendChild(formatted);
    formats.setAttribute("count", String(formatsList.length + 1));
    return String(formatsList.length);
  };
  const headerStyles = columns.map(({ header: column }) => templateStyle(header, column));
  const bodyStyles = columns.map(({ column, body: source }) => {
    const style = templateStyle(body, source);
    if (column === "D") return numberStyle(style, "14");
    if (column === "G") return numberStyle(style, "4");
    return style;
  });
  const rows = new Map<number, Row>();
  const appendRow = (number: number, styles: string[], values: CellValue[], metadata: string) => {
    const row: Row = { height: number === 1 ? "16.5" : body.height, cells: new Map() };
    for (const [index, { column }] of columns.entries()) setCell(row, column, values[index]).style = styles[index];
    setCell(row, metadataColumn, metadata);
    rows.set(number, row);
  };
  appendRow(
    1,
    headerStyles,
    columns.map(({ title }) => title),
    templateMarker,
  );
  const ordered = products.toSorted(
    (a, b) =>
      (b.edition.releaseDate ?? b.edition.releaseWindow ?? "").localeCompare(a.edition.releaseDate ?? a.edition.releaseWindow ?? "") ||
      a.name.localeCompare(b.name, "en"),
  );
  for (const [index, { item, edition, name, entry }] of ordered.entries()) {
    const owned = entry.state.owned === true;
    const wanted = entry.state.wished === true;
    const date = edition.releaseDate ? Date.parse(`${edition.releaseDate}T00:00:00Z`) / 86400000 + 25569 : (edition.releaseWindow ?? null);
    const kind = item.kind ?? "bundle";
    const type = kind === "simulator" ? "Access key" : capitalize(kind).replaceAll("-", " ");
    const price = reviewPrice(item, edition);
    const values = [
      owned,
      name,
      wanted,
      date,
      type,
      editionGameplay(item, edition) ? "Gameplay" : null,
      price === undefined ? null : price / 100,
    ];
    const metadata = {
      name: normalizeWhitespace(name),
      entries: [entry],
      baseline: { [simulatorLayout.owned]: owned, [simulatorLayout.wished]: wanted },
    } satisfies Metadata;
    appendRow(index + simulatorLayout.firstProductRow, bodyStyles, values, JSON.stringify(metadata));
  }

  const number = sheets.length + 1;
  const target = `worksheets/sheet${number}.xml`;
  const relationshipId = "guidepostSimulator";
  const sheet = workbook.createElementNS(spreadsheetNamespace, "sheet");
  sheet.setAttribute("name", simulatorSheet);
  sheet.setAttribute("sheetId", String(number));
  sheet.setAttributeNS(relationshipNamespace, "r:id", relationshipId);
  elements(workbook, "sheets")[0].appendChild(sheet);

  return {
    document,
    rows,
    path: `xl/${target}`,
    part: {
      id: relationshipId,
      target,
      type: `${relationshipNamespace}/worksheet`,
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml",
    },
  };
}
