import { Effect, Option, Queue, Schema, Stream } from "effect";
import { OfflineProgress, type DownloadAction, type UserDownloadAction } from "./offline-progress.ts";

export type OfflineDownloadsStatus = OfflineProgress | { state: "waiting" | "unavailable" };

class OfflineDownloadsError extends Schema.TaggedError<OfflineDownloadsError>()("OfflineDownloadsError", {
  message: Schema.String,
  cause: Schema.Defect(),
}) {}

const decodeProgress = Schema.decodeUnknownOption(OfflineProgress);
const noProgress = { completed: 0, total: 0, bytes: 0 };

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && navigator.standalone === true);
}

const requestDownloads = Effect.fn("OfflineDownloads.request")(function* (
  worker: ServiceWorker,
  action: DownloadAction,
  publish?: (progress: OfflineProgress) => void,
) {
  return yield* Effect.callback<OfflineProgress, OfflineDownloadsError>((resume) => {
    const { port1, port2 } = new MessageChannel();
    let timer: ReturnType<typeof setTimeout>;

    function cleanup() {
      clearTimeout(timer);
      port1.close();
    }

    function fail(cause: unknown) {
      cleanup();
      resume(Effect.fail(new OfflineDownloadsError({ message: "Could not contact the offline download.", cause })));
    }

    function waitForProgress() {
      clearTimeout(timer);
      timer = setTimeout(() => fail("The service worker stopped reporting progress."), 90_000);
    }

    port1.onmessage = ({ data }: MessageEvent<unknown>) => {
      const progress = decodeProgress(data);
      if (Option.isNone(progress)) return;
      publish?.(progress.value);
      if (["checking", "downloading", "removing"].includes(progress.value.state)) {
        waitForProgress();
        return;
      }
      cleanup();
      resume(Effect.succeed(progress.value));
    };
    port1.onmessageerror = () => fail("Could not read the service worker reply.");
    try {
      worker.postMessage({ type: "offline-cards", action }, [port2]);
      waitForProgress();
    } catch (cause) {
      port2.close();
      fail(cause);
    }
    return Effect.sync(cleanup);
  });
});

export const removeOfflineDownloads = Effect.fn("OfflineDownloads.remove")(function* () {
  const worker = navigator.serviceWorker?.controller;
  if (!worker) return yield* new OfflineDownloadsError({ message: "Offline storage is unavailable.", cause: "No active worker" });
  const result = yield* requestDownloads(worker, "remove");
  if (result.state !== "idle")
    return yield* new OfflineDownloadsError({ message: "Could not remove offline downloads.", cause: result.state });
});

export function createOfflineDownloadsSession(publish: (status: OfflineDownloadsStatus) => void) {
  let refresh: (() => void) | undefined;
  let requested: UserDownloadAction | undefined;

  const run = Effect.fn("OfflineDownloads.run")(function* () {
    const workers = navigator.serviceWorker;
    if (!workers || typeof MessageChannel !== "function") {
      publish({ state: "unavailable" });
      return;
    }

    yield* Stream.callback<void>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const listeners = new AbortController();
          const options = { signal: listeners.signal };
          const trigger = () => {
            Queue.offerUnsafe(queue, undefined);
          };
          refresh = trigger;
          workers.addEventListener("controllerchange", trigger, options);
          workers.addEventListener(
            "message",
            (event) => {
              if (!workers.controller || event.source !== workers.controller) return;
              const progress = decodeProgress(event.data);
              if (Option.isSome(progress)) publish(progress.value);
            },
            options,
          );
          window.addEventListener("online", trigger, options);
          trigger();
          return listeners;
        }),
        (listeners) =>
          Effect.sync(() => {
            listeners.abort();
            refresh = undefined;
          }),
      ),
    ).pipe(
      Stream.switchMap(() =>
        Stream.fromEffect(
          Effect.suspend(() => {
            const worker = workers.controller;
            if (!worker) {
              if (!requested) {
                publish({ state: "idle", ...noProgress });
                return Effect.void;
              }
              publish({ state: "waiting" });
              // A controller change switches streams and cancels this deadline.
              return Effect.sync(() => {
                const removing = requested === "remove";
                requested = undefined;
                publish({ state: removing ? "remove-error" : "error", ...noProgress });
              }).pipe(Effect.delay("15 seconds"));
            }

            const action = requested ?? (isStandalone() ? "automatic" : "check");
            requested = undefined;
            publish({ state: action === "remove" ? "removing" : "checking", ...noProgress });
            return requestDownloads(worker, action, publish).pipe(
              Effect.catch(() => Effect.sync(() => publish({ state: action === "remove" ? "remove-error" : "error", ...noProgress }))),
            );
          }),
        ),
      ),
      Stream.runDrain,
    );
  });

  return {
    run,
    request(action: UserDownloadAction) {
      requested = action;
      refresh?.();
    },
  };
}
