import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { preview } from "vite";
import { runBrowser } from "../support/harness.mts";

const hunt = "kdm/hunts/ccg/ccg-0.png";
const tracks = "kdm/tracks/000.png";
const pdf = "kdm/tracks/tracks-of-death-v4.pdf";
const cardSamples = [hunt, tracks, pdf];
const extras = [
  { path: "kdm/collection/", file: "kdm/collection/index.html", type: "collection" },
  { path: "kdm/icons/", file: "kdm/icons/index.html", type: "icons" },
  { path: "kdm/catalog/data.json", file: "kdm/catalog/data.json", type: "catalog" },
  { path: "kdm/catalog/shop-listing-descriptions.json?v=example", file: "kdm/catalog/shop-listing-descriptions.json", type: "listings" },
  { path: "kdm/edit/recipe-crests.png", file: "kdm/edit/recipe-crests.png", type: "image" },
  { path: "kdm/edit/armor-banners.png", file: "kdm/edit/armor-banners.png", type: "image" },
];

let interruptPdf: (() => void) | undefined;
let pausePdf = true;
let pdfAborted = false;
let blockDownloads = false;
const server = await preview({
  preview: { host: "127.0.0.1", port: 4197 },
  plugins: [
    {
      name: "pause-offline-download",
      configurePreviewServer({ middlewares }) {
        middlewares.use((request, response, next) => {
          const path = request.url?.split("?")[0];
          if (
            blockDownloads &&
            [...cardSamples, ...extras.map(({ path }) => path.split("?")[0])].some((asset) => path?.endsWith(`/${asset}`))
          ) {
            response.writeHead(503).end();
          } else if (pausePdf && path?.endsWith(`/${pdf}`)) {
            response.on("close", () => {
              if (!response.writableEnded) {
                pdfAborted = true;
                interruptPdf = undefined;
              }
            });
            interruptPdf = () => {
              interruptPdf = undefined;
              response.writeHead(503).end();
            };
          } else {
            next();
          }
        });
      },
    },
  ],
});

const status = "document.querySelector('.offline-settings .help')?.textContent";
const ready = `${status}?.includes('Ready for offline use.')`;
const diagnostics = "JSON.stringify({url:location.href, online:navigator.onLine, text:document.body.innerText})";

try {
  const url = server.resolvedUrls?.local[0];
  if (!url) throw new Error("Missing local preview URL");
  const base = new URL(server.config.base, url).href;
  const cardUrls = cardSamples.map((path) => new URL(path, base).href);
  const extraUrls = extras.map(({ path, type }) => ({ url: new URL(path, base).href, type }));
  const cardFiles = ["build/kdm/hunts", "build/kdm/tracks"].flatMap((directory) =>
    readdirSync(directory, { recursive: true, withFileTypes: true })
      .filter((file) => file.isFile() && /\.(png|jpg|pdf)$/.test(file.name))
      .map((file) => join(file.parentPath, file.name)),
  );
  const bytes = [...cardFiles, ...extras.map(({ file }) => join("build", file))].reduce((sum, file) => sum + statSync(file).size, 0);
  const showsDownloadSize = `${status}?.includes('${Math.round(bytes / 1_000_000)} MB')`;
  const assetsInCache = (urls: string[]) => `caches.keys().then(async names => {
    const paths = [];
    for (const name of names) {
      const cache = await caches.open(name);
      paths.push(...(await cache.keys()).map(request => new URL(request.url).pathname));
    }
    return ${JSON.stringify(urls.map((asset) => new URL(asset).pathname))}.filter(path => paths.includes(path)).length;
  })`;
  const cardsInCache = assetsInCache(cardUrls);
  const libraryInCache = assetsInCache([...cardUrls, ...extraUrls.map(({ url }) => url)]);
  const openSettings = async ({ evaluate, activate, activateMenuButton, waitFor }: Parameters<Parameters<typeof runBrowser>[1]>[0]) => {
    await waitFor("document.documentElement?.hasAttribute('data-glass')");
    if (!(await evaluate("document.querySelector('dialog[data-swipe-ignore]')?.open"))) await activate("Open menu");
    await activateMenuButton("Site settings");
  };

  await runBrowser({ name: "offline-downloads", base, diagnostics }, async (browser) => {
    const {
      base,
      send,
      reload,
      waitForDocumentAfter,
      evaluate,
      waitFor,
      assert,
      viewport,
      frames,
      key,
      menuButton,
      activateMenuButton,
      saveScreenshot,
    } = browser;
    const download = menuButton("Download for offline use");
    const cancel = menuButton("Cancel download");
    const resume = menuButton("Resume download");
    const remove = menuButton("Remove offline downloads");
    async function deleteFromDevice(choice: string) {
      await activateMenuButton("Delete saved data…");
      const action = `[...document.querySelectorAll('dialog[open] button')].find(button => button.textContent.trim() === '${choice}')`;
      await waitFor(action);
      await waitForDocumentAfter(() => evaluate(`${action}.click()`));
      await waitFor("document.querySelector('[data-menu-trigger]')");
    }
    const geometry = new Map<number, number>();
    async function capture(state: string) {
      for (const width of [390, 1280]) {
        await viewport(width, 844);
        await frames();
        await evaluate("document.querySelector('.offline-settings').scrollIntoView({ block: 'center', behavior: 'instant' })");
        const height = await evaluate<number>(`(() => {
            const button = document.querySelector('.offline-settings button');
            const bounds = button.getBoundingClientRect();
            const field = button.parentElement.getBoundingClientRect();
            return bounds.left >= 0 && bounds.right <= innerWidth && bounds.top >= 0 && bounds.bottom <= innerHeight &&
              bounds.width === field.width ? button.closest('.offline-settings').getBoundingClientRect().height : 0;
          })()`);
        assert(height, `Offline download control fits at ${width}px during ${state}`);
        if (state === "idle") geometry.set(width, height);
        else assert(height === geometry.get(width), `Offline download control keeps its height at ${width}px during ${state}`);
        await saveScreenshot(`${state}-${width}.png`);
      }
    }

    await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await viewport(390, 844);
    await send("Page.navigate", { url: base.href });
    await waitFor("navigator.serviceWorker.controller?.state === 'activated'", 30000);
    await openSettings(browser);
    await waitFor(`${download}?.getAttribute('aria-disabled') === 'false'`);
    assert((await evaluate(libraryInCache)) === 0, "An ordinary browser visit leaves the offline library undownloaded");
    assert(await evaluate(showsDownloadSize), "Idle help shows the download size");
    await capture("idle");

    await evaluate(`${download}.focus()`);
    await key("Enter");
    await waitFor(async () => Boolean(interruptPdf), 60000);
    await waitFor(`${status}?.includes('Downloading') && /[1-9]\\d* of \\d+ files/.test(${status})`);
    assert(
      await evaluate(`document.activeElement === ${cancel} && ${cancel}.getAttribute('aria-disabled') === 'false'`),
      "Cancel stays enabled and keeps keyboard focus while downloading",
    );
    assert(
      await evaluate(`getComputedStyle(${cancel}).backgroundImage.includes('linear-gradient(')`),
      "The Cancel download button displays download progress",
    );
    await capture("downloading");

    await activateMenuButton("Cancel download");
    await waitFor(`${resume}?.getAttribute('aria-disabled') === 'false'`);
    assert(
      await evaluate(`${remove}?.getAttribute('aria-disabled') !== 'true' && !!${remove}`),
      "Partial downloads can be removed without finishing",
    );
    await waitFor(async () => pdfAborted);
    assert(pdfAborted, "Cancel stops the in-flight PDF request");
    assert((await evaluate(cardsInCache)) === 2, "Cancellation retains downloaded artwork and leaves the pending PDF uncached");
    await deleteFromDevice("Delete saved data only");
    await openSettings(browser);
    await waitFor(`${resume}?.getAttribute('aria-disabled') === 'false'`);
    assert((await evaluate(cardsInCache)) === 2, "Deleting only saved data preserves partial downloads and the option to resume");

    await activateMenuButton("Resume download");
    await waitFor(async () => Boolean(interruptPdf), 60000);
    pausePdf = false;
    interruptPdf?.();
    const retry = menuButton("Retry download");
    await waitFor(`${retry}?.getAttribute('aria-disabled') === 'false'`);
    assert(await evaluate(`${status}?.includes('Download interrupted')`), "A missing file offers a retry");
    await activateMenuButton("Retry download");
    await waitFor(ready, 60000);
    await waitFor(`${remove}?.getAttribute('aria-disabled') === 'false'`);
    await capture("ready");

    await send("Network.enable");
    await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    blockDownloads = true;
    await reload();
    await waitFor("!navigator.onLine");
    await openSettings(browser);
    await waitFor(ready);
    assert(
      await evaluate(`Promise.all(${JSON.stringify(cardUrls)}.map(async (url, index) => {
          const response = await fetch(url, { cache: "no-store" });
          if (!response.ok) return false;
          const blob = await response.blob();
          if (index === 2) return (await blob.slice(0, 5).text()) === "%PDF-";
          const bitmap = await createImageBitmap(blob);
          const valid = bitmap.width > 0 && bitmap.height > 0;
          bitmap.close();
          return valid;
        })).then(results => results.every(Boolean))`),
      "Hunt and Tracks artwork and the PDF open offline after reload",
    );
    for (const { url, type } of extraUrls) {
      assert(
        await evaluate(`(async () => {
          const response = await fetch(${JSON.stringify(url)}, { cache: "no-store" });
          if (!response.ok) return false;
          switch (${JSON.stringify(type)}) {
            case "collection": return (await response.text()).includes("<title>Collection | Guidepost</title>");
            case "icons": return (await response.text()).includes("<title>Guidepost | KD Icons font test</title>");
            case "catalog": return Object.keys((await response.json()).content).length > 0;
            case "listings": return Object.keys((await response.json()).listings).length > 0;
            case "image": {
              const bitmap = await createImageBitmap(await response.blob());
              const valid = bitmap.width > 0 && bitmap.height > 0;
              bitmap.close();
              return valid;
            }
          }
        })()`),
        `${new URL(url).pathname} opens offline after reload`,
      );
    }

    await waitFor(`${remove}?.getAttribute('aria-disabled') === 'false'`);
    // A second controlled window shares the cache but has its own download session.
    await evaluate(`(() => {
      const peer = document.createElement("iframe");
      peer.id = "peer";
      peer.src = location.href;
      document.body.append(peer);
    })()`);
    const peer = "document.querySelector('#peer').contentDocument";
    await waitFor(`${peer}.documentElement.hasAttribute("data-glass")`);
    await evaluate(`${peer}.querySelector('[data-menu-trigger]').click()`);
    const settings = menuButton("Site settings").replace("document.querySelectorAll", peer + ".querySelectorAll");
    await waitFor(settings);
    await evaluate(`${settings}.click()`);
    const peerStatus = status.replace("document.querySelector", peer + ".querySelector");
    await waitFor(`${peerStatus}?.includes("Ready for offline use.")`);
    await activateMenuButton("Remove offline downloads");
    const reconnect = `${status}?.includes('Reconnect to download.') && ${download}?.getAttribute('aria-disabled') === 'true'`;
    await waitFor(reconnect);
    await waitFor(`${peerStatus}?.includes("Reconnect to download.")`);
    assert(true, "A second open window observes removal without reloading");
    await evaluate("document.querySelector('#peer').remove()");
    assert((await evaluate(libraryInCache)) === 0, "Removing downloads offline clears the library from cache");
    await reload();
    await waitFor("!navigator.onLine");
    await openSettings(browser);
    await waitFor(reconnect);

    blockDownloads = false;
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: "Object.defineProperty(navigator, 'standalone', { value: true });",
    });
    await send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await reload();
    await waitFor("navigator.onLine && navigator.standalone && navigator.serviceWorker.controller?.state === 'activated'");
    await openSettings(browser);
    await waitFor(`${download}?.getAttribute('aria-disabled') === 'false' && ${showsDownloadSize}`);
    assert((await evaluate(libraryInCache)) === 0, "A standalone launch leaves removed downloads out of cache");

    await activateMenuButton("Download for offline use");
    await waitFor(ready, 60000);
    assert(
      (await evaluate(libraryInCache)) === cardUrls.length + extraUrls.length,
      "Manually downloading again restores the offline library",
    );
    await deleteFromDevice("Delete data and downloads");
    assert((await evaluate(libraryInCache)) === 0, "Combined deletion clears downloads before reload");
    assert(
      await evaluate("caches.match(location.origin + location.pathname).then(Boolean)"),
      "Combined deletion preserves the offline shell",
    );
  });

  blockDownloads = false;
  await runBrowser({ name: "offline-downloads-standalone", base, diagnostics }, async (browser) => {
    const { base, send, waitFor, assert } = browser;
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: "Object.defineProperty(navigator, 'standalone', { value: true });",
    });
    await send("Page.navigate", { url: base.href });
    await waitFor("navigator.serviceWorker.controller?.state === 'activated'", 30000);
    await openSettings(browser);
    await waitFor(ready, 60000);
    assert(true, "Standalone launch downloads the offline library without using the Settings action");
    await send("Network.enable");
    await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    blockDownloads = true;
    await send("Page.navigate", { url: new URL("kdm/collection/#/content/woe-white-speaker", base).href });
    await waitFor("document.querySelector('.catalog article input[type=checkbox]:not(:disabled)')");
    assert(true, "A first offline visit opens the collection with an editable catalog");
    await send("Page.navigate", { url: new URL("kdm/icons/", base).href });
    await waitFor("document.querySelector('h1')?.textContent.includes('KD Icons')");
    assert(true, "A first offline visit opens the KD Icons reference");
  });
} finally {
  interruptPdf?.();
  await server.close();
}
