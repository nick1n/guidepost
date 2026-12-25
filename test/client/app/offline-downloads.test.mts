import { expect, it } from "@effect/vitest";
import { Effect, Latch } from "effect";
import { TestClock } from "effect/testing";
import { afterEach, vi } from "vitest";
import { createOfflineDownloadsSession, removeOfflineDownloads, type OfflineDownloadsStatus } from "#lib/app/offline-downloads.ts";

afterEach(() => vi.unstubAllGlobals());

const fixture = Effect.gen(function* () {
  const waiting = yield* Latch.make();
  const ready = yield* Latch.make();
  const publish = vi.fn((status: OfflineDownloadsStatus) => {
    if (status.state === "waiting") waiting.openUnsafe();
    if (status.state === "ready") ready.openUnsafe();
  });
  const worker = {
    postMessage: vi.fn((_message: { type: "offline-cards"; action: string }, [reply]: MessagePort[]) => {
      reply.postMessage({ state: "ready", completed: 1, total: 1, bytes: 42 });
      reply.close();
    }),
  };
  const workers = Object.assign(new EventTarget(), { controller: null as typeof worker | null });
  vi.stubGlobal("navigator", { serviceWorker: workers });
  vi.stubGlobal("window", Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false }) }));

  const session = createOfflineDownloadsSession(publish);
  session.request("download");
  yield* session.run().pipe(Effect.forkScoped);
  yield* waiting.await;

  function connectWorker() {
    workers.controller = worker;
    workers.dispatchEvent(new Event("controllerchange"));
  }

  return { connectWorker, postMessage: worker.postMessage, publish, ready, session };
});

it.effect("reports a removal error once with its metadata and fails removal during reset", () =>
  Effect.gen(function* () {
    const { connectWorker, postMessage, publish, ready, session } = yield* fixture;
    connectWorker();
    yield* ready.await;
    const failure = { state: "remove-error", completed: 0, total: 1, bytes: 42 };
    postMessage.mockImplementation((_, [reply]) => {
      reply.postMessage(failure);
      reply.close();
    });
    session.request("remove");
    yield* Effect.promise(() => vi.waitFor(() => expect(publish).toHaveBeenCalledWith(failure)));
    expect(publish.mock.calls.filter(([status]) => status.state === "remove-error")).toEqual([[failure]]);
    expect(yield* Effect.flip(removeOfflineDownloads())).toMatchObject({ _tag: "OfflineDownloadsError" });
  }).pipe(Effect.scoped),
);

it.effect("reports a download error after waiting 15 seconds for a controller", () =>
  Effect.gen(function* () {
    const { publish } = yield* fixture;

    yield* TestClock.adjust(14_999);
    expect(publish).toHaveBeenLastCalledWith({ state: "waiting" });

    yield* TestClock.adjust(1);
    expect(publish).toHaveBeenLastCalledWith({ state: "error", completed: 0, total: 0, bytes: 0 });
  }).pipe(Effect.scoped),
);

it.effect("downloads when a controller arrives before the wait expires", () =>
  Effect.gen(function* () {
    const { connectWorker, postMessage, publish, ready } = yield* fixture;

    yield* TestClock.adjust("10 seconds");
    connectWorker();
    yield* ready.await;
    yield* TestClock.adjust("5 seconds");

    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: "offline-cards", action: "download" }, [expect.any(MessagePort)]);
    expect(publish).toHaveBeenLastCalledWith({ state: "ready", completed: 1, total: 1, bytes: 42 });
  }).pipe(Effect.scoped),
);
