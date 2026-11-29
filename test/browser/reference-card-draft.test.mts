import { template, title, dialog, saveButton, controls } from "./support/reference-card.mts";
import { runBrowser } from "./support/harness.mts";

await runBrowser(
  { name: "reference-card-draft", diagnostics: "document.body.innerText" },
  async ({ base, send, evaluate, waitFor, viewport, frames, settle, saveScreenshot, assert, activate, activateMenuButton, menuButton }) => {
    await viewport(1280);
    await send("Page.navigate", { url: new URL("/kdm/edit/", base).href });
    await waitFor(`${saveButton}?.disabled === false`);
    await evaluate(`
      ${controls}
      applyTemplate("glass-mask");
      setValue(field("Title"), "My saved Glass Mask");
      setSelect("Body background", "Custom");
    `);
    await evaluate(`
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
      })()
    `);
    await waitFor('document.querySelector(".image-filename")?.textContent === "local.png"');
    await evaluate("setValue(document.querySelector('input[aria-label=\"Opacity\"]'), 68)");
    await waitFor('window.dispatchEvent(new Event("beforeunload", { cancelable: true }))');
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
    await evaluate(controls);
    await waitFor('document.querySelector(".image-filename")?.textContent === "local.png"');
    assert(
      await evaluate(`field("Title").value === "My saved Glass Mask" && ${template}.value === "glass-mask"
        && document.querySelector(".image-filename")?.textContent === "local.png"
        && document.querySelector('input[aria-label="Opacity"]').value === "68"`),
      "Autosave restores edited text, the selected template, and the local image placement after reload",
    );
    await evaluate('applyTemplate("analyze")');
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
      await evaluate(`field("Title").value === "My saved Glass Mask" && !document.querySelector(".image-filename")`),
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
    await waitFor('document.querySelector(".status").textContent.includes("Could not open that file as an editable reference card.")');
    assert(
      await evaluate('!document.querySelector(".status button")'),
      "An editable-card import error replaces the background-image retry action",
    );
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
    await waitFor("Boolean(document.querySelector('button[aria-label=\"Retry background image\"]'))");
    await evaluate(controls);
    await evaluate('setValue(field("Title"), "Edited with missing image")');
    await waitFor('window.dispatchEvent(new Event("beforeunload", { cancelable: true }))');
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
    await waitFor('document.querySelector(".image-filename")?.textContent === "local.png"');
    assert(
      await evaluate('document.querySelector(\'input[aria-label="Opacity"]\').value === "68"'),
      "Retry restores the original image and placement after edits and reload",
    );
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: failDecode.identifier });
    await waitFor('window.dispatchEvent(new Event("beforeunload", { cancelable: true }))');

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
    const file = await evaluate<string>(`new Promise(resolve => {
      const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function() {
        if (!this.download.endsWith(".json")) return click.call(this);
        HTMLAnchorElement.prototype.click = click;
        resolve(fetch(this.href).then(response => response.text()));
      };
      (${menuButton("Export card")}).click();
    })`);
    assert(Boolean(file), "The stale tab can download its editable card");

    await activate("Close menu");
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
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
    await evaluate('chooseTemplateAction("Open card")');
    await waitFor('document.querySelector(".image-filename")?.textContent === "local.png"');
    assert(
      await evaluate(`field("Title").value === "Stale tab edits" && document.querySelector('input[aria-label="Opacity"]').value === "68"`),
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
    await evaluate('document.querySelector(".status button").click()');
    await waitFor(`${dialog}?.textContent.includes("Load saved draft?")`);
    await evaluate('chooseTemplateAction("Load saved draft")');
    await waitFor('field("Title").value === "Stale tab edits"');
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
    const formPosition = 'document.querySelector(".controls").getBoundingClientRect().top + scrollY';
    const formTop = await evaluate<number>(formPosition);
    await saveScreenshot("draft-reset-mobile.png");
    await evaluate(controls);
    await evaluate('setValue(field("Title"), "Keep the fallback card")');
    await evaluate('document.querySelector(".status button").click()');
    await waitFor(`${dialog}?.textContent.includes("Reset card draft?")`);
    await settle("dialog[open]");
    await saveScreenshot("draft-reset-confirmation-mobile.png");
    await evaluate('chooseTemplateAction("Reset card draft")');
    await waitFor(`${saveButton}?.disabled === false && !document.querySelector(".status button")`);
    assert(
      (await evaluate<number>(formPosition)) === formTop,
      "Clearing the draft reset message keeps the form in place on a narrow screen",
    );
    await waitFor('window.dispatchEvent(new Event("beforeunload", { cancelable: true }))');
    await evaluate("window.beforeDraftReload = true");
    await send("Page.reload");
    await waitFor(`!window.beforeDraftReload && ${saveButton}?.disabled === false`);
    await evaluate(controls);
    assert(
      await evaluate('field("Title").value === "Keep the fallback card"'),
      "Resetting the unreadable draft resumes autosave for the current card",
    );
  },
);
