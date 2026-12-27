import { strict as assert } from "node:assert";
import { mkdir, readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import ExcelJS from "exceljs";
import { runBrowser } from "../support/harness.mts";
import { setTimeout } from "node:timers/promises";
import { decodeWorkbookMap, templateMarker, type WorkbookTarget } from "#lib/types/workbook.ts";
import mappingJson from "#static/kdm/catalog/workbook-map.json" with { type: "json" };

type Identity = Pick<WorkbookTarget, "contentId" | "editionId">;
const identity = ({ contentId, editionId }: Identity) => JSON.stringify([contentId, editionId]);

const directory = resolve("temp/browser-verification/workbook");
await mkdir(directory, { recursive: true });
const exportPath = resolve(directory, "KDM Collection Sheets.xlsx");
await rm(exportPath, { force: true });
const mapping = decodeWorkbookMap(mappingJson);
const fixtures = [
  { contentId: "indomitable-survivor-dashing-reaper-paleun", editionId: "box" },
  { contentId: "pinup-easter-twilight-knight", editionId: "resin" },
].map((selected) => {
  const rows = mapping.rows.filter((row) => row.sheet === "KDM Miniatures" && row.primary.contentId === selected.contentId);
  assert.equal(rows.length, 1, `Fixture needs one reviewed row for ${selected.contentId}`);
  const row = rows[0];
  const releases = row.releaseEditions?.O ?? [];
  const target = releases.find((target) => identity(target) === identity(selected));
  assert.ok(target, `Fixture needs a reviewed O release for ${identity(selected)}`);
  return { row, target, alternatives: releases.length };
});
assert.equal(fixtures[0].alternatives, 1, "The first fixture must import without an edition choice");
assert.ok(fixtures[1].alternatives > 1, "The second fixture must require an edition choice");
const expectedImports = new Map<string, Identity>();
for (const { row, target } of fixtures) {
  for (const entry of [target, ...(row.ownershipScope === "source-row" ? (row.related ?? []) : [])]) {
    expectedImports.set(identity(entry), entry);
  }
}
const core = { contentId: "core", editionId: "1-6" };
const expectedSaved = new Map([...expectedImports, [identity(core), core]]);
const workbook = new ExcelJS.Workbook();
const sheet = workbook.addWorksheet("KDM Miniatures");
sheet.getCell("B1").value = "Model";
for (const { row } of fixtures) {
  sheet.getCell(`B${row.row}`).value = row.name;
  sheet.getCell(`O${row.row}`).value = true;
}
sheet.getCell("A2").value = "maybe";
sheet.getCell("K2").value = 1.5;
sheet.getCell("B900").value = "Unknown miniature";
sheet.getCell("A900").value = true;
const source = resolve(directory, "import.xlsx");
await workbook.xlsx.writeFile(source);

const wishlist = new ExcelJS.Workbook();
const wishlistSheet = wishlist.addWorksheet("KDM Miniatures");
const coreName = "Kingdom Death: Monster";
wishlistSheet.getCell("AZ1").value = templateMarker;
wishlistSheet.getCell("B2").value = coreName;
wishlistSheet.getCell("J2").value = "Plastic";
wishlistSheet.getCell("AZ2").value = JSON.stringify({
  name: coreName,
  entries: [{ ...core, label: "1.6", material: "Plastic", state: {} }],
  baseline: {},
});
const wishlistSource = resolve(directory, "wishlist.xlsx");
await wishlist.xlsx.writeFile(wishlistSource);
wishlistSheet.getCell("A2").value = true;
const ownedAndWanted = resolve(directory, "owned-and-wanted.xlsx");
await wishlist.xlsx.writeFile(ownedAndWanted);
wishlistSheet.getCell("AZ2").value = JSON.stringify({
  name: coreName,
  entries: [{ ...core, editionId: "unknown-edition", label: "Earlier edition", material: "Plastic", state: {} }],
  baseline: {},
});
const unavailable = resolve(directory, "unavailable.xlsx");
await wishlist.xlsx.writeFile(unavailable);

async function downloadedFile(path: string) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const bytes = await readFile(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (bytes) return bytes;
    await setTimeout(50);
  }
  throw new Error(`Spreadsheet download did not complete: ${path}`);
}

await runBrowser(
  { name: "workbook", diagnostics: "document.querySelector('dialog[data-swipe-ignore]')?.innerText" },
  async ({ base, send, evaluate, waitFor, activate, assert, saveScreenshot, viewport, key, menuButton: button, activateMenuButton }) => {
    await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: directory });
    await viewport(1280);
    await send("Page.setInterceptFileChooserDialog", { enabled: true });
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await send("Page.navigate", { url: new URL("/kdm/collection/", base).href });
    await waitFor("document.querySelector('article input[type=checkbox]:not(:disabled)')");
    await activate("Have Kingdom Death: Monster, 1.6");
    await waitFor("document.querySelector('[aria-label=\"Remove ownership of Kingdom Death: Monster, 1.6\"]')?.checked");
    await activate("Open menu");
    await waitFor(`${button("Import spreadsheet")} && !${button("Import spreadsheet")}.disabled`);
    await saveScreenshot("desktop.png");
    const upload = async (path: string, label = "Import spreadsheet") => {
      await activateMenuButton(label);
      const document = await send("DOM.getDocument");
      const input = await send("DOM.querySelector", {
        nodeId: document.root.nodeId,
        selector: "dialog[data-swipe-ignore] input[type=file]",
      });
      await send("DOM.setFileInputFiles", { nodeId: input.nodeId, files: [path] });
    };
    const closeMenu = async () => {
      await key("Escape");
      await waitFor("!document.querySelector('dialog[data-swipe-ignore]').open");
    };
    const review = "document.querySelector('section[aria-label=\"Review spreadsheet import\"]')";
    const haveCore = "document.querySelector('[aria-label=\"Have Kingdom Death: Monster, 1.6\"]')";
    const wishlistChange = `${review}?.querySelector('li')?.textContent`;
    await upload(unavailable);
    await waitFor(`${review}?.textContent.includes("No collection changes to import")`);
    assert(
      await evaluate(
        `${review}.textContent.includes('KDM Miniatures, row 2 (Kingdom Death: Monster)') && !${review}.textContent.includes('unknown-edition')`,
      ),
      "Skipped editions identify the source row and product without internal keys",
    );
    await upload(wishlistSource, "Choose spreadsheet");
    await waitFor(`${wishlistChange}?.endsWith(': not wanted')`);
    await closeMenu();
    await activate("Remove ownership of Kingdom Death: Monster, 1.6");
    await waitFor(`${haveCore} && !${haveCore}.disabled`);
    await activate("Open menu");
    await activateMenuButton("Import spreadsheet");
    assert(await evaluate(`${wishlistChange}?.endsWith(': wanted')`), "Reopened spreadsheet review uses current local ownership");
    await activateMenuButton("Cancel");
    await upload(ownedAndWanted);
    await waitFor(`${wishlistChange}?.includes(': owned, not wanted')`);
    assert(await evaluate(`!${review}.querySelector('[role=alert]')`), "A row marked owned and wanted previews as owned without an error");
    await activateMenuButton("Import 1 edition");
    await waitFor("document.querySelector('dialog[data-swipe-ignore]').textContent.includes('Imported 1 edition.')");
    await waitFor("document.querySelector('[aria-label=\"Remove ownership of Kingdom Death: Monster, 1.6\"]')?.checked");
    await upload(source);
    await waitFor("document.querySelector('section[aria-label=\"Review spreadsheet import\"] select')");
    assert(
      await evaluate(`${button("Import selected editions")}.disabled`),
      "Ambiguous releases cannot be imported before choosing an edition",
    );
    const select = `${review}?.querySelector('select')`;
    const confirm = button(`Import ${expectedImports.size} editions`);
    const selectEdition = () =>
      evaluate(`(()=>{
        const select=${select};
        select.value=[...select.options].find(option=>option.value && JSON.parse(option.value).editionId===${JSON.stringify(fixtures[1].target.editionId)}).value;
        select.dispatchEvent(new Event('change',{bubbles:true}));
      })()`);
    await selectEdition();
    await waitFor(`${confirm} && !${confirm}.disabled`);
    const warnings = await evaluate<string>(`${review}.textContent`);
    assert(/A2.*unchecked/u.test(warnings), "An invalid checkbox is treated as unchecked");
    assert(/K2.*blank/u.test(warnings), "An invalid copy number is treated as blank");
    assert(/row 900.*Unknown miniature/u.test(warnings), "Warnings name the skipped product and row");
    assert(await evaluate(`!${review}.querySelector('[role=alert]')`), "Recoverable issues do not block the review");
    await saveScreenshot("preview.png");
    await viewport(390, 844);
    await saveScreenshot("warnings-mobile.png");
    await viewport(1280);
    await closeMenu();
    await activate("Open menu");
    await activateMenuButton("Import spreadsheet");
    assert(await evaluate(`${confirm} && !${confirm}.disabled`), "Closing the menu preserves the spreadsheet review in the same session");
    await closeMenu();

    const otherCollection = "document.querySelector('#competing-collection').contentDocument";
    await evaluate(`(() => {
      const frame = document.createElement('iframe');
      frame.id = 'competing-collection';
      frame.hidden = true;
      frame.src = ${JSON.stringify(new URL("/kdm/collection/", base).href)};
      document.body.append(frame);
    })()`);
    const removeCore = `${otherCollection}?.querySelector('[aria-label="Remove ownership of Kingdom Death: Monster, 1.6"]')`;
    await waitFor(`${removeCore} && !${removeCore}.disabled`);
    await evaluate(`${removeCore}.click()`);
    const refresh =
      "[...document.querySelectorAll('.collection-status button')].find(button => button.textContent.trim() === 'Refresh collection')";
    await waitFor(refresh);
    await evaluate(`${refresh}.click()`);
    await waitFor(`${haveCore} && !${haveCore}.disabled`);
    await evaluate("document.querySelector('#competing-collection').remove()");
    await activate("Open menu");
    await activateMenuButton("Import spreadsheet");
    assert(
      await evaluate(
        `!${select} && !${confirm} && ${review}?.querySelector('[role=alert]')?.textContent.includes('Choose the spreadsheet again')`,
      ),
      "Refreshing after a competing edit discards the old spreadsheet review and explains how to restart",
    );
    await upload(source, "Choose spreadsheet");
    await waitFor(select);
    assert(await evaluate(`${select}.value === ''`), "Choosing the spreadsheet again starts a fresh edition review");
    await selectEdition();
    await waitFor(`${confirm} && !${confirm}.disabled`);
    await closeMenu();
    await activate("Have Kingdom Death: Monster, 1.6");
    await activate("Open menu");
    await activateMenuButton("Import spreadsheet");
    await waitFor(`${confirm} && !${confirm}.disabled`);
    await activateMenuButton(`Import ${expectedImports.size} editions`);
    await waitFor(`document.querySelector('dialog[data-swipe-ignore]').textContent.includes('Imported ${expectedImports.size} editions.')`);
    const saved = await evaluate<Array<Identity & { state: { owned?: boolean } }>>(
      `new Promise((resolve,reject)=>{const request=indexedDB.open('guidepost');request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,transaction=db.transaction('entries'),rows=transaction.objectStore('entries').getAll();rows.onsuccess=()=>resolve(rows.result);rows.onerror=()=>reject(rows.error);transaction.oncomplete=()=>db.close()}})`,
    );
    assert(
      saved.length === expectedSaved.size && saved.every((entry) => expectedSaved.has(identity(entry)) && entry.state.owned),
      "Import preserves core 1.6 and persists exactly the selected editions and reviewed shared-row ownership",
    );
    await activateMenuButton("Export spreadsheet");
    await waitFor("document.querySelector('dialog[data-swipe-ignore]').textContent.includes('Spreadsheet downloaded.')");
    const exported = new ExcelJS.Workbook();
    await exported.xlsx.load(new Uint8Array(await downloadedFile(exportPath)).buffer);
    const identities = new Map<string, { owned?: boolean }>();
    for (const sheet of exported.worksheets)
      sheet.eachRow((row, number) => {
        const raw = row.getCell("AZ").value;
        if (number < 2 || typeof raw !== "string") return;
        for (const entry of JSON.parse(raw).entries) identities.set(identity(entry), entry.state);
      });
    assert(identities.get(identity(core))?.owned, "The downloaded spreadsheet retains core ownership using its stable IDs");
    await send("Network.enable");
    await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await upload(exportPath);
    await waitFor(`${button(`Import ${expectedSaved.size} editions`)} && !${button(`Import ${expectedSaved.size} editions`)}.disabled`);
    assert(
      await evaluate("!document.querySelector('section[aria-label=\"Review spreadsheet import\"] select')"),
      "Guidepost exports reimport offline without ambiguous edition choices",
    );
    await activateMenuButton(`Import ${expectedSaved.size} editions`);
    await waitFor(`document.querySelector('dialog[data-swipe-ignore]').textContent.includes('Imported ${expectedSaved.size} editions.')`);
    await activateMenuButton("Export spreadsheet");
    await waitFor("document.querySelector('dialog[data-swipe-ignore]').textContent.includes('Spreadsheet downloaded.')");
    assert(true, "Import and export both complete while the browser is offline");
  },
);
