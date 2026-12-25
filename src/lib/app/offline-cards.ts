import { Effect, Option, Queue, Schema, Stream } from "effect";
import { OfflineProgress, type CardAction } from "./offline-progress.ts";

export type OfflineCardsStatus = OfflineProgress | { state: "waiting" | "unavailable" };

class OfflineCardsError extends Schema.TaggedError<OfflineCardsError>()("OfflineCardsError", {
  message: Schema.String,
  cause: Schema.Defect(),
}) {}

const decodeProgress = Schema.decodeUnknownOption(OfflineProgress);
const noProgress = { completed: 0, total: 0, bytes: 0 };

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && navigator.standalone === true);
}

const requestCards = Effect.fn("OfflineCards.request")(function* (
  worker: ServiceWorker,
  action: CardAction,
  publish: (progress: OfflineProgress) => void,
) {
  yield* Effect.callback<void, OfflineCardsError>((resume) => {
    const { port1, port2 } = new MessageChannel();
    let timer: ReturnType<typeof setTimeout>;

    function cleanup() {
      clearTimeout(timer);
      port1.close();
    }

    function fail(cause: unknown) {
      cleanup();
      resume(Effect.fail(new OfflineCardsError({ message: "Could not contact the offline download.", cause })));
    }

    function waitForProgress() {
      clearTimeout(timer);
      timer = setTimeout(() => fail("The service worker stopped reporting progress."), 90_000);
    }

    port1.onmessage = ({ data }: MessageEvent<unknown>) => {
      const progress = decodeProgress(data);
      if (Option.isNone(progress)) return;
      publish(progress.value);
      if (["checking", "downloading", "removing"].includes(progress.value.state)) {
        waitForProgress();
        return;
      }
      cleanup();
      resume(Effect.void);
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

export function createOfflineCardsSession(publish: (status: OfflineCardsStatus) => void) {
  let refresh: (() => void) | undefined;
  let requested: "download" | "cancel" | "remove" | undefined;

  const run = Effect.fn("OfflineCards.run")(function* () {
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
            return requestCards(worker, action, publish).pipe(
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
    request(action: "download" | "cancel" | "remove") {
      requested = action;
      refresh?.();
    },
  };
}
