import { Clock, Duration, Effect, Schedule, Schema, Stream } from "effect";

export class UpdateError extends Schema.TaggedError<UpdateError>()("UpdateError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Defect()),
}) {}

const checkError = (cause: unknown) => new UpdateError({ message: "Could not check for updates.", cause });
const installError = (cause?: unknown) => new UpdateError({ message: "Could not install the update.", cause });

const requestUpdate = (registration: ServiceWorkerRegistration) =>
  Effect.tryPromise({ try: () => registration.update(), catch: checkError }).pipe(
    Effect.timeoutOrElse({ duration: "30 seconds", orElse: () => Effect.fail(checkError("Update check timed out")) }),
  );

function waitForWorker(worker: ServiceWorker, ready: () => boolean, workers?: ServiceWorkerContainer) {
  return Effect.callback<void, UpdateError>((resume) => {
    const listeners = new AbortController();
    const { signal } = listeners;
    function check() {
      if (!ready() && worker.state !== "redundant") return;
      listeners.abort();
      resume(worker.state === "redundant" ? Effect.fail(installError()) : Effect.void);
    }
    worker.addEventListener("statechange", check, { signal });
    workers?.addEventListener("controllerchange", check, { signal });
    check();
    return Effect.sync(() => listeners.abort());
  }).pipe(Effect.timeoutOrElse({ duration: "30 seconds", orElse: () => Effect.fail(installError()) }));
}

export function createUpdateSession(options: {
  available: (available: boolean) => void;
  checking: (checking: boolean) => void;
  canReload: () => boolean;
  reload: () => void;
}) {
  let pageWorker: ServiceWorker | null = null;
  let offered: ServiceWorker | null = null;
  let lastCheck: number | undefined;

  function findUpdate(registration: ServiceWorkerRegistration, workers: ServiceWorkerContainer) {
    pageWorker ??= workers.controller ?? registration.active;
    const activeUpdate = registration.active !== pageWorker ? registration.active : null;
    const candidate = registration.waiting ?? activeUpdate;
    if (candidate !== offered) {
      offered = candidate;
      options.available(Boolean(candidate));
    }
    return candidate;
  }

  function observe(registration: ServiceWorkerRegistration, workers: ServiceWorkerContainer) {
    const listeners = new AbortController();
    const { signal } = listeners;
    let installing: ServiceWorker | null = null;
    let requesting = false;
    const refresh = () => {
      findUpdate(registration, workers);
      options.checking(requesting || Boolean(registration.installing));
    };
    function onupdatefound() {
      installing?.removeEventListener("statechange", refresh);
      installing = registration.installing;
      installing?.addEventListener("statechange", refresh, { signal });
      refresh();
    }
    registration.addEventListener("updatefound", onupdatefound, { signal });
    workers.addEventListener("controllerchange", refresh, { signal });
    onupdatefound();
    const check = Effect.gen(function* () {
      if (!navigator.onLine || document.hidden || registration.installing || requesting) return;
      const now = yield* Clock.currentTimeMillis;
      if (lastCheck !== undefined && now - lastCheck < Duration.toMillis("1 hour")) return;
      lastCheck = now;
      requesting = true;
      refresh();
      yield* requestUpdate(registration).pipe(
        Effect.ignore,
        Effect.ensuring(
          Effect.sync(() => {
            requesting = false;
            refresh();
          }),
        ),
      );
    });
    return { check, listeners };
  }

  const run = Effect.fn("AppUpdates.run")(function* () {
    const workers = navigator.serviceWorker;
    if (!workers) return;
    pageWorker = workers.controller;
    const registration = yield* Effect.promise(() => workers.ready);
    yield* Effect.acquireUseRelease(
      Effect.sync(() => observe(registration, workers)),
      ({ check }) =>
        Effect.all(
          [
            check.pipe(Effect.repeat(Schedule.spaced("4 hours"))),
            Stream.fromEventListener(document, "visibilitychange").pipe(Stream.runForEach(() => check)),
          ],
          { concurrency: "unbounded", discard: true },
        ),
      ({ listeners }) =>
        Effect.sync(() => {
          listeners.abort();
          options.checking(false);
        }),
    );
  });

  const update = Effect.fn("AppUpdates.update")(function* (apply: boolean) {
    const workers = navigator.serviceWorker;
    const registration = yield* Effect.tryPromise({
      try: () => workers?.getRegistration() ?? Promise.resolve(undefined),
      catch: checkError,
    });
    if (!registration) return "unavailable" as const;

    const candidate = findUpdate(registration, workers);
    if (!apply || !candidate) {
      if (candidate) return "available" as const;
      if (!navigator.onLine) return "offline" as const;
      if (!registration.installing) {
        lastCheck = yield* Clock.currentTimeMillis;
        yield* requestUpdate(registration);
      }
      const installing = registration.installing;
      if (installing) yield* waitForWorker(installing, () => installing.state !== "installing" && installing.state !== "redundant");
      return findUpdate(registration, workers) ? ("available" as const) : ("current" as const);
    }

    if (!options.canReload()) return "saving" as const;
    if (candidate === registration.waiting) {
      yield* Effect.try({
        try: () => candidate.postMessage({ type: "activate-update" }),
        catch: installError,
      });
    }
    yield* waitForWorker(
      candidate,
      () => (!workers.controller || workers.controller === candidate) && candidate.state === "activated",
      workers,
    );
    if (!options.canReload()) return "saving" as const;
    options.reload();
    return "reloading" as const;
  });

  return { run, update };
}
