import { expect, it, vi } from "vitest";
import { Effect } from "effect";
import { createOfflineLibrary } from "../../../src/service-worker/offline-downloads.ts";

const scope = "https://example.org/guidepost/";
const hunt = "kdm/hunts/first.png";
const tracks = "kdm/tracks/second.png";

function fixture() {
  const saved = new Map<string, Request>();
  const markers = new Map<string, Response>();
  const add = vi.fn(async (request: Request) => {
    saved.set(request.url, request);
  });
  const deleteEntry = vi.fn(async (request: RequestInfo | URL) => {
    const url = new Request(request).url;
    markers.delete(url);
    return saved.delete(url);
  });
  const cache = {
    match: async (url: RequestInfo | URL) => {
      if (url instanceof Request && saved.has(url.url)) return new Response("art");
      return markers.get(String(url))?.clone();
    },
    put: async (url: RequestInfo | URL, response: Response) => {
      markers.set(String(url), response);
      saved.set(String(url), new Request(url));
    },
    keys: vi.fn(async () => [...saved.values()]),
    delete: deleteEntry,
    add: (input: RequestInfo | URL) => add(input instanceof Request ? input : new Request(input)),
  };
  const library = (revision = "a", peers?: Parameters<typeof createOfflineLibrary>[3]) =>
    createOfflineLibrary(scope, { bytes: 42, revisions: { [hunt]: revision, [tracks]: "b" } }, { open: async () => cache }, peers);
  return { library, add, saved, deleteEntry, keys: cache.keys, markers };
}

it("keeps ordinary visits light, shares concurrent downloads and reuses unchanged assets on updates", async () => {
  const { library, add, saved } = fixture();
  const first = library();
  const report = vi.fn();
  await first.subscribe("check", report);
  expect(report).toHaveBeenLastCalledWith({ state: "idle", completed: 0, total: 2, bytes: 42 });
  expect(add).not.toHaveBeenCalled();
  const joined = vi.fn();
  await Promise.all([first.subscribe("download", report), first.subscribe("check", joined)]);
  for (const listener of [report, joined]) expect(listener).toHaveBeenLastCalledWith({ state: "ready", completed: 2, total: 2, bytes: 42 });
  expect(add).toHaveBeenCalledTimes(2);
  const next = library("c");
  await Effect.runPromise(next.activate());
  expect(saved.has(scope + hunt + "?revision=a")).toBe(true);
  await next.subscribe("check", report);
  expect(add).toHaveBeenCalledTimes(3);
  expect(add.mock.calls[2][0].url).toBe(scope + hunt + "?revision=c");
  expect(saved.has(scope + hunt + "?revision=a")).toBe(false);
  expect(saved.has(scope + tracks + "?revision=b")).toBe(true);
});

it("leaves a waiting worker's resources alone and preserves old files across failed upgrades", async () => {
  const { library, saved, add } = fixture();
  const current = library();
  const next = library("new");
  const report = vi.fn();
  await current.subscribe("download", report);
  const replacement = next.resources.get("/guidepost/" + hunt)!;
  saved.set(replacement.url, replacement);
  await current.subscribe("check", report);
  expect(saved.has(replacement.url)).toBe(true);
  saved.delete(replacement.url);
  await Effect.runPromise(next.activate());
  add.mockRejectedValueOnce(new Error("offline"));
  await next.subscribe("check", report);
  expect(saved.has(scope + hunt + "?revision=a")).toBe(true);
  await next.subscribe("download", report);
  expect(saved.has(scope + hunt + "?revision=a")).toBe(false);
  expect(saved.has(replacement.url)).toBe(true);
});

it("cancels active requests, stays paused on an installed launch and resumes only missing files", async () => {
  const { library, add, saved } = fixture();
  const worker = library();
  const started = Promise.withResolvers<AbortSignal>();
  add.mockImplementationOnce(
    (request) =>
      new Promise<void>((_, reject) => {
        started.resolve(request.signal);
        request.signal.addEventListener("abort", () => reject(request.signal.reason), { once: true });
      }),
  );
  const report = vi.fn();
  const transfer = worker.subscribe("automatic", report);
  const signal = await started.promise;
  await vi.waitFor(() => expect(report).toHaveBeenCalledWith({ state: "downloading", completed: 1, total: 2, bytes: 42 }));
  await worker.subscribe("cancel", report);
  await transfer;
  expect(signal.aborted).toBe(true);
  expect(saved.has(scope + tracks + "?revision=b")).toBe(true);
  const next = library();
  await next.subscribe("automatic", report);
  expect(report).toHaveBeenLastCalledWith({ state: "paused", completed: 1, total: 2, bytes: 42 });
  expect(add).toHaveBeenCalledTimes(2);
  await next.subscribe("download", report);
  expect(add).toHaveBeenCalledTimes(3);
  expect(add.mock.calls[2][0].url).toBe(scope + hunt + "?revision=a");
  expect(report).toHaveBeenLastCalledWith({ state: "ready", completed: 2, total: 2, bytes: 42 });
});

it("stays ready when cancellation arrives with the final saved file", async () => {
  const { library } = fixture();
  const worker = library();
  const report = vi.fn();
  await worker.subscribe("download", (progress) => {
    report(progress);
    if (progress.state === "downloading" && progress.completed === progress.total) void worker.subscribe("cancel", report);
  });
  expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ state: "ready" }));
  await library().subscribe("automatic", report);
  expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ state: "ready" }));
});

it("cancels during initialization before any files start downloading", async () => {
  const { library, add } = fixture();
  const worker = library();
  const report = vi.fn();
  await Promise.all([worker.subscribe("download", report), worker.subscribe("cancel", report)]);
  expect(add).not.toHaveBeenCalled();
  expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ state: "paused" }));
  await library().subscribe("automatic", report);
  expect(add).not.toHaveBeenCalled();
});

it("finishes revision cleanup after a restart without touching a waiting worker's files", async () => {
  const { library, saved } = fixture();
  const report = vi.fn();
  await library().subscribe("download", report);
  await Effect.runPromise(library("new").activate());
  const future = library("future").resources.get("/guidepost/" + hunt)!;
  saved.set(future.url, future);
  await library("new").subscribe("check", report);
  expect(saved.has(scope + hunt + "?revision=a")).toBe(false);
  expect(saved.has(scope + hunt + "?revision=new")).toBe(true);
  expect(saved.has(future.url)).toBe(true);
  expect(saved.has(scope + ".offline-cleanup")).toBe(false);
});

it("pauses an interrupted download when cancel wakes a new worker", async () => {
  const { library, saved, add } = fixture();
  const report = vi.fn();
  await library().subscribe("download", report);
  saved.delete(scope + hunt + "?revision=a");
  add.mockClear();
  await library().subscribe("cancel", report);
  await library().subscribe("automatic", report);
  expect(add).not.toHaveBeenCalled();
  expect(report).toHaveBeenLastCalledWith({ state: "paused", completed: 1, total: 2, bytes: 42 });
  await library().subscribe("download", report);
  expect(add).toHaveBeenCalledTimes(1);
});

it("cancels downloads queued behind a passive check", async () => {
  const { library, add } = fixture();
  const worker = library();
  const report = vi.fn();
  await Promise.all([worker.subscribe("check", report), worker.subscribe("automatic", report), worker.subscribe("cancel", report)]);
  expect(add).not.toHaveBeenCalled();
  expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ state: "idle" }));
});

it("uses one activation snapshot and records only unresolved replacements", async () => {
  const { library, saved, keys, markers } = fixture();
  const old = library().resources.get("/guidepost/" + hunt)!;
  const obsolete = new Request(scope + "obsolete.png");
  saved.set(old.url, old);
  saved.set(obsolete.url, obsolete);
  await Effect.runPromise(library("new").activate());
  expect(keys).toHaveBeenCalledTimes(1);
  expect(saved.has(obsolete.url)).toBe(false);
  expect(await markers.get(scope + ".offline-cleanup")?.text()).toBe(old.url);
});

it("retries an unsuccessful activation deletion on the next check", async () => {
  const { library, saved, deleteEntry } = fixture();
  const obsolete = new Request(scope + "obsolete.png");
  saved.set(obsolete.url, obsolete);
  deleteEntry.mockRejectedValueOnce(new Error("busy"));
  await Effect.runPromise(library().activate());
  expect(saved.has(obsolete.url)).toBe(true);
  await library().subscribe("check", vi.fn());
  expect(saved.size).toBe(0);
});

it("retires old revisions after ordinary browsing caches the replacement", async () => {
  const { library, saved, add } = fixture();
  const old = library().resources.get("/guidepost/" + hunt)!;
  saved.set(old.url, old);
  const next = library("new");
  await Effect.runPromise(next.activate());
  await next.subscribe("check", vi.fn());
  expect(saved.has(old.url)).toBe(true);
  const replacement = next.resources.get("/guidepost/" + hunt)!;
  saved.set(replacement.url, replacement);
  await library("new").subscribe("check", vi.fn());
  expect(saved.has(old.url)).toBe(false);
  expect(saved.has(replacement.url)).toBe(true);
  expect(saved.has(scope + ".offline-cleanup")).toBe(false);
  expect(add).not.toHaveBeenCalled();
});

it("switches a watching tab to its own port when it joins a transfer", async () => {
  const { library, add } = fixture();
  const guest = vi.fn();
  const gate = Promise.withResolvers<void>();
  add.mockImplementationOnce(() => gate.promise);
  const watch = vi.fn();
  const direct = vi.fn();
  const worker = library("a", async () => [
    { id: "guest", postMessage: guest },
    { id: "watch", postMessage: watch },
  ]);
  const transfer = worker.subscribe("download", vi.fn(), "main");
  await vi.waitFor(() => expect(guest).toHaveBeenCalled());
  guest.mockClear();
  const joined = worker.subscribe("check", direct, "guest");
  gate.resolve();
  await Promise.all([transfer, joined]);
  expect(guest).not.toHaveBeenCalled();
  for (const listener of [watch, direct]) expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ state: "ready" }));
  expect(add).toHaveBeenCalledTimes(2);
});

it("remembers removal across installed launches until the user downloads again", async () => {
  const { library, saved, add } = fixture();
  const report = vi.fn();
  const worker = library();
  await Promise.all([worker.subscribe("automatic", report), worker.subscribe("remove", report)]);
  expect(add).not.toHaveBeenCalled();
  expect(saved.size).toBe(1);
  await library("updated").subscribe("automatic", report);
  expect(report).toHaveBeenLastCalledWith({ state: "idle", completed: 0, total: 2, bytes: 42 });
  expect(add).not.toHaveBeenCalled();
  await library("updated").subscribe("download", report);
  expect(report).toHaveBeenLastCalledWith({ state: "ready", completed: 2, total: 2, bytes: 42 });
  expect(add).toHaveBeenCalledTimes(2);
});

it.each(["check", "automatic"] as const)("recovers interrupted removal when a new worker receives %s", async (action) => {
  const { library, add, saved, deleteEntry } = fixture();
  const report = vi.fn();
  const worker = library();
  await worker.subscribe("download", report);

  deleteEntry.mockRejectedValueOnce(new Error("removal interrupted"));
  await worker.subscribe("remove", report);
  expect(report).toHaveBeenLastCalledWith({ state: "remove-error", completed: 0, total: 2, bytes: 42 });
  expect(saved.has(scope + hunt + "?revision=a")).toBe(true);
  expect(saved.has(scope + tracks + "?revision=b")).toBe(false);

  deleteEntry.mockRejectedValueOnce(new Error("removal interrupted again"));
  await library().subscribe(action, report);
  expect(report).toHaveBeenLastCalledWith({ state: "remove-error", completed: 0, total: 2, bytes: 42 });

  report.mockClear();
  await library().subscribe(action, report);
  expect(report).toHaveBeenCalledWith({ state: "removing", completed: 0, total: 2, bytes: 42 });
  expect(report).toHaveBeenLastCalledWith({ state: "idle", completed: 0, total: 2, bytes: 42 });
  expect(saved.size).toBe(1);
  await library().subscribe("automatic", report);
  expect(add).toHaveBeenCalledTimes(2);
});

it("aborts sibling requests on download failure, retries on restart and repairs an evicted file", async () => {
  const { library, add, saved } = fixture();
  const report = vi.fn();
  const failure = Promise.withResolvers<void>();
  const started = Promise.withResolvers<AbortSignal>();
  add.mockImplementationOnce(() => failure.promise);
  add.mockImplementationOnce(
    (request) =>
      new Promise<void>((_, reject) => {
        started.resolve(request.signal);
        request.signal.addEventListener("abort", () => reject(request.signal.reason), { once: true });
      }),
  );
  const transfer = library().subscribe("download", report);
  const signal = await started.promise;
  failure.reject(new Error("offline"));
  await transfer;
  expect(signal.aborted).toBe(true);
  expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ state: "error" }));
  add.mockClear();
  await library().subscribe("check", report);
  expect(add).toHaveBeenCalledTimes(2);
  expect(report).toHaveBeenLastCalledWith({ state: "ready", completed: 2, total: 2, bytes: 42 });
  saved.delete(scope + tracks + "?revision=b");
  add.mockClear();
  await library().subscribe("check", report);
  expect(add).toHaveBeenCalledTimes(1);
  expect(add.mock.calls[0][0].url).toBe(scope + tracks + "?revision=b");
});
