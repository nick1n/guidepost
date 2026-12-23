// Run from the repository root, then run images:optimize on both output files.
import { readFile, writeFile } from "node:fs/promises";
import { openBrowser } from "../test/browser/support/connection.mts";
import { row18, packHeadings, packBoxes, deckColumns } from "../src/lib/kdm/hunt/tracks/export/sheet-layout.ts";

const layout = { row18, packHeadings, packBoxes, deckColumns };
async function render(page: number, source: string, font: string, form: typeof layout) {
  const face = new FontFace("Nimbus", `url(data:font/woff2;base64,${font})`);
  document.fonts.add(await face.load());
  const sheet = new Image();
  sheet.src = "data:image/png;base64," + source;
  await sheet.decode();
  const canvas = document.createElement("canvas");
  canvas.width = sheet.naturalWidth;
  canvas.height = sheet.naturalHeight;
  if (canvas.width !== 2550 || canvas.height !== 3300) throw Error("Unexpected source sheet size");
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(sheet, 0, 0);
  ctx.fillStyle = "white";
  if (page === 1) ctx.fillRect(0, 1732, 2550, 43);
  else ctx.fillRect(0, 101, 2550, 858);
  ctx.fillStyle = ctx.strokeStyle = "#141414";
  ctx.lineWidth = 2;
  function box(x: number, y: number) {
    ctx.strokeRect(x - 13, y - 13, 26, 26);
  }
  function heading(text: string, x: number, y: number, width: number) {
    ctx.font = "bold 31px Nimbus";
    ctx.fillText(text, x, y, width);
    ctx.fillRect(x, y + 5, Math.min(width, ctx.measureText(text).width), 1);
  }
  if (page === 1) {
    ctx.font = "30px Nimbus";
    for (const { id, x, y, title } of form.row18) {
      box(x, y);
      ctx.fillText(id + " | " + title, x + 21, y + 8, 363);
    }
  } else {
    for (const { label, x, width } of form.packHeadings) heading(label, x, 151, width);
    ctx.font = "bold 26px Nimbus";
    for (const { label, x } of form.deckColumns) ctx.fillText(label, x - 13, 201, 320);
    for (const { label, x, y, width } of form.packBoxes) {
      box(x, y);
      ctx.font = x >= 1490 ? "26px Nimbus" : "30px Nimbus";
      ctx.fillText(label, x + 21, y + 9, width);
    }
    heading("Promos", 1140, 707, 580);
    heading("Discoveries and notes", 1840, 707, 650);
    ctx.font = "25px Nimbus";
    ctx.fillText("Event rows: check = active, dot = discovered", 1840, 658, 665);
  }
  return canvas.toDataURL().split(",")[1];
}

const font = await readFile("static/kdm/edit/nimbus-san.woff2", "base64");
const browser = await openBrowser({ name: "tracks-sheets" });
try {
  for (const page of [1, 2]) {
    const source = await readFile(`local-data/Tracks of Death/Hunt Event Tracker _ page ${page}.png`, "base64");
    const result = await browser.send("Runtime.evaluate", {
      expression: `(${render})(...${JSON.stringify([page, source, font, layout])})`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (typeof result.result?.value !== "string") throw Error(JSON.stringify(result.exceptionDetails));
    await writeFile(`static/kdm/tracks-sheets/page-${page}.png`, Buffer.from(result.result.value, "base64"));
  }
} finally {
  await browser.close();
}
