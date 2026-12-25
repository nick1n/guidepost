import { expect, it, vi } from "vitest";
import { createCardLibrary } from "../../../src/service-worker/offline-cards.ts";

const scope = "https://example.org/guidepost/";
const hunt = "kdm/hunts/first.png";
const tracks = "kdm/tracks/second.png";

function fixture() {
  const saved = new Map<string, Request>();
  const markers = new Map<string, Response>();
  const add = vi.fn(async (request: Request) => {
    saved.set(request.url, request);
  });
  const cache = {
    match: async (url: RequestInfo | URL) => markers.get(String(url))?.clone(),
    put: async (url: RequestInfo | URL, response: Response) => {
      markers.set(String(url), response);
      saved.set(String(url), new Request(url));
    },
    keys: async () => [...saved.values()],
    delete: async (request: RequestInfo | URL) => saved.delete(new Request(request).url),
    add: (input: RequestInfo | URL) => add(input instanceof Request ? input : new Request(input)),
  };
  const library = (revision = "a") =>
    createCardLibrary(scope, { bytes: 42, revisions: { [hunt]: revision, [tracks]: "b" } }, { open: async () => cache });
  return { library, add, saved };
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
  await next.subscribe("check", report);
  expect(add).toHaveBeenCalledTimes(3);
  expect(add.mock.calls[2][0].url).toBe(scope + hunt + "?revision=c");
  expect(saved.has(scope + hunt + "?revision=a")).toBe(false);
  expect(saved.has(scope + tracks + "?revision=b")).toBe(true);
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

it("remembers removal across installed launches until the user downloads again", async () => {
  const { library, saved, add } = fixture();
  const report = vi.fn();
  const worker = library();
  await Promise.all([worker.subscribe("automatic", report), worker.subscribe("remove", report)]);
  expect(add).toHaveBeenCalledTimes(2);
  expect(saved.size).toBe(1);
  await library("updated").subscribe("automatic", report);
  expect(report).toHaveBeenLastCalledWith({ state: "idle", completed: 0, total: 2, bytes: 42 });
  expect(add).toHaveBeenCalledTimes(2);
  await library("updated").subscribe("download", report);
  expect(report).toHaveBeenLastCalledWith({ state: "ready", completed: 2, total: 2, bytes: 42 });
  expect(add).toHaveBeenCalledTimes(4);
});

it("resumes an interrupted download after worker restart and repairs an evicted file", async () => {
  const { library, add, saved } = fixture();
  const report = vi.fn();
  add.mockRejectedValueOnce(new Error("offline"));
  await library().subscribe("download", report);
  expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ state: "error" }));
  const retained = saved.size - 1;
  add.mockClear();
  await library().subscribe("check", report);
  expect(add).toHaveBeenCalledTimes(2 - retained);
  expect(report).toHaveBeenLastCalledWith({ state: "ready", completed: 2, total: 2, bytes: 42 });
  saved.delete(scope + tracks + "?revision=b");
  add.mockClear();
  await library().subscribe("check", report);
  expect(add).toHaveBeenCalledTimes(1);
  expect(add.mock.calls[0][0].url).toBe(scope + tracks + "?revision=b");
});
