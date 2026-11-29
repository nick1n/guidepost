import { saveButton } from "./support/reference-card.mts";
import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "reference-card-mobile", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, viewport, assert }) => {
    await viewport(1280);
    await send("Page.navigate", { url: new URL("/kdm/edit/", base).href });
    await waitFor(`${saveButton}?.disabled === false`);
    await viewport(390, 844);
    await evaluate("scrollTo({ top: innerHeight / 2 + 10, behavior: 'instant' })");
    await waitFor(`Boolean(document.querySelector('button[aria-label="Back to top"]'))`);
    await evaluate(`document.querySelector('button[aria-label="Back to top"]').click()`);
    await waitFor(`scrollY === 0 && !document.querySelector('button[aria-label="Back to top"]')`);
    assert(await evaluate("scrollY === 0"), "Back to top returns mobile editors to the preview");
  },
);
