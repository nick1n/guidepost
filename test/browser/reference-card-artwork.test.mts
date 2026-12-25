import { preview } from "vite";
import { ARMOR_BANNER_ARTWORK_PATH, RECIPE_ARTWORK_PATH } from "#lib/constants.ts";
import { runBrowser } from "./support/harness.mts";
import { canvasSetup, controls, saveButton } from "./support/reference-card.mts";

let serveArmorArtwork = true;
const server = await preview({
  preview: { host: "127.0.0.1", port: 0 },
  plugins: [
    {
      name: "test-armor-artwork-availability",
      configurePreviewServer(server) {
        server.middlewares.use((request, response, next) => {
          if (serveArmorArtwork || !request.url?.split("?")[0].endsWith(`/${ARMOR_BANNER_ARTWORK_PATH}`)) return next();
          response.statusCode = 503;
          response.end();
        });
      },
    },
  ],
});
try {
  const base = server.resolvedUrls?.local[0];
  if (!base) throw new Error("The production preview server has no local URL.");
  const recipeAtlas = new URL(RECIPE_ARTWORK_PATH, base).href;
  const armorAtlas = new URL(ARMOR_BANNER_ARTWORK_PATH, base).href;
  const cached = `caches.match(${JSON.stringify(recipeAtlas)}, {ignoreSearch:true}).then(Boolean)`;
  const retryAssets = "document.querySelector('button[aria-label=\"Retry preview assets\"]')";
  const retryDraft = '[...document.querySelectorAll(".status button")].find(button => button.textContent.trim() === "Retry loading")';
  const retryButton = "document.querySelector('button[aria-label=\"Retry recipe backgrounds\"]')";
  const ready = `${saveButton}?.disabled === false`;
  const previewHasPixels = "document.querySelector('canvas').getContext('2d').getImageData(336, 336, 1, 1).data[3] > 0";

  await runBrowser(
    { name: "reference-card-artwork", diagnostics: "document.body.innerText", base },
    async ({ base, send, waitFor, evaluate, assert, activate, menuButton, settle }) => {
      await send("Network.enable");
      await send("Network.setBypassServiceWorker", { bypass: true });
      await send("Network.setBlockedURLs", { urls: [new URL("kdm/edit/template-layers.png", base).href, recipeAtlas] });
      await send("Page.addScriptToEvaluateOnNewDocument", {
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
      await send("Page.navigate", { url: new URL("kdm/edit/", base).href });
      await waitFor(`Boolean(${retryDraft}) && Boolean(${retryAssets})`);
      assert(
        await evaluate(`
          document.querySelector(".status").textContent.includes("Could not open the saved card draft.") &&
            document.querySelector(".status").textContent.includes("Could not load the card preview.")
        `),
        "Draft loading and preview artwork failures show both messages and retry actions",
      );
      await activate("Open menu");
      assert(await evaluate(`${menuButton("Export card")}?.disabled === false`), "Editable export remains available with both failures");
      await activate("Close menu");
      await settle("dialog[data-swipe-ignore]");
      await evaluate(`${retryDraft}.click()`);
      await evaluate(controls);
      await waitFor(`!${retryDraft} && field("Title")?.matches(":enabled")`);
      assert(await evaluate(`Boolean(${retryAssets})`), "Draft recovery leaves the artwork recovery action available");
      await evaluate('setValue(field("Title"), "Edited while preview unavailable")');
      assert(
        await evaluate(`${saveButton}.disabled && !(${previewHasPixels})`),
        "A shared artwork failure leaves editing available with a blank preview",
      );

      await send("Network.setBlockedURLs", { urls: [recipeAtlas] });
      await send("Network.setBypassServiceWorker", { bypass: false });
      await evaluate(`${retryAssets}.click()`);
      await waitFor(`${ready} && !!navigator.serviceWorker.controller`);
      assert(
        await evaluate(`field("Title").value === "Edited while preview unavailable" && !${retryAssets}`),
        "Retry restores the preview without reloading or losing edits",
      );
      assert(await evaluate(previewHasPixels), "The standard card is drawn before switching backgrounds");

      await evaluate('setSelect("Body background", "Beacon Shield")');
      await waitFor(retryButton);
      assert(await evaluate(`${saveButton}.disabled`), "An unavailable recipe atlas disables recipe export");
      assert(!(await evaluate(previewHasPixels)), "An unavailable recipe atlas clears the previous card from the canvas");

      await evaluate('setSelect("Body background", "Paper")');
      await waitFor(ready);
      assert(!(await evaluate(retryButton)), "A recipe download failure leaves standard backgrounds usable");

      await send("Network.setBlockedURLs", { urls: [] });
      await send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 500,
        downloadThroughput: -1,
        uploadThroughput: -1,
      });
      await evaluate('setSelect("Body background", "Beacon Shield")');
      await waitFor(retryButton);
      await evaluate(`${retryButton}.click()`);
      await waitFor('document.querySelector(".status")?.textContent.includes("Loading recipe background…")');
      assert(await evaluate(`${saveButton}.disabled`), "The recipe background loading message appears while export is disabled");
      assert(!(await evaluate(previewHasPixels)), "The preview stays clear while recipe artwork loads");
      await waitFor(ready);
      await waitFor(cached);
      assert(!(await evaluate(retryButton)), "Retry loads the artwork and restores recipe export");
      assert(await evaluate(previewHasPixels), "The recipe card is drawn when the artwork is ready");

      await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
      assert(
        await evaluate(`fetch(${JSON.stringify(recipeAtlas)}, { cache: "no-store" }).then(response => response.ok)`),
        "The service worker serves the cached recipe atlas offline",
      );
    },
  );

  await runBrowser(
    { name: "reference-card-artwork-on-demand", diagnostics: "document.body.innerText", base },
    async ({ base, send, waitFor, evaluate, assert, frames }) => {
      const requests = "window.recipeRequests";
      await send("Page.addScriptToEvaluateOnNewDocument", {
        source: `
          window.recipeRequests = 0;
          const fetchAsset = window.fetch;
          window.fetch = (input, init) => {
            const url = new URL(input instanceof Request ? input.url : input, location.href);
            if (url.href === ${JSON.stringify(recipeAtlas)}) window.recipeRequests++;
            return fetchAsset(input, init);
          };
        `,
      });
      await send("Page.navigate", { url: new URL("kdm/edit/", base).href });
      await waitFor(`${ready} && !!navigator.serviceWorker.controller`);
      assert(!(await evaluate(cached)) && (await evaluate(requests)) === 0, "Opening the editor leaves the recipe atlas unloaded");

      await evaluate(canvasSetup);
      await evaluate('field("Title").focus()');
      await evaluate('setValue(field("Title"), "New title")');
      await evaluate('[...document.querySelectorAll("summary")].find(summary => summary.textContent.includes("Body appearance")).click()');
      await evaluate('setSelect("Body background", "Disorder")');
      await evaluate("saveCardPng()");
      await frames();
      assert(
        !(await evaluate(cached)) && (await evaluate(requests)) === 0,
        "Focusing and editing the title, changing standard backgrounds, and saving leave the recipe atlas unloaded",
      );

      await evaluate('setSelect("Body background", "Beacon Shield")');
      await waitFor(`${requests} > 0 && ${ready}`);
      await waitFor(cached);
      assert((await evaluate(requests)) === 1, "The first recipe background selection loads the atlas once");
      assert(await evaluate(previewHasPixels), "The downloaded artwork renders the recipe preview");

      await evaluate('setSelect("Body background", "Screaming Nukealope")');
      await frames();
      assert((await evaluate(requests)) === 1, "Changing recipe backgrounds reuses the loaded atlas");

      const armorCached = `caches.match(${JSON.stringify(armorAtlas)}, {ignoreSearch:true}).then(Boolean)`;
      const retryArmor = "document.querySelector('button[aria-label=\"Retry armor banners\"]')";
      assert(!(await evaluate(armorCached)), "The service worker leaves armor artwork out of the installed shell");
      serveArmorArtwork = false;
      await evaluate('setSelect("Ribbon banner", "Black Lion Armor (female)")');
      await waitFor(retryArmor);
      assert(await evaluate(`${saveButton}.disabled`), "An unavailable armor banner disables export");
      serveArmorArtwork = true;
      await evaluate(`${retryArmor}.click()`);
      await waitFor(`${ready} && (${armorCached})`);
      assert(await evaluate(previewHasPixels), "Retry renders the banner with the selected recipe background");
      await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
      assert(
        await evaluate(`fetch(${JSON.stringify(armorAtlas)}, { cache: "no-store" }).then(response => response.ok)`),
        "The service worker serves the cached armor atlas offline",
      );
    },
  );
} finally {
  await server.close();
}
