import { runBrowser } from "../support/harness.mts";

await runBrowser(
  { name: "reset", diagnostics: "document.body.innerText.slice(-800)" },
  async ({
    base,
    send,
    activate,
    activateMenuButton,
    waitFor,
    waitForDocumentAfter,
    evaluate,
    viewport,
    saveScreenshot,
    key,
    assert,
    settle,
  }) => {
    const deleteButton = ".reset-settings button";
    const deleteDialog = "dialog[open]:not([data-swipe-ignore])";
    async function checkFooter() {
      assert(
        await evaluate(`(() => {
        const buttons = [...document.querySelectorAll('${deleteDialog} footer button')];
        return buttons.length === 3 && buttons.every(button => {
          const rect = button.getBoundingClientRect();
          return rect.top === buttons[0].getBoundingClientRect().top && rect.left >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
        });
      })()`),
        "All three actions fit in one visible footer row",
      );
    }
    const chooseDataOnly = `[...document.querySelectorAll('${deleteDialog} button')].find(button => button.textContent.trim() === 'Delete saved data only')`;
    await viewport(375, 740, true);
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await send("Page.navigate", { url: base.href });
    await waitFor("document.querySelector('[data-menu-trigger]') && document.documentElement.hasAttribute('data-glass')");
    await activate("Open menu");
    await waitFor("document.querySelector('dialog[data-swipe-ignore]').open");
    await activateMenuButton("Site settings");
    await waitFor(`document.querySelector('${deleteButton}')?.textContent.trim() === 'Delete saved data…'`);
    await evaluate(`document.querySelector('${deleteButton}').focus()`);
    await settle("dialog[open]");
    await saveScreenshot("settings-narrow.png");
    await key("Enter");
    await waitFor(chooseDataOnly);
    await settle(deleteDialog);
    await saveScreenshot("confirm-narrow.png");
    await checkFooter();
    assert(
      await evaluate(`JSON.stringify([...document.querySelectorAll('${deleteDialog} button')].map(button => button.textContent.trim())) ===
        JSON.stringify(['Delete data and downloads', 'Delete saved data only', 'Cancel'])`),
      "The confirmation offers both deletion choices and Cancel",
    );
    assert(await evaluate("document.activeElement.textContent.trim() === 'Cancel'"), "Cancel has initial keyboard focus");
    await evaluate(`(() => {
      const dialog = document.querySelector('${deleteDialog}');
      const sheet = dialog.querySelector('.sheet');
      const text = sheet.innerText;
      const { width, height } = sheet.getBoundingClientRect();
      window.confirmExit = new Promise(resolve => {
        sheet.addEventListener('transitionrun', () => {
          const rect = sheet.getBoundingClientRect();
          resolve(sheet.innerText === text && Math.abs(rect.width - width) < 1 && Math.abs(rect.height - height) < 1);
        }, { once: true });
      });
    })()`);
    await key("Enter");
    assert(await evaluate("window.confirmExit"), "The confirmation keeps its contents and dimensions while closing");
    assert(
      await evaluate(`!document.querySelector('${deleteDialog}') && document.activeElement.matches('${deleteButton}')`),
      "Cancel returns keyboard focus to the deletion button",
    );

    await settle("dialog:has(button[autofocus])");
    await viewport(1200, 840, false);
    await saveScreenshot("settings-wide.png");
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await key("Enter");
    await waitFor(chooseDataOnly);
    await settle(deleteDialog);
    await saveScreenshot("confirm-wide.png");
    await checkFooter();
    await key("Escape");
    assert(
      await evaluate(`!document.querySelector('${deleteDialog}') && document.activeElement.matches('${deleteButton}')`),
      "Escape returns keyboard focus to the deletion button with reduced motion",
    );

    await viewport(375, 740, true);
    await send("Emulation.setEmulatedMedia", { features: [] });
    await evaluate(`sessionStorage.setItem("guidepost:effects", "single"); sessionStorage.setItem("guidepost:manual-glass", "true")`);
    await key("Enter");
    await waitFor(chooseDataOnly);
    await evaluate(`(() => {
      indexedDB.deleteDatabase = () => {
        delete indexedDB.deleteDatabase;
        throw new DOMException("Test failure", "UnknownError");
      };
      ${chooseDataOnly}.click();
    })()`);
    await waitFor("document.body.innerText.includes('Could not delete saved data')");
    assert(await evaluate('sessionStorage.getItem("guidepost:manual-glass") === "true"'), "A failed reset preserves the glass override");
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
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await waitForDocumentAfter(() => evaluate("document.activeElement.click()"));
    await waitFor("document.querySelector('[data-menu-trigger]')");
    assert(
      await evaluate('!sessionStorage.getItem("guidepost:manual-glass") && !sessionStorage.getItem("guidepost:effects")'),
      "A successful reset clears the glass override and cached visual quality",
    );
    await waitFor("indexedDB.databases().then(list => list.some(db => db.name === 'guidepost'))");
  },
);
