import { runBrowser } from "../support/harness.mts";

await runBrowser(
  { name: "reset", diagnostics: "document.body.innerText.slice(-800)" },
  async ({ base, send, activate, activateMenuButton, waitFor, evaluate, viewport, saveScreenshot, key, assert, settle }) => {
    await viewport(375, 740, true);
    await send("Page.navigate", { url: base.href });
    await waitFor("document.querySelector('[data-menu-trigger]') && document.readyState === 'complete'");
    await activate("Open menu");
    await activateMenuButton("Settings");
    await waitFor("document.querySelector('.reset-settings button')");
    await activateMenuButton("Reset saved data");
    await waitFor("document.querySelector('dialog[open] .confirm')");
    await settle("dialog[open] .confirm", false);
    await saveScreenshot("confirm.png");
    await evaluate(`(() => {
      window.beforeReset = true;
      indexedDB.deleteDatabase = () => {
        delete indexedDB.deleteDatabase;
        throw new DOMException("Test failure", "UnknownError");
      };
      document.querySelector('dialog[open] .confirm').click();
    })()`);
    await waitFor("document.body.innerText.includes('Could not delete saved data')");
    await saveScreenshot("failed-narrow.png");
    await viewport(1200, 840, false);
    await saveScreenshot("failed-wide.png");
    await key("Escape");
    assert(
      await evaluate("!document.querySelector('[data-menu-trigger]') && document.body.innerText.includes('Reload Guidepost')"),
      "A failed reset cannot dismiss back into the stopped app",
    );
    await key("Tab");
    assert(await evaluate("document.activeElement.textContent.trim() === 'Retry reset'"), "Retry is reachable by keyboard");
    await evaluate("document.activeElement.click()");
    await waitFor("!window.beforeReset && document.querySelector('[data-menu-trigger]')");
    await waitFor("indexedDB.databases().then(list => list.some(db => db.name === 'guidepost'))");
  },
);
