import { Effect, Schema } from "effect";
import { DownloadAction, type OfflineProgress } from "../lib/app/offline-progress";
import { cacheOperation, runWorker } from "./worker";

export const isDownloadMessage = Schema.is(Schema.Struct({ type: Schema.Literal("offline-cards"), action: DownloadAction }));

type DownloadCache = Pick<Cache, "keys" | "match" | "add" | "put" | "delete">;

type Listener = (progress: OfflineProgress) => void;
type Peers = () => Promise<Listener[]>;

export function createOfflineLibrary(
  scope: string,
  { bytes, revisions }: { bytes: number; revisions: Record<string, string> },
  storage: { open(name: string): Promise<DownloadCache> },
) {
  const name = "guidepost-cards:" + scope;
  const marker = new URL(".offline-cards", scope).href;
  const cleanup = new URL(".offline-cleanup", scope).href;
  const resources = new Map<string, Request>();
  for (const [path, hash] of Object.entries(revisions)) {
    const url = new URL(path, scope);
    url.searchParams.set("revision", hash);
    resources.set(url.pathname, new Request(url, { integrity: "sha256-" + hash }));
  }

  const listeners = new Set<Listener>();
  let progress: OfflineProgress = { state: "checking", completed: 0, total: resources.size, bytes };
  let running: Promise<void> | undefined;
  let active: DownloadAction | undefined;
  let cancellation: AbortController | undefined;
  function publish(state: OfflineProgress["state"], completed = progress.completed) {
    progress = { state, completed, total: resources.size, bytes };
    for (const notify of listeners) notify(progress);
  }

  // Only activation can identify older revisions. A later check may see a waiting worker's files.
  const prune = Effect.fn("OfflineLibrary.prune")(function* (cache: DownloadCache) {
    const pending = yield* cacheOperation("match", async () => (await cache.match(cleanup))?.text());
    if (!pending) return;
    const superseded = new Set(pending.split("\n"));
    const keys = yield* cacheOperation("keys", () => cache.keys());
    const saved = new Set(keys.map((key) => key.url));
    let incomplete = false;
    for (const key of keys) {
      if (key.url === marker || key.url === cleanup || !superseded.has(key.url)) continue;
      const replacement = resources.get(new URL(key.url).pathname);
      if (replacement?.url === key.url) continue;
      if (replacement && !saved.has(replacement.url)) {
        incomplete = true;
        continue;
      }
      yield* cacheOperation("delete", () => cache.delete(key));
    }
    if (!incomplete) yield* cacheOperation("delete", () => cache.delete(cleanup));
  });

  const activate = Effect.fn("OfflineLibrary.activate")(function* () {
    const cache = yield* cacheOperation("open", () => storage.open(name));
    const keys = yield* cacheOperation("keys", () => cache.keys());
    const superseded = keys.filter(
      (key) => key.url !== marker && key.url !== cleanup && resources.get(new URL(key.url).pathname)?.url !== key.url,
    );
    if (!superseded.length) {
      if (keys.some((key) => key.url === cleanup)) yield* cacheOperation("delete", () => cache.delete(cleanup));
      return;
    }
    yield* cacheOperation("put", () => cache.put(cleanup, new Response(superseded.map((key) => key.url).join("\n"))));
    yield* prune(cache);
  });

  const sync = Effect.fn("OfflineDownloads.sync")(function* (action: DownloadAction, controller: AbortController, peers?: Peers) {
    if (peers) {
      const tabs = yield* Effect.tryPromise(peers).pipe(Effect.orElseSucceed(() => []));
      for (const tab of tabs) {
        listeners.add(tab);
        if (action === "remove") tab(progress);
      }
    }
    const cache = yield* cacheOperation("open", () => storage.open(name));
    let preference = action === "remove" ? undefined : yield* cacheOperation("match", async () => (await cache.match(marker))?.text());
    if (action === "remove" || preference === "removing") {
      // Record the pending removal until every file has been deleted.
      if (action === "remove") yield* cacheOperation("put", () => cache.put(marker, new Response("removing")));
      else publish("removing");
      const saved = yield* cacheOperation("keys", () => cache.keys());
      // Wait for started deletes to settle before a subsequent request can download again.
      yield* Effect.forEach(
        saved.filter((key) => key.url !== marker),
        (key) => Effect.uninterruptible(cacheOperation("delete", () => cache.delete(key))),
        { concurrency: 8, discard: true },
      );
      yield* cacheOperation("put", () => cache.put(marker, new Response("removed")));
      if (action !== "download") return publish("idle");
      publish("checking");
      preference = "removed";
    }
    if (action !== "download" && (preference === "removed" || (!preference && action === "check"))) return publish("idle");
    if (!resources.size) return publish("error");
    const paused = action !== "download" && preference === "paused";
    if (!paused && preference !== "download") yield* cacheOperation("put", () => cache.put(marker, new Response("download")));
    const saved = yield* cacheOperation("keys", () => cache.keys());
    const missing = new Map(resources);
    for (const key of saved) {
      if (key.url === marker) continue;
      const path = new URL(key.url).pathname;
      if (resources.get(path)?.url === key.url) missing.delete(path);
    }
    const completed = resources.size - missing.size;
    if (paused) return publish("paused", completed);
    const { signal } = controller;
    if (missing.size && !signal.aborted) {
      publish("downloading", completed);
      const transfer = Effect.forEach(
        missing.values(),
        (request) =>
          cacheOperation("add", () => cache.add(new Request(request, { signal }))).pipe(
            Effect.tap(() => Effect.sync(() => publish("downloading", progress.completed + 1))),
          ),
        { concurrency: 4, discard: true },
      );
      // Recognize a user cancellation before aborting active requests on failure.
      yield* transfer.pipe(
        Effect.catchTag("WorkerCacheError", (error) => (signal.aborted ? Effect.void : Effect.fail(error))),
        Effect.onError(() => Effect.sync(() => controller.abort())),
      );
    }
    if (signal.aborted && missing.size) {
      yield* cacheOperation("put", () => cache.put(marker, new Response("paused")));
      return publish("paused", Math.max(completed, progress.completed));
    }
    yield* prune(cache).pipe(Effect.ignore);
    publish("ready", resources.size);
  });

  // Every message event keeps the same transfer alive. A tab can join after it started.
  function subscribe(action: DownloadAction, notify: Listener, peers?: Peers): Promise<void> {
    if (action === "cancel" || action === "remove") cancellation?.abort();
    if (action === "cancel") action = "check";
    // Serialize conflicting requests from different tabs. Passive checks can join any operation.
    const joinsDownload = progress.state === "downloading" && (action === "automatic" || action === "download");
    if (running && action !== "check" && action !== active && !joinsDownload) return running.then(() => subscribe(action, notify, peers));
    listeners.add(notify);
    if (running) {
      notify(progress);
      return running;
    }
    active = action;
    cancellation = new AbortController();
    const removing = action === "remove";
    publish(removing ? "removing" : "checking", 0);
    running = runWorker(
      sync(action, cancellation, peers).pipe(
        Effect.catchTag("WorkerCacheError", () => Effect.sync(() => publish(progress.state === "removing" ? "remove-error" : "error"))),
      ),
    ).finally(() => {
      running = undefined;
      active = undefined;
      cancellation = undefined;
      listeners.clear();
    });
    return running;
  }

  return { name, resources, subscribe, activate };
}
