/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { dev, version } from "$app/env";
import { assets, immutable, prerendered } from "$app/manifest";
import { resolve } from "$app/paths";
import { self } from "$app/service-worker";
import { Effect } from "effect";
import manifest from "virtual:offline-resource-revisions";
import { isDeferredAsset } from "./cache-policy";
import { createOfflineLibrary, isDownloadMessage } from "./offline-downloads";
import { createWorker, runWorker } from "./worker";

// Manifest paths are generated at build time, so they are not represented by resolve's static route-path union.
const resolveManifestPath = resolve as (path: string) => string;
const manifestAssets = [...immutable, ...assets, ...prerendered];
const scope = self.registration.scope;
const library = createOfflineLibrary(scope, manifest, caches);
const worker = createWorker(
  {
    caches,
    clients: self.clients,
    skipWaiting: () => self.skipWaiting(),
    fetch: (input, init) => fetch(input, init),
    origin: self.location.origin,
  },
  {
    dev,
    shellPrefix: `guidepost-shell:${scope}:`,
    version,
    library,
    appAssets: manifestAssets.filter(({ path }) => !isDeferredAsset(path)).map(({ path }) => resolveManifestPath(path)),
    deferredAssets: new Set(manifestAssets.filter(({ path }) => isDeferredAsset(path)).map(({ path }) => resolveManifestPath(path))),
    networkFirstAssets: new Set(
      ["test/drawn-innovations", "test/drawn-innovations/", "test/drawn-innovations/__data.json"].map(resolveManifestPath),
    ),
    collectionPath: resolveManifestPath("kdm/collection/"),
    catalogPath: resolveManifestPath("kdm/catalog/data.json"),
  },
);

self.addEventListener("install", (event) => {
  event.waitUntil(runWorker(worker.install()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(runWorker(worker.activate()));
});

self.addEventListener("message", (event) => {
  const port = event.ports[0];
  if (port && isDownloadMessage(event.data)) {
    const sender = event.source;
    const senderId = sender && "id" in sender ? sender.id : undefined;
    event.waitUntil(
      library
        .subscribe(
          event.data.action,
          (progress) => port.postMessage(progress),
          async () => {
            const tabs = await self.clients.matchAll({ type: "window" });
            return tabs.filter((tab) => tab.id !== senderId).map((tab) => (progress) => tab.postMessage(progress));
          },
        )
        .finally(() => port.close()),
    );
    return;
  }
  event.waitUntil(runWorker(worker.message(event.data)));
});

self.addEventListener("fetch", (event) => {
  if (!worker.handles(event.request)) return;
  event.respondWith(
    runWorker(
      worker.respond(event.request).pipe(
        Effect.tap(({ retain }) =>
          Effect.sync(() => {
            if (retain) event.waitUntil(runWorker(retain));
          }),
        ),
        Effect.map(({ response }) => response),
      ),
    ),
  );
});
