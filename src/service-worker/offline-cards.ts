import { Effect, Schema } from "effect";
import { CardAction, type OfflineProgress } from "../lib/app/offline-progress";
import { cacheOperation, runWorker } from "./worker";

export const isCardMessage = Schema.is(Schema.Struct({ type: Schema.Literal("offline-cards"), action: CardAction }));

type CardCache = Pick<Cache, "keys" | "match" | "add" | "put" | "delete">;

type Listener = (progress: OfflineProgress) => void;

export function createCardLibrary(
  scope: string,
  { bytes, revisions }: { bytes: number; revisions: Record<string, string> },
  storage: { open(name: string): Promise<CardCache> },
) {
  const name = "guidepost-cards:" + scope;
  const marker = new URL(".offline-cards", scope).href;
  const cards = new Map<string, Request>();
  for (const [path, hash] of Object.entries(revisions)) {
    const url = new URL(path, scope);
    url.searchParams.set("revision", hash);
    cards.set(url.pathname, new Request(url, { integrity: "sha256-" + hash }));
  }

  const listeners = new Set<Listener>();
  let progress: OfflineProgress = { state: "checking", completed: 0, total: cards.size, bytes };
  let running: Promise<void> | undefined;
  let active: CardAction | undefined;
  let cancellation: AbortController | undefined;
  function publish(state: OfflineProgress["state"], completed = progress.completed) {
    progress = { state, completed, total: cards.size, bytes };
    for (const notify of listeners) notify(progress);
  }

  const sync = Effect.fn("OfflineCards.sync")(function* (action: CardAction) {
    const cache = yield* cacheOperation("open", () => storage.open(name));
    if (action === "remove") {
      // Persist the opt-out first so interruption cannot trigger a new automatic download.
      yield* cacheOperation("put", () => cache.put(marker, new Response("removed")));
      const saved = yield* cacheOperation("keys", () => cache.keys());
      yield* Effect.forEach(
        saved.filter((key) => key.url !== marker),
        (key) => cacheOperation("delete", () => cache.delete(key)),
        { concurrency: 8, discard: true },
      );
      return publish("idle", 0);
    }
    const preference = yield* cacheOperation("match", async () => (await cache.match(marker))?.text());
    if (action !== "download" && (preference === "removed" || (!preference && action === "check"))) return publish("idle");
    if (!cards.size) return publish("error");
    const paused = action !== "download" && preference === "paused";
    if (!paused && preference !== "download") yield* cacheOperation("put", () => cache.put(marker, new Response("download")));
    const saved = yield* cacheOperation("keys", () => cache.keys());
    const missing = new Map(cards);
    for (const key of saved) {
      if (key.url === marker) continue;
      const path = new URL(key.url).pathname;
      if (cards.get(path)?.url === key.url) missing.delete(path);
      else yield* cacheOperation("delete", () => cache.delete(key));
    }
    const completed = cards.size - missing.size;
    if (paused) return publish("paused", completed);
    if (!missing.size) return publish("ready", completed);
    cancellation = new AbortController();
    const { signal } = cancellation;
    publish("downloading", completed);
    const transfer = Effect.forEach(
      missing.values(),
      (request) =>
        cacheOperation("add", () => cache.add(new Request(request, { signal }))).pipe(
          Effect.tap(() => Effect.sync(() => publish("downloading", progress.completed + 1))),
        ),
      { concurrency: 4, discard: true },
    );
    // Interrupt the batch, including active fetches, without deleting completed files.
    yield* transfer.pipe(Effect.catchTag("WorkerCacheError", (error) => (signal.aborted ? Effect.void : Effect.fail(error))));
    if (signal.aborted) {
      yield* cacheOperation("put", () => cache.put(marker, new Response("paused")));
      return publish("paused");
    }
    publish("ready");
  });

  // Every message event keeps the same transfer alive. A tab can join after it started.
  function subscribe(action: CardAction, notify: Listener): Promise<void> {
    if (action === "cancel") {
      cancellation?.abort();
      action = "check";
    }
    // Serialize conflicting requests from different tabs. Passive checks can join any operation.
    const joinsDownload = cancellation && (action === "automatic" || action === "download");
    if (running && action !== "check" && action !== active && !joinsDownload) return running.then(() => subscribe(action, notify));
    listeners.add(notify);
    if (running) {
      notify(progress);
      return running;
    }
    active = action;
    const removing = action === "remove";
    publish(removing ? "removing" : "checking", 0);
    running = runWorker(
      sync(action).pipe(Effect.catchTag("WorkerCacheError", () => Effect.sync(() => publish(removing ? "remove-error" : "error")))),
    ).finally(() => {
      running = undefined;
      active = undefined;
      cancellation = undefined;
      listeners.clear();
    });
    return running;
  }

  return { name, cards, subscribe };
}
