import { preview } from "vite";
import { runBrowser } from "../support/harness.mts";

const server = await preview({ preview: { host: "127.0.0.1", port: 4193 } });
try {
  const url = server.resolvedUrls?.local[0];
  if (!url) throw new Error("Missing local preview URL");
  const base = new URL(server.config.base, url).href;
  await runBrowser(
    { name: "worker-registration", base, diagnostics: "location.href" },
    async ({ base, send, waitFor, evaluate, assert }) => {
      // Change the document URL before SvelteKit's load listener runs, as an early client navigation would.
      const tracks = new URL("kdm/tracks/", base).href;
      await send("Page.addScriptToEvaluateOnNewDocument", {
        source: `{
          const replace = history.replaceState.bind(history);
          addEventListener("load", () => replace(history.state, "", ${JSON.stringify(tracks)}), { once: true });
        }`,
      });
      await send("Page.navigate", { url: base.href });
      await waitFor(`location.href === ${JSON.stringify(tracks)}`);
      await waitFor("navigator.serviceWorker.controller?.state === 'activated'", 30000);
      const worker = new URL("service-worker.js", base).href;
      assert(
        await evaluate(`navigator.serviceWorker.controller.scriptURL === ${JSON.stringify(worker)}`),
        "Early navigation uses the app worker",
      );
      assert(
        await evaluate(
          `navigator.serviceWorker.getRegistrations().then(list => list.length === 1 && list[0].scope === ${JSON.stringify(base.href)})`,
        ),
        "Only the application scope is registered",
      );
      assert(
        await evaluate(`caches.match(${JSON.stringify(tracks)}).then(response => response?.ok)`),
        "The worker cached the destination page",
      );
    },
  );
} finally {
  await server.close();
}
