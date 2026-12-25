import { runBrowser } from "./support/harness.mts";
import { canvasSetup, controls, saveButton, title } from "./support/reference-card.mts";

const shareInput = "document.querySelector('main header input[aria-label=\"Share link\"][readonly]')";
const copyButton = "document.querySelector('button[aria-label=\"Copy share link\"]')";
const copyImageButton = '[...document.querySelectorAll("main header button")].find(button => button.textContent.trim() === "Copy image")';
const iconCopyButton = "document.querySelector('button[aria-label=\"Copy activation shortcode\"]')";
const canUnload = 'window.dispatchEvent(new Event("beforeunload", { cancelable: true }))';
const denyClipboard = 'navigator.clipboard.writeText = () => Promise.reject(new DOMException("Clipboard denied", "NotAllowedError"))';
const replacesDraftNotice = "Editing this shared card replaces your local draft.";
const sharedPreview = `document.querySelector("figcaption .status").textContent.includes(${JSON.stringify(replacesDraftNotice)})`;

const toolbarInOrder = `(() => {
  const copyImage = ${copyImageButton}.getBoundingClientRect();
  const share = ${shareInput}.getBoundingClientRect();
  const copy = ${copyButton}.getBoundingClientRect();
  const save = ${saveButton}.getBoundingClientRect();
  return copyImage.right < share.left && Math.abs(share.right - copy.left) < 1 && copy.right < save.left &&
    Math.abs(copyImage.top - share.top) < 1 && Math.abs(share.top - save.top) < 1;
})()`;

const shareFieldOnSecondRow = `(() => {
  const copyImage = ${copyImageButton}.getBoundingClientRect();
  const share = ${shareInput}.getBoundingClientRect();
  const copy = ${copyButton}.getBoundingClientRect();
  const save = ${saveButton}.getBoundingClientRect();
  return copyImage.right < save.left && Math.abs(copyImage.top - save.top) < 1 &&
    share.top > Math.max(copyImage.bottom, save.bottom) && Math.abs(share.right - copy.left) < 1 &&
    Math.abs(share.left - copyImage.left) < 1 && Math.abs(copy.right - save.right) < 1;
})()`;

const copyFieldStyle = (selector: string) => `(() => {
  const button = ${selector};
  const style = getComputedStyle(button);
  const field = getComputedStyle(button.previousElementSibling);
  return JSON.stringify([style.width, style.height, style.padding, style.borderInlineStartWidth, field.borderStartEndRadius,
    getComputedStyle(button.firstElementChild).maskImage]);
})()`;

await runBrowser(
  { name: "reference-card-share", diagnostics: "document.body.innerText" },
  async ({
    base,
    send,
    reload,
    evaluate,
    waitFor,
    viewport,
    key,
    frames,
    settle,
    assert,
    saveScreenshot,
    activate,
    activateMenuButton,
  }) => {
    const editor = new URL("/kdm/edit/", base);
    await viewport(1280);
    await send("Page.navigate", { url: editor.href });
    await waitFor(`${saveButton}?.disabled === false && ${copyButton}?.disabled === false`);
    assert(await evaluate(toolbarInOrder), "Copy image, the share field, and Save PNG appear in order on desktop");
    assert(
      await evaluate(`(() => {
        const save = ${saveButton}.getBoundingClientRect();
        const card = document.querySelector("canvas").getBoundingClientRect();
        return save.bottom < card.top && Math.abs(save.right - card.right) < 1;
      })()`),
      "The toolbar sits above the desktop card and aligns with its right edge",
    );
    await saveScreenshot("desktop.png");
    await evaluate('document.querySelector(".preview-column").style.maxInlineSize = "360px"');
    await frames();
    assert(await evaluate(shareFieldOnSecondRow), "A narrow preview column wraps the share field even on a wide viewport");
    await evaluate('document.querySelector(".preview-column").style.removeProperty("max-inline-size")');
    await frames();

    await settle(".copy-field");
    const restingBorder = await evaluate<string>(`getComputedStyle(${shareInput}).borderInlineEndColor`);
    const copyCenter = await evaluate<{ x: number; y: number }>(`(() => {
      const rect = ${copyButton}.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    })()`);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...copyCenter });
    await settle(".copy-field");
    assert(
      await evaluate(`(() => {
        const field = getComputedStyle(${shareInput});
        const button = getComputedStyle(${copyButton});
        return field.borderInlineEndColor === button.borderBlockStartColor &&
          field.borderInlineEndColor !== ${JSON.stringify(restingBorder)} &&
          field.borderBlockStartColor === ${JSON.stringify(restingBorder)};
      })()`),
      "Hovering Copy highlights the shared edge and the button outline",
    );
    await saveScreenshot("desktop-hover.png");
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });

    await evaluate('document.querySelectorAll("details.editor-accordion").forEach(section => section.open = true)');
    await frames();
    await evaluate('scrollTo({ top: 240, behavior: "instant" })');
    await frames();
    const stickyTop = await evaluate<number>(`${saveButton}.getBoundingClientRect().top`);
    const previewTop = await evaluate<number>('document.querySelector("canvas").getBoundingClientRect().top');
    await evaluate('scrollTo({ top: 440, behavior: "instant" })');
    await frames();
    assert(
      await evaluate(`scrollY > 240 && ${saveButton}.getBoundingClientRect().top === ${stickyTop} &&
        document.querySelector("canvas").getBoundingClientRect().top === ${previewTop}`),
      "The toolbar and card stay pinned while the edit form scrolls",
    );
    await saveScreenshot("sticky-desktop.png");
    await evaluate(`document.querySelectorAll("details.editor-accordion").forEach(section => section.open = false);
      scrollTo({ top: 0, behavior: "instant" });`);

    await viewport(320, 844);
    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await frames();
    assert(
      await evaluate(`${shareFieldOnSecondRow} && document.documentElement.scrollWidth === innerWidth &&
        getComputedStyle(${copyButton}.firstElementChild).maskImage !== "none"`),
      "Copy image and Save PNG share the first row above the full-width share field at 320px",
    );
    await saveScreenshot("mobile.png");
    const editorCopyStyle = await evaluate<string>(copyFieldStyle(copyButton));

    await evaluate(controls);
    await waitFor(`location.href === ${shareInput}.value`);
    const historyLength = await evaluate<number>("history.length");
    const initialLink = await evaluate<string>(`${shareInput}.value`);
    await evaluate('setSelect("Text alignment", "left")');
    await waitFor(`new URL(${shareInput}.value).hash.split("/")[0].length === 3`);
    assert(await evaluate(`${shareInput}.value !== ${JSON.stringify(initialLink)}`), "Changing text alignment adds one prefix character");
    await evaluate('setSelect("Text alignment", "balanced")');
    await waitFor(`${shareInput}.value === ${JSON.stringify(initialLink)}`);
    await evaluate('setSelect("Card type", "Disorder")');
    await waitFor(`new URL(${shareInput}.value).hash.startsWith("#AiB/")`);
    assert(
      await evaluate(`${shareInput}.value !== ${JSON.stringify(initialLink)}`),
      "Changing card type shares the whole header in two characters",
    );
    await evaluate('setSelect("Card type", "Ability")');
    await waitFor(`${shareInput}.value === ${JSON.stringify(initialLink)}`);
    const sharedTitle = JSON.stringify("Share this card / + #");
    const firstEdit = await evaluate(`(async () => {
      window.shareUrlWrites = [];
      const replaceState = history.replaceState;
      window.restoreReplaceState = () => { history.replaceState = replaceState; };
      history.replaceState = function(...args) {
        window.shareUrlWrites.push(String(args[2]));
        return replaceState.apply(this, args);
      };
      setValue(field("Title"), "Intermediate title");
      await new Promise(requestAnimationFrame);
      const live = new URL(${shareInput}.value).hash.includes("Intermediate+title");
      setValue(field("Title"), ${sharedTitle});
      return live && location.href === ${JSON.stringify(initialLink)} && window.shareUrlWrites.length === 0;
    })()`);
    assert(firstEdit, "The share field follows typing immediately while the address waits");
    await waitFor(`${canUnload} && ${shareInput}.value !== ${JSON.stringify(initialLink)}`);
    const titleLink = new URL(await evaluate<string>(`${shareInput}.value`));
    assert(
      titleLink.origin === editor.origin &&
        titleLink.pathname === editor.pathname &&
        titleLink.hash === "#a/Share+this+card+%2F+%2B+%23/+/+/+/",
      "Share links escape edited text and use plus markers for default text",
    );
    await evaluate(`${title}.focus()`);
    await evaluate('setValue(field("Vertical offset (px)"), 2)');
    await waitFor(`new URL(${shareInput}.value).hash.split("/")[0].length === 3`);
    await waitFor(`location.href === ${shareInput}.value`);
    assert(
      await evaluate(`window.restoreReplaceState();
        window.shareUrlWrites.length === 1 && window.shareUrlWrites[0] === ${shareInput}.value`),
      "A burst of edits replaces the address once with the latest share URL",
    );
    assert(
      await evaluate(`history.length === ${historyLength} && document.activeElement === ${title}`),
      "Editing updates the address bar without adding history entries or moving focus",
    );
    const shared = new URL(await evaluate<string>(`${shareInput}.value`));
    await send("Browser.grantPermissions", { origin: editor.origin, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
    await evaluate(`${copyImageButton}.focus()`);
    await key("Tab");
    assert(await evaluate(`document.activeElement === ${saveButton}`), "Save PNG follows Copy image in the compact toolbar");
    await key("Tab");
    assert(await evaluate(`document.activeElement === ${shareInput}`), "The share field follows the two image buttons");
    await key("Tab");
    assert(await evaluate(`document.activeElement === ${copyButton}`), "The share field leads to Copy in the keyboard order");
    await key("Enter");
    await waitFor('document.querySelector("header [role=status]").textContent === "Share link copied."');
    assert((await evaluate("navigator.clipboard.readText()")) === shared.href, "Copy writes the current share URL to the clipboard");
    const shareSuccessMask = await evaluate<string>(`getComputedStyle(${copyButton}.firstElementChild).maskImage`);
    await saveScreenshot("copied-mobile.png");

    await evaluate(canvasSetup);
    const imageCopyIcon = `getComputedStyle(${copyImageButton}.firstElementChild)`;
    const imageIdleMask = await evaluate<string>(`${imageCopyIcon}.maskImage`);
    await evaluate(`${copyImageButton}.focus()`);
    await key("Enter");
    await waitFor(`${copyImageButton}.disabled === false`);
    assert(
      shareSuccessMask !== "none" &&
        shareSuccessMask !== imageIdleMask &&
        (await evaluate(`${imageCopyIcon}.maskImage`)) === shareSuccessMask,
      "Copy image shows the same success icon as Copy share link",
    );
    assert(
      await evaluate(`(async () => {
        const [item] = await navigator.clipboard.read();
        return item?.types.includes("image/png") && pngMatchesPreview({ blob: await item.getType("image/png") });
      })()`),
      "Copy image writes a PNG matching the edited card preview",
    );
    await waitFor(`${imageCopyIcon}.maskImage === ${JSON.stringify(imageIdleMask)}`);
    await evaluate('navigator.clipboard.write = () => Promise.reject(new DOMException("Clipboard denied", "NotAllowedError"))');
    await evaluate(`${copyImageButton}.click()`);
    const statuses = '[...document.querySelectorAll("figcaption [role=status]")]';
    const titleWarning = `${statuses}.some(row => row.textContent === "Shorten the title to fit the header at full size.")`;
    await waitFor(`${saveButton}.disabled === false && ${statuses}.some(row => row.textContent.includes("Could not copy the image."))`);
    const imageErrorMask = await evaluate<string>(`${imageCopyIcon}.maskImage`);
    assert(
      imageErrorMask !== "none" &&
        imageErrorMask !== imageIdleMask &&
        (await evaluate(`${imageCopyIcon}.color !== getComputedStyle(${copyImageButton}).color`)),
      "A failed image copy shows a colored warning icon",
    );
    await evaluate('setValue(field("Title"), "W".repeat(90))');
    await waitFor(titleWarning);
    assert((await evaluate(`${imageCopyIcon}.maskImage`)) === imageIdleMask, "Editing the card clears the failed copy icon");

    await evaluate(`navigator.clipboard.write = () => new Promise((resolve, reject) => {
      window.rejectClipboard = () => reject(new DOMException("Clipboard denied", "NotAllowedError"));
    });
    ${copyImageButton}.click()`);
    await waitFor('typeof window.rejectClipboard === "function"');
    await evaluate('setValue(field("Title"), "W".repeat(89))');
    await frames();
    await evaluate("window.rejectClipboard()");
    await waitFor(`${saveButton}.disabled === false`);
    assert(await evaluate(titleWarning), "A late image copy failure leaves the newer card's title warning visible");
    assert((await evaluate(`${imageCopyIcon}.maskImage`)) === imageIdleMask, "A late failure leaves the newer card's copy icon idle");
    await evaluate("delete navigator.clipboard.write");

    await evaluate('setValue(field("Title"), "My local draft")');
    await frames();
    await waitFor(`${canUnload} && location.href === ${shareInput}.value`);
    await send("Page.navigate", { url: shared.href });
    await waitFor(`${title}?.value === ${sharedTitle} && ${saveButton}?.disabled === false`);
    await evaluate(controls);
    assert(
      await evaluate(`${canUnload} && field("Vertical offset (px)").value === "2"`),
      "Opening a share link restores the card and its exact offset",
    );
    assert(await evaluate(sharedPreview), "The preview explains that editing replaces the local draft");
    assert(
      (await evaluate(`new Promise((resolve, reject) => {
        const open = indexedDB.open("guidepost");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const read = db.transaction("referenceCardDrafts").objectStore("referenceCardDrafts").get("current");
          read.onerror = () => { db.close(); reject(read.error); };
          read.onsuccess = () => { db.close(); resolve(read.result.draft.card.title); };
        };
      })`)) === "My local draft",
      "Opening the shared card leaves the existing local draft intact",
    );
    await evaluate(`window.sharedTitleInput = ${title}; setSelect("Body background", "Custom")`);
    await waitFor(`${shareInput}.hasAttribute("aria-describedby")`);
    assert(
      await evaluate(`(() => {
        const help = document.getElementById(${shareInput}.getAttribute("aria-describedby"));
        return help?.closest("figcaption .status") && help.textContent === "Share links use Paper for custom backgrounds.";
      })()`),
      "The custom background notice appears below the preview and describes the share field",
    );
    await waitFor(`!${sharedPreview} && ${canUnload}`);
    await frames();
    assert(
      await evaluate(`location.href === ${JSON.stringify(shared.href)} && ${title} === window.sharedTitleInput`),
      "The first edit saves the card without changing its share URL or remounting the editor",
    );

    await reload();
    await waitFor(`${title}?.value === ${sharedTitle} && ${saveButton}?.disabled === false`);
    await evaluate(controls);
    assert(
      await evaluate(`!${sharedPreview} && field("Body background", "select").value === "Custom"`),
      "Reload restores the adopted draft, including its background setting outside the share URL",
    );
    await evaluate('setValue(field("Title"), "Adopted draft")');
    await waitFor(`${canUnload} && location.href === ${shareInput}.value && location.hash.includes("Adopted+draft")`);
    const draftLink = await evaluate<string>("location.href");
    await send("Page.navigate", { url: shared.href });
    await waitFor(`${title}?.value === ${sharedTitle} && ${sharedPreview}`);
    await send("Page.navigate", { url: editor.href + "#a/%ZZ" });
    await waitFor(`${title}?.value === "Adopted draft"`);
    assert(
      await evaluate(`(() => {
        const alerts = [...document.querySelectorAll("figcaption .status [role=alert]")];
        const error = alerts.find(alert => alert.textContent === "This share link could not be opened.");
        return error && error.getBoundingClientRect().top >= document.querySelector("canvas").getBoundingClientRect().bottom &&
          getComputedStyle(error).color === getComputedStyle(alerts[0]).color &&
          getComputedStyle(error).color !== getComputedStyle(error.parentElement).color;
      })()`),
      "An invalid fragment keeps the saved draft and uses the preview’s error styling below the card",
    );

    await waitFor(`location.href === ${JSON.stringify(draftLink)}`);
    await evaluate(`window.confirm = () => true; location.href = ${JSON.stringify(shared.href)};`);
    await waitFor(`${title}?.value === ${sharedTitle}`);
    await evaluate("history.back()");
    await waitFor(`location.href === ${JSON.stringify(draftLink)} && ${title}?.value === "Adopted draft"`);
    assert(await evaluate(`!${sharedPreview}`), "Going back to the draft URL restores the local editing session");

    await send("Page.navigate", { url: new URL("/kdm/icons/", base).href });
    await waitFor(`${iconCopyButton} && !${iconCopyButton}.disabled`);
    await evaluate(`document.querySelector('input[type="search"]').value = 'activation';
      document.querySelector('input[type="search"]').dispatchEvent(new Event('input', { bubbles: true }));`);
    await waitFor('document.querySelectorAll("main .copy-button").length === 3');
    assert((await evaluate(copyFieldStyle(iconCopyButton))) === editorCopyStyle, "The font page uses the editor’s joined copy field");
    assert(
      await evaluate(`(() => {
        const button = ${iconCopyButton};
        const field = button.previousElementSibling;
        const watermark = button.closest("li").querySelector(".glyph-watermark");
        return field.readOnly && field.value === ":activation:" && watermark.textContent === "q" &&
          Number(getComputedStyle(watermark).opacity) < 0.35 && document.documentElement.scrollWidth === innerWidth;
      })()`),
      "The icon tile shows its shortcode in the field and its raw character as a faint watermark",
    );
    await saveScreenshot("font-mobile.png");
    await evaluate(`${iconCopyButton}.previousElementSibling.focus()`);
    await key("Tab");
    assert(await evaluate(`document.activeElement === ${iconCopyButton}`), "The shortcode field leads to its copy button");
    await evaluate(denyClipboard);
    await key("Enter");
    await waitFor(`${iconCopyButton}.firstElementChild.classList.contains("copy-error")`);
    await evaluate("delete navigator.clipboard.writeText");
    await key("Enter");
    await waitFor(`${iconCopyButton}.nextElementSibling?.textContent === "Icon shortcode copied."`);
    assert((await evaluate("navigator.clipboard.readText()")) === ":activation:", "Copy on the font page includes both colons");
    await saveScreenshot("font-copied-mobile.png");
    await evaluate(`const custom = document.querySelector(".label-input input");
      custom.value = "a7";
      custom.dispatchEvent(new Event("input", { bubbles: true }));`);
    await waitFor('document.querySelector(\'input[aria-label="armor A7 shortcode"]\')?.value === ":armor-a7:"');
    const customDeckCopy = "document.querySelector('button[aria-label=\"Copy deck A7 shortcode\"]')";
    assert(
      await evaluate(`${customDeckCopy}.previousElementSibling.value === ":deck-a7:"`),
      "The custom armor and deck fields track the entered label",
    );
    await evaluate(`${customDeckCopy}.focus()`);
    await key("Enter");
    await waitFor(`${customDeckCopy}.nextElementSibling?.textContent === "Icon shortcode copied."`);
    assert((await evaluate("navigator.clipboard.readText()")) === ":deck-a7:", "Copy on a custom icon includes its label");
    await viewport(1280);
    await evaluate(`const filter = document.querySelector('input[type="search"]');
      filter.value = "";
      filter.dispatchEvent(new Event("input", { bubbles: true }));
      scrollTo({top: 0, behavior: "instant"});`);
    await frames();
    await saveScreenshot("font-desktop.png");

    await send("Page.navigate", { url: shared.href });
    await waitFor(`${saveButton}?.disabled === false`);
    await evaluate(controls);
    await evaluate(`(() => {
      const ctx = document.querySelector("canvas").getContext("2d");
      const fillText = ctx.fillText;
      window.drawnIconLabels = new Set();
      ctx.fillText = function(text, ...args) {
        if (this.textAlign === "center") drawnIconLabels.add(text);
        fillText.call(this, text, ...args);
      };
      setValue(field("Subtitle"), ":deck-a7:");
      setValue(field("Body", "textarea"), ":armor-10:");
    })()`);
    await waitFor('drawnIconLabels.has("A7") && drawnIconLabels.has("10")');
    await saveScreenshot("custom-icons-on-card.png");

    const shareCopyError = JSON.stringify("Could not copy the link. Select it to copy manually.");
    const shareCopyIcon = `getComputedStyle(${copyButton}.firstElementChild)`;
    const idleCopyMask = JSON.stringify(await evaluate(`${shareCopyIcon}.maskImage`));
    await evaluate(denyClipboard);
    await activate("Copy share link");
    await waitFor(`document.querySelector("figcaption .status").textContent.includes(${shareCopyError})`);
    assert(
      await evaluate(`${shareCopyIcon}.maskImage !== "none" && ${shareCopyIcon}.maskImage !== ${idleCopyMask} &&
        ${shareCopyIcon}.color !== getComputedStyle(${copyButton}).color`),
      "A failed clipboard write replaces the copy icon with a visible error icon",
    );
    await saveScreenshot("copy-error.png");
    await evaluate("delete navigator.clipboard.writeText");
    await activate("Copy share link");
    await waitFor('document.querySelector("header [role=status]").textContent === "Share link copied."');
    assert(
      await evaluate(`!document.querySelector("figcaption .status").textContent.includes(${shareCopyError})`),
      "A successful retry clears the copy error",
    );
    await activate("Open menu");
    await activateMenuButton("Notification log");
    assert(
      await evaluate(
        `[...document.querySelectorAll('dialog[open] li[data-kind="error"] p')].filter(message => message.textContent === ${shareCopyError}).length === 1`,
      ),
      "The notification log records the copy error once",
    );
  },
);
