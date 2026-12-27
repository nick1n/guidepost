import { strFromU8, unzipSync } from "fflate";
import type { Sheet, CellValue } from "read-excel-file/universal";
import { sheets, simulatorSheet, templateMarker, metadataColumn } from "#lib/types/workbook.ts";

// Only handle the XML dialect emitted by Guidepost. Other spreadsheet writers,
// moved columns and formulas go through the general XLSX reader.
function decode(value: string) {
  if (!value.includes("&")) return value;
  if (/&(?!(?:amp|lt|gt|quot|apos);)/u.test(value)) throw new Error("Unsupported XML entity");
  return value.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&apos;", "'").replaceAll("&amp;", "&");
}

function table(xml: string, shared: string[], index: number) {
  const start = xml.indexOf("<sheetData>");
  const end = xml.indexOf("</sheetData>");
  if (start < 0 || end < start || xml.includes("<f>")) return;
  const data: Sheet["data"] = [];
  const row = /<row r="(\d+)"[^>]*>/y;
  const cell =
    /<c r="([A-Z]+)(\d+)"((?: [st]="[^"]*")*)(?:\/>|><v>([^<]*)<\/v><\/c>|><is><t\/><\/is><\/c>|><is><t(?: xml:space="preserve")?>([^<]*)<\/t><\/is><\/c>)/y;
  // Skip classification, pricing and helper cells without allocating a match per cell.
  const ignored =
    /<c r="(?:[C-GP-Z]|A[A-Y])\d+"(?: [st]="[^"]*")*(?:\/>|><v>[^<]*<\/v><\/c>|><is><t(?: xml:space="preserve")?>[^<]*<\/t><\/is><\/c>)/y;
  const empty = /<c r="[A-Z]+\d+"(?: [st]="[^"]*")*\/>/y;
  let cursor = start + "<sheetData>".length;
  while (cursor < end) {
    row.lastIndex = cursor;
    const header = row.exec(xml);
    if (!header || Number(header[1]) !== data.length + 1) return;
    cursor = row.lastIndex;
    const values = Array<CellValue | null>(52).fill(null);
    if (data.length > 10000) return;
    if (header[0].endsWith("/>")) {
      data.push(values);
      continue;
    }
    while (!xml.startsWith("</row>", cursor)) {
      if (index === 0 && data.length) {
        ignored.lastIndex = cursor;
        if (ignored.test(xml)) {
          cursor = ignored.lastIndex;
          continue;
        }
      }
      empty.lastIndex = cursor;
      if (empty.test(xml)) {
        cursor = empty.lastIndex;
        continue;
      }
      cell.lastIndex = cursor;
      const match = cell.exec(xml);
      if (!match || match[2] !== header[1]) return;
      cursor = cell.lastIndex;
      const [, column, , attributes, raw, inline] = match;
      if (raw === undefined && inline === undefined) continue;
      const position = column === metadataColumn ? 51 : column.charCodeAt(0) - 65;
      if (position !== 51 && (column.length !== 1 || position > (index === 0 ? 14 : 2))) continue;
      if (inline !== undefined) values[position] = decode(inline);
      else if (attributes.includes('t="s"')) {
        const value = shared[Number(raw)];
        if (value === undefined) return;
        values[position] = value;
      } else if (attributes.includes('t="b"')) {
        if (raw !== "1" && raw !== "0") return;
        values[position] = raw === "1";
      } else if (!attributes.includes(" t=") && raw && Number.isFinite(Number(raw))) values[position] = Number(raw);
      else return;
    }
    data.push(values);
    cursor += 6;
  }
  while (data.at(-1)?.every((value) => value === null)) data.pop();
  if (data[0]?.[51] !== templateMarker) return;
  const nameColumn = index === 1 || index === 2 ? 2 : 1;
  if (data[nameColumn === 2 ? 1 : 0]?.[nameColumn] !== ["Model", "Shirts", "Death Dice", "Product"][index]) return;
  if (
    index === 0 &&
    !["Owned", "Model", "Materials Released", "In Collection", "Want", "Copy #", "FR #", "First Run", "Encore", "General"].every(
      (label, i) =>
        String(data[0][i < 2 ? i : i + 5])
          .trim()
          .replace(/\s+/gu, " ") === label,
    )
  )
    return;
  if (index === 3 && (data[0][0] !== "Owned" || data[0][2] !== "Wanted")) return;
  if (nameColumn === 2 && data[1][1] !== "Owned") return;
  return data;
}

export function readExport(bytes: ArrayBuffer): Sheet[] | undefined {
  try {
    const input = new Uint8Array(bytes);
    const meta = unzipSync(input, { filter: ({ name, originalSize }) => name === "xl/workbook.xml" && originalSize < 65536 });
    if (!meta["xl/workbook.xml"]) return;
    const manifest = strFromU8(meta["xl/workbook.xml"]);
    if (!manifest.includes("guidepostSimulator")) return;

    const names = [...sheets, simulatorSheet];
    const tabs = [...manifest.matchAll(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/gu)];
    if (
      tabs.length !== names.length ||
      tabs.some((tab, i) => tab[1] !== names[i] || tab[2] !== ["rId5", "rId6", "rId7", "guidepostSimulator"][i])
    )
      return;
    const files = unzipSync(input, {
      filter: ({ name, originalSize }) => originalSize < 4000000 && /^xl\/(?:sharedStrings|worksheets\/sheet[1-4])\.xml$/u.test(name),
    });
    const shared = Array.from(strFromU8(files["xl/sharedStrings.xml"]).matchAll(/<si>(.*?)<\/si>/gsu), ([, item]) =>
      decode(item.replace(/<[^>]*>/gu, "")),
    );
    const workbook: Sheet[] = [];
    for (const [index, sheet] of names.entries()) {
      const data = table(strFromU8(files["xl/worksheets/sheet" + (index + 1) + ".xml"]), shared, index);
      if (!data) return;
      workbook.push({ sheet, data });
    }
    return workbook;
  } catch {
    return;
  }
}
