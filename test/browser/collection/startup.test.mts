import { readJson } from "#scripts/read-json.mts";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, relative, extname } from "node:path";
import { gzipSync } from "node:zlib";
import data from "#static/kdm/catalog/data.json" with { type: "json" };
import { runBrowser } from "../support/harness.mts";

const root = resolve("build");
const prefix = process.env.BASE_PATH ?? "";
const requests: Array<{ headers: object; status: number }> = [];
const listingRequests: URL[] = [];
const buildVersion = (await readJson(resolve(root, "_app/version.json"))).version;
let responseStatus = 200;
let mismatch = false;
let catalogGate: Promise<void> | undefined;
let scriptGate: Promise<void> | undefined;
let documentGate: Promise<void> | undefined;
let listingGate: Promise<void> | undefined;
const shellReady = "document.documentElement?.hasAttribute('data-glass') && document.querySelector('.startup') !== null";
const types: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};
async function serve(request: IncomingMessage, response: ServerResponse) {
  const url = new URL(request.url ?? "/", "http://localhost");
  const path = url.pathname;
  if (prefix && !path.startsWith(`${prefix}/`)) {
    response.writeHead(404).end();
    return;
  }
  const local = decodeURIComponent(path.slice(prefix.length));
  if (local === "/__browser-navigation__/") {
    response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" });
    // Commit a document without its root, as can happen while a real response is still arriving.
    response.write("<!doctype html>");
    await documentGate;
    response.end('<html data-glass><body><div class="startup">Loading</div></body></html>');
    return;
  }
  const file = resolve(root, `.${local.endsWith("/") ? `${local}index.html` : local}`);
  if (relative(root, file).startsWith("..")) {
    response.writeHead(403).end();
    return;
  }
  const isCatalog = local === "/kdm/catalog/data.json";
  const status = isCatalog ? responseStatus : 200;
  if (isCatalog) {
    requests.push({ headers: request.headers, status });
    await catalogGate;
  }
  if (local === "/kdm/catalog/shop-listing-descriptions.json") {
    listingRequests.push(url);
    await listingGate;
  }
  // Hold only the two bootstrap entries, leaving connections available for the JSON preload.
  if (local.includes("/_app/immutable/entry/")) await scriptGate;
  let body = await readFile(file);
  if (scriptGate && local === "/kdm/collection/") {
    body = Buffer.from(body.toString().replace('as="fetch"', 'as="fetch" onload="window.catalogPreloaded=true"'));
  }
  if (mismatch && local === "/kdm/collection/")
    body = Buffer.from(body.toString().replace('crossorigin="anonymous"', 'crossorigin="use-credentials"'));
  const mime = types[extname(file)] ?? "application/octet-stream";
  const compressed = /text|json|javascript|svg/.test(mime) && request.headers["accept-encoding"]?.includes("gzip");
  const payload = compressed ? gzipSync(body) : body;
  response.writeHead(status, {
    "Content-Type": mime,
    "Cache-Control": "no-store",
    "Content-Length": payload.length,
    ...(compressed ? { "Content-Encoding": "gzip" } : {}),
  });
  response.end(payload);
}

const server = createServer((request, response) => {
  serve(request, response).catch(() => {
    if (response.headersSent) response.destroy();
    else response.writeHead(404).end();
  });
});
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const address = server.address();
if (!address || typeof address === "string") throw new Error("Fixture server did not start");
const origin = `http://127.0.0.1:${address.port}`;

try {
  await runBrowser(
    {
      name: "collection-startup",
      diagnostics: "JSON.stringify({text:document.body?.innerText.slice(0,1000),seen:window.startupCards})",
      base: origin,
    },
    async ({ send, evaluate, waitFor, assert, saveScreenshot, frames, viewport, details, key, settle }) => {
      details.requests = requests;
      await send("Network.enable");
      await send("Page.addScriptToEvaluateOnNewDocument", {
        source: `
      // Isolate preload/consumer reuse from the application's independent SW retention requests.
      if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.resolve();
      window.startupCards = [];
      new MutationObserver(() => {
        for (const article of document.querySelectorAll('.catalog [data-category] article')) {
          const body = article.querySelector('[id^="card-body-"]');
          if (!body) continue;
          const id = body.id.slice(10), category = article.closest('[data-category]').dataset.category;
          if (!window.startupCards.some(value => value.id === id && value.category === category)) window.startupCards.push({id, category});
        }
      }).observe(document, {subtree:true,childList:true});
    `,
      });
      const navigate = async (path: string) => {
        await send("Page.navigate", { url: "about:blank" });
        await waitFor("location.href === 'about:blank'");
        await send("Page.navigate", { url: `${origin}${prefix}${path}` });
      };
      const spa = async (path: string) => {
        await evaluate(
          `(()=>{const link=document.createElement('a');link.href=${JSON.stringify(prefix)}+${JSON.stringify(path)};link.dataset.sveltekitPreloadData='false';document.body.append(link);link.click();link.remove()})()`,
        );
      };
      const ready = () => waitFor("document.querySelector('.catalog article input[type=checkbox]:not(:disabled)') !== null");

      const only = async (id: string) => {
        await ready();
        await frames();
        assert(
          await evaluate(
            `document.querySelectorAll('.catalog article').length === 1 && window.startupCards.length === 1 && window.startupCards[0].id === ${JSON.stringify(id)}`,
          ),
          `Only ${id} is constructed from startup, including hidden panels`,
        );
      };
      const gateCatalog = () => {
        let release: () => void = () => {};
        catalogGate = new Promise<void>((done) => {
          release = done;
        });
        return () => {
          catalogGate = undefined;
          release();
        };
      };

      let releaseDocument: () => void = () => {};
      documentGate = new Promise<void>((done) => {
        releaseDocument = done;
      });
      await navigate("/__browser-navigation__/");
      await waitFor(`location.pathname === ${JSON.stringify(`${prefix}/__browser-navigation__/`)} && document.documentElement === null`);
      const shell = waitFor(`(() => { window.shellPolled = true; return ${shellReady}; })()`);
      // Observe rejection immediately while the fixture waits for proof that the predicate ran.
      shell.catch(() => {});
      try {
        await waitFor("window.shellPolled === true");
      } finally {
        releaseDocument();
      }
      await shell;
      assert(true, "Shell readiness tolerates a navigation whose document root has not arrived yet");

      for (const width of [390, 1280]) {
        await viewport(width, 900, width === 390);
        requests.length = 0;
        const release = gateCatalog();
        await navigate("/kdm/collection/#/content/woe-white-speaker");
        await waitFor(shellReady);
        assert(
          await evaluate("document.querySelectorAll('article').length === 0 && document.body.innerText.includes('Loading catalog...')"),
          `Delayed startup shows the shell without cards at ${width}px`,
        );
        await saveScreenshot(`pending-${width}.png`);
        await evaluate("document.querySelector('[data-menu-trigger]').click()");
        await waitFor("document.querySelector('dialog[data-swipe-ignore]')?.open");
        assert(
          await evaluate(`(() => {
            const buttons = [...document.querySelectorAll('dialog button')].filter(button => /^(Import|Export) spreadsheet/.test(button.textContent.trim()));
            return buttons.length === 2 && buttons.every(button => button.disabled);
          })()`),
          `Spreadsheet transfers wait for the full catalog at ${width}px`,
        );
        const menuHeight = "document.querySelector('dialog[data-swipe-ignore]').offsetHeight";
        const pendingHeight = await evaluate<number>(menuHeight);
        release();
        await only("woe-white-speaker");
        await waitFor(
          `[...document.querySelectorAll('dialog button:enabled')].some(button => button.textContent.trim().startsWith('Import spreadsheet'))`,
        );
        assert(
          (await evaluate<number>(menuHeight)) === pendingHeight,
          `Menu height stays stable as spreadsheet transfers become available at ${width}px`,
        );
        await evaluate("document.querySelector('[data-menu-trigger]').click()");
        await waitFor("!document.querySelector('dialog[data-swipe-ignore]')?.open");
        assert(requests.length === 1, `In-flight JSON preload is consumed once at ${width}px`);
        await saveScreenshot(`item-${width}.png`);
        await spa("/credits/");
        await waitFor(`location.pathname === ${JSON.stringify(`${prefix}/credits/`)} && !document.querySelector('.catalog')`);
        requests.length = 0;
        await evaluate("window.startupCards = []");
        await spa("/kdm/collection/#/accessories");
        await ready();
        await frames();
        assert(
          await evaluate("window.startupCards.length > 0 && window.startupCards.every(item => item.category === 'accessories')"),
          `Client re-entry initializes the fresh category at ${width}px`,
        );
        assert(requests.length === 0, `Installed-catalog revisit skips both preload and consumer at ${width}px`);
      }

      const shop = 'a.shop[href$="/kingdom-death-monster-1-5"]';
      const listing = `document.querySelector(${JSON.stringify(`${shop} + .shop-listing`)})`;
      const openListing = "dialog:modal .listing";
      const moveTo = async (selector: string) => {
        const point = await evaluate<{ x: number; y: number }>(`(() => {
          const element = document.querySelector(${JSON.stringify(selector)});
          element.scrollIntoView({ block: 'center', behavior: 'instant' });
          const { x, y, width, height } = element.getBoundingClientRect();
          return { x: x + width / 2, y: y + height / 2 };
        })()`);
        await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
        await frames();
      };
      await navigate("/kdm/collection/#/content/core");
      await only("core");
      await waitFor(listing);
      await moveTo(shop);
      await evaluate(`${listing}.focus({ preventScroll: true })`);
      await frames();
      assert(
        listingRequests.length === 0,
        "Loading the collection, hovering Shop, and focusing the listing icon leave descriptions deferred",
      );

      let releaseListings: () => void = () => {};
      listingGate = new Promise<void>((done) => {
        releaseListings = done;
      });
      try {
        await moveTo(`${shop} + .shop-listing`);
        await waitFor(async () => listingRequests.length > 0);
        assert(
          !(await evaluate(`document.querySelector('${openListing}')`)),
          "Hovering the listing icon starts the request without opening the dialog",
        );
        await key("Enter");
        await waitFor(`document.querySelector('${openListing} [role=status]')`);
        assert(listingRequests.length === 1, "Opening during a hover request reuses the pending download");
        assert(listingRequests[0]?.searchParams.get("v") === buildVersion, "The description request uses the application build version");
      } finally {
        releaseListings();
        listingGate = undefined;
      }
      await waitFor(`document.querySelector('${openListing} .description')`);
      await key("Escape");
      await settle("dialog:has(.listing)");
      await evaluate(`${listing}.click()`);
      await waitFor(`document.querySelector('${openListing} .description')`);
      assert(listingRequests.length === 1, "Reopening a loaded listing needs no further request");
      await key("Escape");

      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 0, y: 0 });
      await viewport(390, 900);
      await navigate("/kdm/collection/#/content/core");
      await only("core");
      await waitFor(listing);
      assert(listingRequests.length === 1, "A fresh mobile page keeps the listing request deferred");
      await evaluate(`${listing}.click()`);
      await waitFor(`document.querySelector('${openListing} .description')`);
      assert(listingRequests.length === 2, "Activating the mobile icon without a hover downloads the snapshot");

      const redWitches = 'a.shop[href$="/red-witches-expansion"] + .shop-listing';
      const versionMenu = 'document.querySelector("dialog:modal .description-version select")';
      for (const width of [320, 390, 1280]) {
        await viewport(width, 900);
        await navigate("/kdm/collection/#/content/expansion-red-witches");
        await only("expansion-red-witches");
        await waitFor(`document.querySelector(${JSON.stringify(redWitches)})`);
        await evaluate(`document.querySelector(${JSON.stringify(redWitches)}).click()`);
        await waitFor(versionMenu);
        const labels = await evaluate<string[]>(`Array.from(${versionMenu}.options, option => option.text.trim())`);
        const latest = await evaluate(`document.querySelector('${openListing} .description').innerHTML`);
        const selectVersion = async (label: string) => {
          const index = labels.findIndex((option) => option.startsWith(label));
          assert(index > 0, `Red Witches shows ${label} as a separate version`);
          await evaluate(`{
            const select = ${versionMenu};
            select.selectedIndex = ${index};
            select.dispatchEvent(new Event('change', { bubbles: true }));
          }`);
          await frames();
          return evaluate(`document.querySelector('${openListing} .description').innerHTML`);
        };
        assert(labels[0]?.startsWith("Latest ("), "The current Red Witches description opens first");
        assert((await selectVersion("Kickstarter (")) !== latest, "Selecting Kickstarter displays the archived copy");
        assert((await selectVersion("Preorder (")) === latest, "The preorder stays selectable when its copy matches the current listing");
        assert(
          await evaluate(`document.querySelector('dialog:modal a[href$="/red-witches-expansion"]') !== null`),
          "The purchase link still opens the current listing when viewing history",
        );
        assert(await evaluate(`${versionMenu}.getBoundingClientRect().right <= innerWidth`), `The version menu fits at ${width}px`);
        await saveScreenshot(`red-witches-history-${width}.png`);
        await key("Escape");
        await settle("dialog:has(.listing)");
      }

      const missingListing = 'a.shop[data-state="missing"][href$="/manhunter-expansion-1-6"] + .shop-listing';
      for (const width of [390, 1280]) {
        await viewport(width, 900);
        await navigate("/kdm/collection/#/content/expansion-manhunter");
        await only("expansion-manhunter");
        await waitFor(`document.querySelector(${JSON.stringify(missingListing)})`);
        await evaluate(`document.querySelector(${JSON.stringify(missingListing)}).click()`);
        await waitFor(`document.querySelector('${openListing} .description')`);
        assert(
          await evaluate(`document.querySelector('dialog:modal footer a') === null`),
          "A missing shop listing still shows its saved description without an Open in shop button",
        );
        await settle("dialog:modal");
        await saveScreenshot(`missing-shop-listing-${width}.png`);
        await key("Escape");
        await settle("dialog:has(.listing)");
      }

      requests.length = 0;
      let releaseScripts: () => void = () => {};
      scriptGate = new Promise<void>((done) => {
        releaseScripts = done;
      });
      await navigate("/kdm/collection/#/content/woe-white-speaker");
      await waitFor("window.catalogPreloaded === true");
      assert(
        await evaluate("document.querySelectorAll('article').length === 0"),
        "Completed preload does not render any cards before JavaScript",
      );
      scriptGate = undefined;
      releaseScripts();
      await only("woe-white-speaker");
      assert(requests.length === 1, "Completed, noncacheable preload is reused by the real Effect request");

      requests.length = 0;
      mismatch = true;
      await navigate("/kdm/collection/#/content/woe-white-speaker");
      await only("woe-white-speaker");
      assert(requests.length === 2, "Credentials-mismatch negative control exposes the duplicate download");
      mismatch = false;

      requests.length = 0;
      const release = gateCatalog();
      await navigate("/kdm/collection/#/content/woe-white-speaker");
      await waitFor(shellReady);
      // Use a known item from the live catalog, so the latest destination has an exact assertion.
      const accessory = Object.keys(data.accessories)[0];
      await evaluate(`location.hash = '/accessories/' + ${JSON.stringify(accessory)}`);
      release();
      await only(accessory);
      assert(true, "A hash change during loading selects the latest destination without intermediate cards");

      responseStatus = 503;
      await navigate("/kdm/collection/#/content/woe-white-speaker");
      await waitFor("document.querySelector('.startup [role=alert]') !== null");
      assert(
        await evaluate("document.querySelectorAll('article').length === 0"),
        "Catalog failure keeps cards unmounted and offers inline retry",
      );
      await saveScreenshot("error.png");
      responseStatus = 200;
      await evaluate("document.querySelector('.startup button').click()");
      await only("woe-white-speaker");

      await navigate("/kdm/collection/#/content/not-a-real-item");
      await waitFor("document.querySelector('.catalog .empty') !== null");
      assert(
        await evaluate(
          "document.querySelectorAll('article').length === 0 && window.startupCards.length === 0 && document.body.innerText.includes('This item could not be found')",
        ),
        "Unknown item links never broaden into a catalog list",
      );
      await evaluate("document.querySelector('.item-navigation button').click()");
      await ready();
      assert(await evaluate("location.hash === ''"), "The item exit returns to its category");
    },
  );
  await runBrowser(
    { name: "collection-offline", diagnostics: "document.body?.innerText.slice(0,1000)", base: origin },
    async ({ send, reload, evaluate, waitFor, assert }) => {
      await send("Network.enable");
      await send("Page.navigate", { url: `${origin}${prefix}/kdm/collection/#/content/woe-white-speaker` });
      await waitFor("document.querySelector('.catalog article input[type=checkbox]:not(:disabled)') !== null");
      await waitFor("navigator.serviceWorker.controller !== null");
      await waitFor(`(async () => {
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        if (await cache.match(${JSON.stringify(`${prefix}/kdm/collection/`)}, {ignoreSearch:true}) && await cache.match(${JSON.stringify(`${prefix}/kdm/catalog/data.json`)}, {ignoreSearch:true})) return true;
      }
      return false;
    })()`);
      await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      try {
        await reload();
        await waitFor("document.querySelector('.catalog article input[type=checkbox]:not(:disabled)') !== null");
        assert(
          await evaluate(
            "document.querySelectorAll('.catalog article').length === 1 && document.querySelector('#card-body-woe-white-speaker') !== null",
          ),
          "The real service worker retains the shell and catalog for an exact-item offline reload",
        );
      } finally {
        await send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      }
    },
  );
} finally {
  server.closeAllConnections();
  await new Promise<void>((done) => server.close(() => done()));
}
