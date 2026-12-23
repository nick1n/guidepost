import { writeFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { runBrowser } from "./support/harness.mts";

function sheetImages(pdf: Buffer) {
  const images = pdf
    .toString("latin1")
    .matchAll(
      /\/Subtype \/Image \/Width (\d+) \/Height (\d+) \/ColorSpace \/DeviceRGB \/BitsPerComponent 8 \/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g,
    );
  return Array.from(images, (image) => {
    const width = Number(image[1]);
    const height = Number(image[2]);
    const start = image.index + image[0].length;
    const pixels = inflateSync(pdf.subarray(start, start + Number(image[3])));
    if (pixels.length !== width * height * 3) throw new Error("Unexpected tracker image size");

    // Sample the interior so the printed checkbox border does not count as a mark.
    return (x: number, y: number) => {
      for (let row = y - 5; row <= y + 5; row++) {
        for (let column = x - 5; column <= x + 5; column++) {
          const offset = (row * width + column) * 3;
          if (pixels[offset] < 40 && pixels[offset + 1] < 40 && pixels[offset + 2] < 40) return true;
        }
      }
      return false;
    };
  });
}

await runBrowser(
  { name: "tracks-export", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, activate, activateMenuButton, assert }) => {
    await send("Page.navigate", { url: new URL("/kdm/hunt/#/tracks", base).href });
    await waitFor("document.querySelector('.settings:enabled')");
    await evaluate("document.querySelector('.settings').click()");
    await waitFor("document.querySelector('input[id$=\"-pack4\"]')");
    await evaluate(`HTMLAnchorElement.prototype.click=async function(){
 const blob=await (await fetch(this.href)).blob();
 const reader=new FileReader();
 reader.onload=()=>window.pdf=reader.result.split(',')[1];
 reader.readAsDataURL(blob);
 }`);
    const exportPdf = async () => {
      await evaluate("delete window.pdf");
      await activateMenuButton("Export tracker sheets");
      await waitFor("window.pdf", 30000);
      const pdf = Buffer.from(await evaluate<string>("window.pdf"), "base64");
      const images = sheetImages(pdf);
      assert(
        pdf.subarray(0, 8).toString("ascii") === "%PDF-1.4" && pdf.includes(Buffer.from("/Count 2")) && images.length === 2,
        "Export generates a two-page tracker",
      );
      return { pdf, pageOne: images[0], pageTwo: images[1] };
    };

    const core = await exportPdf();
    assert(!core.pageOne(405, 157), "The default settlement name is blank on the sheet");
    assert(core.pageOne(63, 1754), "Core event 18 is checked with no optional packs");
    assert(!core.pageOne(473, 1754), "Event 18A is unchecked with no optional packs");
    assert(!core.pageTwo(1153, 193), "Event 06A is unchecked with no optional packs");

    await activate("Back to menu");
    await activate("Close menu");
    await waitFor("!document.querySelector('dialog[open]')");
    await activate("Edit settlement name, Unnamed Settlement 1");
    await waitFor("document.activeElement.matches('.settlement-form input')");
    await send("Input.insertText", { text: "Unnamed Settlement 10" });
    await evaluate("document.querySelector('.settlement-form').requestSubmit()");
    await waitFor(
      "document.querySelector('h1')?.textContent.includes('Unnamed Settlement 10') && document.querySelector('.settings:enabled')",
    );
    await evaluate("document.querySelector('.settings').click()");
    await waitFor("document.querySelector('input[id$=\"-pack4\"]')");
    await evaluate(`for(const pack of [1,2,3,4,5])document.querySelector('input[id$="-pack'+pack+'"]').click()`);
    await activateMenuButton("Apply");
    await waitFor("document.body.innerText.includes('Deck settings saved.')");

    const { pdf, pageOne, pageTwo } = await exportPdf();
    assert(pageOne(405, 157), "A name beginning with the default text still prints");
    assert(!pageOne(63, 1754), "Core event 18 is unchecked when replaced");
    assert(pageOne(473, 1754), "Event 18A is checked with all packs enabled");
    assert(pageTwo(1153, 193), "Event 06A is checked with all packs enabled");
    assert(pageTwo(63, 193) && pageTwo(806, 193), "Packs 1 and 3 use the new columns");
    assert(pageTwo(1490, 275) && pageTwo(1836, 431) && pageTwo(2182, 236), "Each Pack 5 deck marks its core events");
    assert(!pageTwo(1153, 649) && !pageTwo(1490, 649), "No redundant pack-level marks appear above Promos");
    await writeFile("temp/browser-verification/tracks-export/tracker.pdf", pdf);
  },
);
