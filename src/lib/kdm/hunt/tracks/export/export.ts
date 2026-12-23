import { asset } from "$app/paths";
import { cards, byId } from "../cards.ts";
import { eventY, row18, packBoxes, sheetLayout } from "./sheet-layout.ts";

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

const { eventGrid, fields } = sheetLayout;

// A promo without a separate printed box uses its numbered event's box.
const promoRows = new Map(
  cards.flatMap((card) => {
    if (!card.replaces || eventGrid.rows[card.replaces]?.includes(card.id)) return [];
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

function writeEventField(ctx: CanvasRenderingContext2D, label: string, { x, row, width }: { x: number; row: number; width: number }) {
  write(ctx, label, x, eventY(row), width);
}

function drawCheckbox(ctx: CanvasRenderingContext2D, x: number, y: number, checked: boolean) {
  ctx.save();
  ctx.lineWidth = 2;
  ctx.strokeRect(x - 13, y - 13, 26, 26);
  ctx.restore();
  if (checked) mark(ctx, x, y, true);
}

function discoveryLabel([code, track]: [string, string]) {
  return code + "  " + (track || "Discovered");
}

function drawFields(ctx: CanvasRenderingContext2D, page: number, data: TrackerData) {
  const active = new Set(data.active);
  const included = new Set(data.included);
  const boxes = new Set<string>();
  const first = (page - 1) * eventGrid.rowsPerPage + 1;
  ctx.fillStyle = ctx.strokeStyle = "#141414";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.textBaseline = "middle";

  for (let event = first; event < first + eventGrid.rowsPerPage; event++) {
    const y = eventY(event);
    const codes = eventGrid.rows[event] ?? [String(event).padStart(2, "0")];
    codes.forEach((code, col) => {
      const alias = promoRows.get(code);
      const aliases = alias ? [code, alias] : [code];
      aliases.forEach((id) => boxes.add(id));
      const x = event === 18 ? row18[col].x : (eventGrid.columnOverrides[event]?.[col] ?? eventGrid.columns[col]);

      if (code === "19A") {
        drawCheckbox(ctx, x, y, false);
        write(ctx, "19A | Exhalation of Darkness", x + fields.exhalation.offsetX, y, fields.exhalation.width);
      }
      if (aliases.some((id) => active.has(id)) || (code === "pickaxe" && data.pickaxe)) mark(ctx, x, y, true);
      else if (aliases.some((id) => Object.hasOwn(data.discovered, id))) mark(ctx, x, y, false);
    });
  }

  if (page === 1) {
    const { settlement, manStealers, survivor, disorder, gear, firstPageNotes } = fields;
    write(ctx, data.name, settlement.x, settlement.y, settlement.width, settlement.size);
    writeEventField(ctx, "27A | Man-Stealers", manStealers);
    writeEventField(ctx, data.survivor, survivor);
    if (data.notes["06A"]) writeEventField(ctx, "Disorder: " + data.notes["06A"], disorder);
    if (data.notes["19A"]) writeEventField(ctx, "Gear: " + data.notes["19A"], gear);
    const notes = Object.entries(data.discovered).filter(([code]) => boxes.has(code) && code !== "000");
    notes.forEach((entry, index) =>
      write(ctx, discoveryLabel(entry), firstPageNotes.x, eventY(firstPageNotes.rows[index]), firstPageNotes.width),
    );
    return boxes;
  }

  for (const { id, x, y } of packBoxes) {
    if (byId.get(id)?.pack === 5) boxes.add(id);
    if (included.has(id)) mark(ctx, x, y, true);
  }
  writeEventField(ctx, data.resources.join(", "), fields.resources);
  const promos = data.promos.length ? data.promos : ["None"];
  const { x, y, step, width, size } = fields.promos;
  promos.forEach((promo, i) => write(ctx, promo, x, y + i * step, width, size));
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
    .map(discoveryLabel);
  const unboxed = data.active.filter((code) => !firstBoxes.has(code) && !secondBoxes.has(code));
  if (unboxed.length) notes.unshift("Additional active events: " + unboxed.join(", "));
  const { secondPageNotes: topNotes, remainingNotes } = fields;
  notes
    .slice(0, topNotes.count)
    .forEach((note, index) => write(second, note, topNotes.x, topNotes.y + index * topNotes.step, topNotes.width, topNotes.size));
  // The right edge of these event rows has no printed fields.
  notes
    .slice(topNotes.count, topNotes.count + remainingNotes.rows.length)
    .forEach((note, index) => write(second, note, remainingNotes.x, eventY(remainingNotes.rows[index]), remainingNotes.width));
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
