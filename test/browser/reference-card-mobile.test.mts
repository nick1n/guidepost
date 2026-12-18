import { saveButton } from "./support/reference-card.mts";
import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "reference-card-mobile", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, viewport, assert, frames, saveScreenshot, key }) => {
    await viewport(1280);
    await send("Page.navigate", { url: new URL("/kdm/edit/", base).href });
    await waitFor(`${saveButton}?.disabled === false`);
    await viewport(390, 844);
    await evaluate("scrollTo({ top: innerHeight / 2 + 10, behavior: 'instant' })");
    await waitFor(`Boolean(document.querySelector('button[aria-label="Back to top"]'))`);
    await evaluate(`document.querySelector('button[aria-label="Back to top"]').click()`);
    await waitFor(`scrollY === 0 && !document.querySelector('button[aria-label="Back to top"]')`);
    assert(await evaluate("scrollY === 0"), "Back to top returns mobile editors to the preview");
    await evaluate(
      'window.textFields = [...document.querySelectorAll("fieldset")].find(el => el.querySelector("legend")?.textContent === "Text")',
    );
    await evaluate("window.help = textFields.lastElementChild");
    assert(
      await evaluate('help.matches("details:not([open])") && help.querySelector("summary").textContent.trim() === "Markdown help"'),
      "Markdown help starts collapsed at the end of Text",
    );
    for (const width of [390, 1280]) {
      await viewport(width, 844);
      await evaluate('help.querySelector("summary").focus()');
      await key("Enter");
      await evaluate('textFields.scrollIntoView({block:"end", behavior:"instant"})');
      await frames();
      assert(
        await evaluate(`(() => {
          const content = help.querySelector(".markdown-help");
          return help.open && content.querySelector("a[href*=icons]") && content.scrollWidth <= content.clientWidth;
        })()`),
        "Markdown help opens and fits at " + width + "px",
      );
      await saveScreenshot("markdown-help-" + width + ".png");
      await key("Enter");
      assert(await evaluate("!help.open"), "Markdown help closes with the keyboard");
    }
  },
);
