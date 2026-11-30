import { preview } from "vite";
import { recipeArtworkPath } from "#lib/kdm/edit/recipe-backgrounds.ts";
import { runBrowser } from "./support/harness.mts";
import { controls, saveButton } from "./support/reference-card.mts";

const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
try {
  const base = server.resolvedUrls?.local[0];
  if (!base) throw new Error("The production preview server has no local URL.");
  const recipeAtlas = new URL(recipeArtworkPath, base).href;
  const cached = `caches.match(${JSON.stringify(recipeAtlas)}).then(Boolean)`;
  const retryButton = "document.querySelector('button[aria-label=\"Retry recipe backgrounds\"]')";
  const ready = `${saveButton}?.disabled === false`;

  await runBrowser(
    { name: "reference-card-recipe-artwork", diagnostics: "document.body.innerText", base },
    async ({ base, send, waitFor, evaluate, assert }) => {
      await send("Network.enable");
      await send("Page.navigate", { url: new URL("kdm/edit/", base).href });
      await waitFor(`${ready} && !!navigator.serviceWorker.controller`);
      await evaluate(controls);
      assert(!(await evaluate(cached)), "The service worker does not precache the recipe atlas");

      await send("Network.setBlockedURLs", { urls: [recipeAtlas] });
      await evaluate('setSelect("Body background", "Settlement")');
      await waitFor(retryButton);
      assert(await evaluate(`${saveButton}.disabled`), "An unavailable recipe atlas disables recipe export");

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
      await evaluate('setSelect("Body background", "Settlement")');
      await waitFor(retryButton);
      await evaluate(`${retryButton}.click()`);
      await waitFor('document.querySelector(".status")?.textContent.includes("Loading recipe background…")');
      assert(await evaluate(`${saveButton}.disabled`), "The recipe background loading message appears while export is disabled");
      await waitFor(ready);
      await waitFor(cached);
      assert(!(await evaluate(retryButton)), "Retry loads the artwork and restores recipe export");

      await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
      assert(
        await evaluate(`fetch(${JSON.stringify(recipeAtlas)}, { cache: "no-store" }).then(response => response.ok)`),
        "The service worker serves the cached recipe atlas offline",
      );
    },
  );
} finally {
  await server.close();
}
