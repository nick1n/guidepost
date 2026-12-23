import { asset } from "$app/paths";
import { cards, byId } from "../cards.ts";
import { row18, packBoxes } from "./sheet-layout.ts";

type TrackerData = {
  name: string;
  notes: Record<string, string>;
  active: string[];
  included: string[];
  discovered: Record<string, string>;
  pickaxe: boolean;
  survivor: string;
  resources: string[];
  promos: string[];
};

const eventColumns = [63, 609, 1155, 1701, 2249];
const eventY = (row: number) => 989 + (row % 50) * 45;

// Each entry follows the printed checkbox order, including blank boxes.
const eventRows: Record<number, string> = {
  1: "01 01A 01B",
  2: "02 02A 02B 02C",
  3: "03 03A 03B",
  4: "04 04A 04B",
  5: "05 05A 05B 05C",
  6: "06 06A",
  7: "07 07A 07B",
  9: "09 09A 09B",
  12: "12 12A 200",
  14: "14 14A 14B",
  15: "15 15A 15B",
  16: "16 16A 000",
  17: "17 17A",
  18: row18.map(({ id }) => id).join(" "),
  19: "19 19B 19A",
  20: "20 20A pickaxe 20B",
  21: "21 21A 21B",
  22: "22 22A",
  23: "23 23A 23B",
  24: "24 24A 24B",
  27: "27 27B 27C 27A",
  28: "28 28A 28B",
  32: "32 32A 32B 101/madness 000",
  34: "34 34A 154",
  35: "35 35A 35B 35C",
  36: "36 36A",
  37: "37/path 37/trail 37/unknown",
  38: "38 38/ce",
  39: "39 39A 39B",
  40: "40 40A 40B",
  41: "41 41A 41B",
  43: "43 43A 43B",
  44: "44 44A 44B",
  45: "45 45A 45B",
  46: "46 46A 46B",
  47: "47 47A 47B",
  48: "48 48A 48B",
  49: "49 49A 49B",
  50: "50 50A 50B",
  54: "54 54A 54B",
  55: "55 55A 131",
  56: "56 56A 56B",
  60: "60 60A 60B",
  61: "61 61A 61B 61C",
  62: "62 62A 114",
  64: "64 64A 64B",
  66: "66 66A 66B",
  69: "69 69A 101/destiny",
  70: "70 70A labyrinth/unknown labyrinth/path labyrinth/trail",
  76: "76 76A 000",
  78: "78 78A 137",
  79: "79 79A 79B",
  80: "80 80A 80B 139",
  82: "82 82A 82B",
  84: "84 84A",
  85: "85 85A",
  86: "86 86A 86B",
  87: "87 87A 87B",
  89: "89 89A 89B",
  90: "90 90A 90B 90C 134",
  91: "91 91A 91B",
  93: "93 93A 93B 93C 93D",
  95: "95 95A 95B",
};

// A promo without a separate printed box uses its numbered event's box.
const promoRows = new Map(
  cards.flatMap((card) => {
    if (!card.replaces || eventRows[Number(card.replaces)]?.split(" ").includes(card.id)) return [];
    return [[card.replaces, card.id] as const];
  }),
);
function mark(ctx: CanvasRenderingContext2D, x: number, y: number, active: boolean) {
  ctx.beginPath();
  if (active) {
    ctx.moveTo(x - 8, y);
    ctx.lineTo(x - 2, y + 7);
    ctx.lineTo(x + 9, y - 8);
    ctx.stroke();
  } else {
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function write(ctx: CanvasRenderingContext2D, label: string, x: number, y: number, width: number, size = 28) {
  if (!label) return;
  ctx.font = size + "px sans-serif";
  ctx.fillText(label, x, y, width);
}

function drawCheckbox(ctx: CanvasRenderingContext2D, x: number, y: number, checked: boolean) {
  ctx.save();
  ctx.lineWidth = 2;
  ctx.strokeRect(x - 13, y - 13, 26, 26);
  ctx.restore();
  if (checked) mark(ctx, x, y, true);
}

function drawFields(ctx: CanvasRenderingContext2D, page: number, data: TrackerData) {
  const active = new Set(data.active);
  const included = new Set(data.included);
  const boxes = new Set<string>();
  const first = page === 1 ? 1 : 51;
  ctx.fillStyle = ctx.strokeStyle = "#141414";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.textBaseline = "middle";

  for (let event = first; event < first + 50; event++) {
    const y = eventY(event - 1);
    const codes = (eventRows[event] ?? String(event).padStart(2, "0")).split(" ");
    codes.forEach((code, col) => {
      const alias = promoRows.get(code);
      const aliases = alias ? [code, alias] : [code];
      aliases.forEach((id) => boxes.add(id));
      let x = event === 18 ? row18[col].x : eventColumns[col];
      if (event === 32 && col === 4) x = 2214;
      if ((event === 90 || event === 93) && col === 4) x = 2124;

      if (code === "19A") {
        drawCheckbox(ctx, x, y, false);
        write(ctx, "19A | Exhalation of Darkness", x + 22, y, 530);
      }
      if (aliases.some((id) => active.has(id)) || (code === "pickaxe" && data.pickaxe)) mark(ctx, x, y, true);
      else if (aliases.some((id) => Object.hasOwn(data.discovered, id))) mark(ctx, x, y, false);
    });
  }

  const discoveries = Object.entries(data.discovered);
  const discoveryLabel = ([code, track]: [string, string]) => code + "  " + (track || "Discovered");

  if (page === 1) {
    write(ctx, data.name, 400, 157, 695, 40);
    write(ctx, "27A | Man-Stealers", 1723, eventY(26), 745);
    write(ctx, data.survivor, 1368, eventY(49), 308);
    if (data.notes["06A"]) write(ctx, "Disorder: " + data.notes["06A"], 1155, eventY(5), 1300);
    if (data.notes["19A"]) write(ctx, "Gear: " + data.notes["19A"], 1715, eventY(18), 750);
    const notes = discoveries.filter(([code]) => boxes.has(code) && code !== "000");
    const emptyRows = [1, 3, 4, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
    notes.forEach((entry, index) => write(ctx, discoveryLabel(entry), 1715, eventY(emptyRows[index] - 1), 785));
    return boxes;
  }

  for (const { id, x, y } of packBoxes) {
    if (byId.get(id)?.pack === 5) boxes.add(id);
    if (included.has(id)) mark(ctx, x, y, true);
  }
  write(ctx, data.resources.join(", "), 1985, eventY(85), 520);
  const promos = data.promos.length ? data.promos : ["None"];
  promos.forEach((promo, i) => write(ctx, promo, 1140, 739 + i * 32, 655, 26));
  return boxes;
}

async function loadTemplate(page: 1 | 2) {
  const image = new Image();
  image.src = page === 1 ? asset("kdm/tracks-sheets/page-1.png") : asset("kdm/tracks-sheets/page-2.png");
  await image.decode();

  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Could not render tracker sheet");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0);
  return ctx;
}

async function encodePage(ctx: CanvasRenderingContext2D) {
  const { width, height } = ctx.canvas;
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const rgb = new Uint8Array(width * height * 3);
  for (let source = 0, target = 0; source < rgba.length; source += 4) {
    rgb[target++] = rgba[source];
    rgb[target++] = rgba[source + 1];
    rgb[target++] = rgba[source + 2];
  }
  const deflated = new Blob([rgb]).stream().pipeThrough(new CompressionStream("deflate"));
  return { width, height, bytes: new Uint8Array(await new Response(deflated).arrayBuffer()) };
}

function makePdf(pages: Awaited<ReturnType<typeof encodePage>>[]) {
  const parts: BlobPart[] = [];
  const offsets = [0];
  let length = 0;

  function append(part: string | Uint8Array<ArrayBuffer>) {
    parts.push(part);
    // PDF syntax is ASCII, so string length equals the resulting byte count.
    length += part.length;
  }

  function object(contents: string, stream?: Uint8Array<ArrayBuffer>) {
    offsets.push(length);
    append(offsets.length - 1 + " 0 obj\n" + contents);
    if (stream) {
      append("\nstream\n");
      append(stream);
      append("\nendstream");
    }
    append("\nendobj\n");
  }

  append("%PDF-1.4\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>");
  pages.forEach(({ width, height, bytes }, index) => {
    const page = 3 + index * 3;
    object(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Sheet " +
        (page + 1) +
        " 0 R >> >> /Contents " +
        (page + 2) +
        " 0 R >>",
    );
    object(
      "<< /Type /XObject /Subtype /Image /Width " +
        width +
        " /Height " +
        height +
        " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length " +
        bytes.length +
        " >>",
      bytes,
    );
    const drawing = "q\n594 0 0 768.706 9 11.647 cm\n/Sheet Do\nQ";
    object("<< /Length " + drawing.length + " >>", new TextEncoder().encode(drawing));
  });

  const xref = length;
  append("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
  offsets.slice(1).forEach((offset) => append(String(offset).padStart(10, "0") + " 00000 n \n"));
  append("trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
  return new Blob(parts, { type: "application/pdf" });
}

export async function exportSheets(data: TrackerData): Promise<void> {
  const first = await loadTemplate(1);
  const firstBoxes = drawFields(first, 1, data);
  const firstPage = await encodePage(first);
  first.canvas.width = 0;

  const second = await loadTemplate(2);
  const secondBoxes = drawFields(second, 2, data);
  const notes = Object.entries(data.discovered)
    .filter(([code]) => !firstBoxes.has(code) || code === "000")
    .map(([code, track]) => code + "  " + (track || "Discovered"));
  const unboxed = data.active.filter((code) => !firstBoxes.has(code) && !secondBoxes.has(code));
  if (unboxed.length) notes.unshift("Additional active events: " + unboxed.join(", "));
  notes.slice(0, 7).forEach((note, index) => write(second, note, 1840, 739 + index * 32, 665, 26));
  // The right edge of these event rows has no printed fields.
  const noteRows = [51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 62, 63, 64, 65, 66, 67, 68, 69, 71, 72, 73, 74];
  notes.slice(7, 7 + noteRows.length).forEach((note, index) => write(second, note, 1960, eventY(noteRows[index] - 1), 550));
  const secondPage = await encodePage(second);
  second.canvas.width = 0;

  const url = URL.createObjectURL(makePdf([firstPage, secondPage]));
  const download = document.createElement("a");
  download.href = url;
  const name = data.name
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "_")
    .slice(0, 100);
  download.download = (name || "Settlement") + " - Hunt Event Tracker.pdf";
  document.body.append(download);
  try {
    download.click();
  } finally {
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
