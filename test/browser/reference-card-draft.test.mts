import { canvasSetup, template, title, dialog, saveButton, controls } from "./support/reference-card.mts";
import { runBrowser } from "./support/harness.mts";

const canUnload = 'window.dispatchEvent(new Event("beforeunload", { cancelable: true }))';
const savedDraftUrl = `${canUnload} && location.href === document.querySelector('input[aria-label="Share link"]').value`;
const copyButton = 'document.querySelector(".card-actions button.image-button:not(.save-button)")';
const exportCard = (button: string) => `new Promise(resolve => {
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function() {
    if (!this.download.endsWith(".json")) return click.call(this);
    HTMLAnchorElement.prototype.click = click;
    resolve(fetch(this.href).then(response => response.text()));
  };
  (${button}).click();
})`;

await runBrowser(
  { name: "reference-card-draft", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, viewport, frames, settle, saveScreenshot, assert, activate, activateMenuButton, menuButton }) => {
    await viewport(1280);
    await send("Page.navigate", { url: new URL("/kdm/edit/", base).href });
    await waitFor(`${saveButton}?.disabled === false`);
    await evaluate(`
      ${controls}
      applyTemplate("f");
      setValue(field("Title"), "My saved Glass Mask");
      setSelect("Body background", "Custom");
    `);
    const imageSize = await evaluate<number>(`
      (async () => {
        const source = document.createElement("canvas");
        source.width = source.height = 10;
        source.getContext("2d").fillRect(0, 0, 10, 10);
        const blob = await new Promise(resolve => source.toBlob(resolve));
        const transfer = new DataTransfer();
        transfer.items.add(new File([blob], "local.png", { type: blob.type }));
        const picker = document.querySelector('input[accept="image/*"]');
        picker.files = transfer.files;
        picker.dispatchEvent(new Event("change", { bubbles: true }));
        return blob.size;
      })()
    `);
    await waitFor('document.querySelector(".file-name")?.textContent === "local.png"');
    await evaluate('setValue(field("Opacity", "input[type=range]"), 68)');
    await waitFor(savedDraftUrl);
    const holdDecode = await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `
        const createBitmap = window.createImageBitmap.bind(window);
        window.createImageBitmap = (source, ...args) => source instanceof Blob && source.size === ${imageSize}
          ? new Promise((resolve, reject) => {
              window.releaseSavedImage = () => {
                window.createImageBitmap = createBitmap;
                createBitmap(source, ...args).then(resolve, reject);
              };
            })
          : createBitmap(source, ...args);
      `,
    });
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor('window.releaseSavedImage && document.querySelector(".status")?.textContent.includes("Restoring background image")');
    assert(await evaluate(`${copyButton}?.disabled && ${saveButton}?.disabled`), "PNG actions wait for the custom background to restore");
    await activate("Open menu");
    const exportButton = menuButton("Export card");
    await waitFor(`${exportButton}?.disabled === false`);
    const pendingFile = JSON.parse(await evaluate<string>(exportCard(exportButton)));
    assert(
      pendingFile.card.title === "My saved Glass Mask" && pendingFile.image?.name === "local.png" && !!pendingFile.image.source,
      "Editable export includes the saved image while its decode is pending",
    );
    await activate("Close menu");
    await settle("dialog[data-swipe-ignore]");
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: holdDecode.identifier });
    await evaluate("window.releaseSavedImage()");
    await waitFor(`${copyButton}?.disabled === false && ${saveButton}?.disabled === false`);
    await evaluate(canvasSetup);
    await waitFor('document.querySelector(".file-name")?.textContent === "local.png"');
    assert(await evaluate("pngMatchesPreview(saveCardPng())"), "PNG actions become available and export the restored preview");
    assert(
      await evaluate(`field("Title").value === "My saved Glass Mask" && ${template}.selectedIndex === 0
        && document.querySelector(".file-name")?.textContent === "local.png"
        && field("Opacity", "input[type=range]").value === "68"`),
      "Autosave restores the edited card and image placement with the first template option selected",
    );
    await evaluate('applyTemplate("a")');
    assert(await evaluate(`Boolean(${dialog})`), "Restored drafts still prompt before replacing edits");
    await evaluate('chooseTemplateAction("Cancel")');

    const failDecode = await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `
        window.failSavedImage = true;
        const createBitmap = window.createImageBitmap.bind(window);
        window.createImageBitmap = (source, ...args) => window.failSavedImage && source instanceof Blob && source.size < 1024
          ? Promise.reject(new Error("Test image decode failure")) : createBitmap(source, ...args);
      `,
    });
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
    await waitFor("Boolean(document.querySelector('button[aria-label=\"Retry background image\"]'))");
    await evaluate(controls);
    assert(
      await evaluate(`field("Title").value === "My saved Glass Mask" && !document.querySelector(".file-name")`),
      "An image decode failure leaves the saved card editable",
    );
    await activate("Open menu");
    await evaluate(`
      const transfer = new DataTransfer();
      transfer.items.add(new File(["{}"], "invalid-card.json", { type: "application/json" }));
      const picker = document.querySelector('input[accept=".json,application/json"]');
      picker.click = () => {
        picker.files = transfer.files;
        picker.dispatchEvent(new Event("change", { bubbles: true }));
      };
    `);
    await activateMenuButton("Import card");
    await waitFor(
      'document.querySelector(".status [role=alert]").textContent.includes("Could not open that file as an editable reference card.")',
    );
    assert(
      await evaluate("Boolean(document.querySelector('button[aria-label=\"Retry background image\"]'))"),
      "An editable-card import error leaves the background-image retry action available",
    );
    await activate("Close menu");
    await settle("dialog[data-swipe-ignore]");
    await saveScreenshot("draft-file-error-desktop.png");
    await viewport(320, 844);
    await frames();
    await saveScreenshot("draft-file-error-mobile.png");
    await viewport(1280);
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
    await waitFor("Boolean(document.querySelector('button[aria-label=\"Retry background image\"]'))");
    await evaluate(controls);
    await evaluate('setValue(field("Title"), "Edited with missing image")');
    await waitFor(savedDraftUrl);
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
    await waitFor("Boolean(document.querySelector('button[aria-label=\"Retry background image\"]'))");
    await evaluate(controls);
    assert(await evaluate('field("Title").value === "Edited with missing image"'), "Autosave remains active after a failed image decode");
    await evaluate(`
      window.failSavedImage = false;
      document.querySelector('button[aria-label="Retry background image"]').click();
    `);
    await waitFor('document.querySelector(".file-name")?.textContent === "local.png"');
    assert(
      await evaluate('field("Opacity", "input[type=range]").value === "68"'),
      "Retry restores the original image and placement after edits and reload",
    );
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: failDecode.identifier });
    await waitFor(canUnload);

    await evaluate(`
      const putDraft = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function(...args) {
        if (this.name === "referenceCardDrafts") {
          IDBObjectStore.prototype.put = putDraft;
          throw new Error("Test draft write failure");
        }
        return putDraft.apply(this, args);
      };
      setValue(field("Title"), "Retry this draft");
    `);
    const retrySave = `document.querySelector('button[aria-label="Retry draft save"]')`;
    await waitFor(`Boolean(${retrySave})`);
    assert(!(await evaluate(canUnload)), "A failed save keeps the unload warning active after the write finishes");
    await evaluate(`
      window.updateActivationRequested = false;
      const registration = {
        active: navigator.serviceWorker.controller,
        waiting: { state: "installed", postMessage() { window.updateActivationRequested = true; } },
      };
      navigator.serviceWorker.getRegistration = async () => registration;
    `);
    await activate("Open menu");
    const updateButton = "document.querySelector('dialog[open] .brand')";
    await waitFor(`${updateButton}?.innerText.includes('Check for updates')`);
    await evaluate(`${updateButton}.click()`);
    await waitFor(`${updateButton}?.innerText.includes('New version available')`);
    await evaluate(`${updateButton}.click()`);
    await waitFor(`${updateButton}?.innerText.includes('Saving changes')`);
    assert(!(await evaluate("window.updateActivationRequested")), "A failed draft save prevents activation of a waiting update");
    await evaluate("delete navigator.serviceWorker.getRegistration");
    await activate("Close menu");
    await settle("dialog[data-swipe-ignore]");
    await evaluate(`${retrySave}.click()`);
    await waitFor(`!${retrySave} && ${canUnload}`);
    assert(
      await evaluate('field("Title").value === "Retry this draft"'),
      "A successful retry preserves the edits and clears the unload warning",
    );

    await evaluate(`new Promise((resolve, reject) => {
      const request = indexedDB.open("guidepost");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("referenceCardDrafts", "readwrite");
        const table = transaction.objectStore("referenceCardDrafts");
        const read = table.get("current");
        read.onsuccess = () => {
          const saved = read.result;
          saved.revision = "newer-tab";
          saved.draft.card.title = "Newer tab draft";
          table.put(saved, "current");
        };
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onabort = () => { db.close(); reject(transaction.error); };
      };
    })`);
    await evaluate('setValue(field("Title"), "Stale tab edits")');
    const conflictMessage = "Another tab saved a newer draft. Export your edits from the menu before reloading.";
    await waitFor(`document.querySelector(".status").textContent.includes(${JSON.stringify(conflictMessage)})`);
    assert(!(await evaluate(canUnload)), "A conflicting write keeps the unload warning active");
    assert(
      await evaluate('!document.querySelector(".status button")'),
      "A stale draft shows a message in the preview without a transfer button",
    );
    await activate("Open menu");
    await activateMenuButton("Notification log");
    assert(
      await evaluate(
        `[...document.querySelectorAll("dialog[open] li p")].some(message => message.textContent === ${JSON.stringify(conflictMessage)})`,
      ),
      "The notification log records the same draft conflict",
    );
    await evaluate('document.querySelector("dialog[open] h2 button").click()');
    await waitFor(`Boolean(${menuButton("Export card")})`);
    const file = await evaluate<string>(exportCard(exportButton));
    assert(Boolean(file), "The stale tab can download its editable card");

    const homeLink = "document.querySelector('nav[aria-label=\"Site\"] a')";
    const homePath = new URL("/", base).pathname;
    const editorPath = new URL("/kdm/edit/", base).pathname;
    await evaluate(`
      window.leavePrompts = [];
      window.allowLeaving = false;
      window.originalConfirm = window.confirm;
      window.confirm = message => {
        window.leavePrompts.push(message);
        return window.allowLeaving;
      };
      ${homeLink}.click();
    `);
    await waitFor("window.leavePrompts.length === 1");
    assert(
      await evaluate(`location.pathname === ${JSON.stringify(editorPath)} && field("Title").value === "Stale tab edits"`),
      "Canceling in-app navigation keeps the user's unsaved edits",
    );
    await activate("Open menu");
    await evaluate(`window.allowLeaving = true; ${homeLink}.click();`);
    await waitFor(`location.pathname === ${JSON.stringify(homePath)} && !${title}`);
    assert(await evaluate("window.leavePrompts.length === 2"), "Confirming allows in-app navigation");
    await evaluate("window.confirm = window.originalConfirm; history.back()");
    await waitFor(`${title}?.value === "Newer tab draft" && ${saveButton}?.disabled === false`);
    await evaluate(controls);
    assert(await evaluate('field("Title").value === "Newer tab draft"'), "The stale tab does not replace the newer saved draft");
    await activate("Open menu");
    await waitFor(`${menuButton("Export card")} && !${menuButton("Export card")}.disabled`);
    await evaluate(`
      const transfer = new DataTransfer();
      transfer.items.add(new File([${JSON.stringify(file)}], "recovered-card.json", { type: "application/json" }));
      const picker = document.querySelector('input[accept=".json,application/json"]');
      picker.click = () => {
        picker.files = transfer.files;
        picker.dispatchEvent(new Event("change", { bubbles: true }));
      };
    `);
    await activateMenuButton("Import card");
    await waitFor(`${dialog}?.textContent.includes("Open card file?")`);
    await evaluate('chooseTemplateAction("Load card")');
    await waitFor('document.querySelector(".file-name")?.textContent === "local.png"');
    assert(
      await evaluate(`field("Title").value === "Stale tab edits" && field("Opacity", "input[type=range]").value === "68"`),
      "Opening the downloaded card restores the stale tab title and original image settings",
    );

    await waitFor('window.dispatchEvent(new Event("beforeunload", { cancelable: true }))');
    const failRead = await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `
        const read = IDBObjectStore.prototype.get;
        let failed = false;
        IDBObjectStore.prototype.get = function(key) {
          if (this.name === "referenceCardDrafts" && !failed) {
            failed = true;
            throw new Error("Test draft read failure");
          }
          return read.call(this, key);
        };
      `,
    });
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
    await waitFor('document.querySelector(".status button")?.textContent.trim() === "Retry loading"');
    await evaluate(controls);
    await evaluate('setValue(field("Title"), "Unsaved while storage unavailable")');
    assert(!(await evaluate(canUnload)), "Edits made while draft storage is unavailable trigger the unload warning");
    await evaluate('document.querySelector(".status button").click()');
    await waitFor(`${dialog}?.textContent.includes("Load saved draft?")`);
    await evaluate('chooseTemplateAction("Load saved draft")');
    await waitFor('field("Title").value === "Stale tab edits"');
    assert(await evaluate(canUnload), "Reloading the saved draft clears the unload warning");
    assert(
      await evaluate('!document.querySelector(".status button")'),
      "A transient draft load failure can be retried after confirming replacement of unsaved edits",
    );
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: failRead.identifier });

    await viewport(320, 844);
    await evaluate(`new Promise((resolve, reject) => {
      const request = indexedDB.open("guidepost");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("referenceCardDrafts", "readwrite");
        transaction.objectStore("referenceCardDrafts").put({ version: 1, revision: "corrupt", draft: null }, "current");
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onabort = () => { db.close(); reject(transaction.error); };
      };
    })`);
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
    await waitFor('document.querySelector(".status button")?.textContent.trim() === "Reset card draft"');
    await frames();
    await saveScreenshot("draft-reset-mobile.png");
    await evaluate(controls);
    await evaluate('setValue(field("Title"), "Edited fallback card")');
    await evaluate('document.querySelector(".status button").click()');
    await waitFor(`${dialog}?.textContent.includes("Reset card draft?")`);
    await settle("dialog[open]");
    await saveScreenshot("draft-reset-confirmation-mobile.png");
    await evaluate(`window.resetDialog = ${dialog}; chooseTemplateAction("Cancel");`);
    await waitFor("!window.resetDialog.open && window.resetDialog.getAnimations({ subtree: true }).length === 0");
    assert(await evaluate('field("Title").value === "Edited fallback card"'), "Canceling reset preserves the current edits");
    await evaluate('document.querySelector(".status button").click()');
    await waitFor(`${dialog}?.textContent.includes("Reset card draft?")`);
    await evaluate('chooseTemplateAction("Reset card draft")');
    await waitFor(`${saveButton}?.disabled === false && !document.querySelector(".status button")`);
    assert(
      await evaluate('field("Title").value === "Analyze" && Boolean(document.querySelector(\'[aria-label="Preview of Analyze"]\'))'),
      "Resetting the unreadable draft restores the starter card in the form and preview",
    );
    await saveScreenshot("draft-reset-complete-mobile.png");
    await evaluate('setValue(field("Title"), "Edited after reset")');
    await waitFor(savedDraftUrl);
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
    await evaluate(controls);
    assert(
      await evaluate('field("Title").value === "Edited after reset"'),
      "Autosave persists new edits after resetting the unreadable draft",
    );
  },
);
