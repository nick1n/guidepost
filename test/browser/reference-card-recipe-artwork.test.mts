import { preview } from "vite";
import { recipeArtworkPath } from "#lib/kdm/edit/recipe-backgrounds.ts";
import { runBrowser } from "./support/harness.mts";
import { canvasSetup, controls, saveButton } from "./support/reference-card.mts";

const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
try {
  const base = server.resolvedUrls?.local[0];
  if (!base) throw new Error("The production preview server has no local URL.");
  const recipeAtlas = new URL(recipeArtworkPath, base).href;
  const cached = `caches.match(${JSON.stringify(recipeAtlas)}).then(Boolean)`;
  const retryAssets = "document.querySelector('button[aria-label=\"Retry preview assets\"]')";
  const retryButton = "document.querySelector('button[aria-label=\"Retry recipe backgrounds\"]')";
  const ready = `${saveButton}?.disabled === false`;
  const previewHasPixels = "document.querySelector('canvas').getContext('2d').getImageData(336, 336, 1, 1).data[3] > 0";

  await runBrowser(
    { name: "reference-card-recipe-artwork", diagnostics: "document.body.innerText", base },
    async ({ base, send, waitFor, evaluate, assert }) => {
      await send("Network.enable");
      await send("Network.setBypassServiceWorker", { bypass: true });
      await send("Network.setBlockedURLs", { urls: [new URL("kdm/edit/template-layers.png", base).href, recipeAtlas] });
      await send("Page.navigate", { url: new URL("kdm/edit/", base).href });
      await waitFor(retryAssets);
      await evaluate(controls);
      await waitFor('field("Title")?.matches(":enabled")');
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

      await evaluate('setSelect("Body background", "beacon-shield")');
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
      await evaluate('setSelect("Body background", "beacon-shield")');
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
    { name: "reference-card-recipe-preload", diagnostics: "document.body.innerText", base },
    async ({ base, send, waitFor, evaluate, assert, frames }) => {
      const requests = `performance.getEntriesByName(${JSON.stringify(recipeAtlas)}).length`;
      await send("Page.navigate", { url: new URL("kdm/edit/", base).href });
      await waitFor(`${ready} && !!navigator.serviceWorker.controller`);
      assert(!(await evaluate(cached)) && (await evaluate(requests)) === 0, "Opening the editor leaves the recipe atlas unloaded");

      await evaluate(canvasSetup);
      await evaluate("saveCardPng()");
      await frames();
      assert((await evaluate(requests)) === 0, "Saving a standard card does not load recipe artwork");

      await evaluate('field("Title").focus()');
      await waitFor(requests);
      await waitFor(cached);
      assert(
        await evaluate(`${ready} && !${retryButton}`),
        "Focusing an editor field warms the atlas while standard export stays available",
      );

      await evaluate('setValue(field("Title"), "New title"); setSelect("Body background", "beacon-shield")');
      await waitFor(ready);
      assert((await evaluate(requests)) === 1, "Selecting a recipe background reuses the artwork request");
      assert(await evaluate(previewHasPixels), "The warmed artwork renders the recipe preview");

      await evaluate('setSelect("Body background", "screaming-nukealope")');
      await frames();
      assert((await evaluate(requests)) === 1, "Changing recipe backgrounds reuses the loaded atlas");
    },
  );
} finally {
  await server.close();
}
