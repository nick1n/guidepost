import { createServer } from "vite";
import { runBrowser } from "../support/harness.mts";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
try {
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  if (!url) throw new Error("Development server did not start");
  await runBrowser(
    { name: "offline-downloads-dev", base: url, diagnostics: "document.body.innerText" },
    async ({ base, send, waitFor, evaluate, activate, activateMenuButton, assert }) => {
      await send("Page.navigate", { url: base.href });
      await waitFor("document.documentElement?.hasAttribute('data-glass')", 30000);
      await activate("Open menu");
      await activateMenuButton("Site settings");
      await activateMenuButton("Download for offline use");
      const help = "document.querySelector('.offline-settings .help')?.textContent";
      await waitFor(`/Ready for offline use|interrupted|unavailable/.test(${help})`, 60000);
      assert(await evaluate(`${help}.includes('Ready for offline use')`), "Development download completes");
      await send("Network.enable");
      await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      assert(
        await evaluate(`fetch(new URL("kdm/tracks/000.png", ${JSON.stringify(base.href)}),{cache:"no-store"}).then(r=>r.ok)`),
        "Development worker serves downloaded artwork offline",
      );
    },
  );
} finally {
  await server.close();
}
