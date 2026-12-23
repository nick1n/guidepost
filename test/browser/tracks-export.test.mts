import { writeFile } from "node:fs/promises";
import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "tracks-export", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, activateMenuButton, assert }) => {
    await send("Page.navigate", { url: new URL("/kdm/hunt/#/tracks", base).href });
    await waitFor("document.querySelector('.settings:enabled')");
    await evaluate("document.querySelector('.settings').click()");
    await waitFor("document.querySelector('input[id$=\"-pack4\"]')");
    await evaluate(`for(const pack of [2,3,4])document.querySelector('input[id$="-pack'+pack+'"]').click()`);
    await activateMenuButton("Apply");
    await waitFor("document.body.innerText.includes('Deck settings saved.')");
    await evaluate(`HTMLAnchorElement.prototype.click=async function(){
 const blob=await (await fetch(this.href)).blob();
 const reader=new FileReader();
 reader.onload=()=>window.pdf=reader.result.split(',')[1];
 reader.readAsDataURL(blob);
 }`);
    await activateMenuButton("Export tracker sheets");
    await waitFor("window.pdf", 30000);
    const pdf = Buffer.from(await evaluate<string>("window.pdf"), "base64");
    assert(
      pdf.subarray(0, 8).toString("ascii") === "%PDF-1.4" && pdf.includes(Buffer.from("/Count 2")),
      "Export generates a two-page tracker",
    );
    await writeFile("temp/browser-verification/tracks-export/tracker.pdf", pdf);
  },
);
