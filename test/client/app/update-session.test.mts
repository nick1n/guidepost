import { assert, expect, it } from "@effect/vitest";
import { Effect, Fiber, Latch } from "effect";
import { TestClock } from "effect/testing";
import { afterEach, vi } from "vitest";
import { createUpdateSession } from "#lib/app/update-session.ts";

afterEach(() => vi.unstubAllGlobals());

function fixture(postMessage: (message: { type: "activate-update" }) => void = () => {}) {
  const current = Object.assign(new EventTarget(), { state: "activated" });
  const waiting = Object.assign(new EventTarget(), { state: "installed", postMessage: vi.fn(postMessage) });
  const registration = Object.assign(new EventTarget(), {
    active: current,
    waiting: waiting as typeof waiting | null,
    installing: null as EventTarget | null,
    update: vi.fn(() => Promise.resolve()),
  });
  const workers = Object.assign(new EventTarget(), {
    controller: current,
    getRegistration: () => Promise.resolve(registration),
    ready: Promise.resolve(registration),
  });
  const browser = { onLine: true, serviceWorker: workers };
  const page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("navigator", browser);
  vi.stubGlobal("document", page);
  function setHidden(hidden: boolean) {
    page.hidden = hidden;
    page.dispatchEvent(new Event("visibilitychange"));
  }
  const available = vi.fn();
  const checking = vi.fn<(checking: boolean) => void>();
  const canReload = vi.fn(() => true);
  const reload = vi.fn();
  const session = createUpdateSession({ available, checking, canReload, reload });
  function activate() {
    registration.waiting = null;
    registration.active = workers.controller = waiting;
    workers.dispatchEvent(new Event("controllerchange"));
    waiting.state = "activated";
    waiting.dispatchEvent(new Event("statechange"));
  }
  return { session, available, checking, canReload, reload, registration, waiting, activate, browser, setHidden };
}

it.effect("checks on startup and every four hours while visible and online", () =>
  Effect.gen(function* () {
    const { session, registration, browser, setHidden } = fixture();
    registration.waiting = null;
    yield* session.run().pipe(Effect.forkScoped);
    yield* TestClock.adjust("239 minutes");
    expect(registration.update).toHaveBeenCalledOnce();
    yield* TestClock.adjust("1 minute");
    expect(registration.update).toHaveBeenCalledTimes(2);
    setHidden(true);
    yield* TestClock.adjust("4 hours");
    expect(registration.update).toHaveBeenCalledTimes(2);
    browser.onLine = false;
    setHidden(false);
    yield* TestClock.adjust("4 hours");
    expect(registration.update).toHaveBeenCalledTimes(2);
  }).pipe(Effect.scoped),
);

it.effect("checks on return after an hour and skips a nearby scheduled check", () =>
  Effect.gen(function* () {
    const { session, registration, setHidden } = fixture();
    registration.waiting = null;
    const running = yield* session.run().pipe(Effect.forkScoped);
    yield* TestClock.adjust("59 minutes");
    setHidden(true);
    setHidden(false);
    yield* TestClock.adjust("1 minute");
    expect(registration.update).toHaveBeenCalledOnce();
    setHidden(true);
    yield* TestClock.adjust(0);
    expect(registration.update).toHaveBeenCalledOnce();
    setHidden(false);
    yield* TestClock.adjust(0);
    expect(registration.update).toHaveBeenCalledTimes(2);
    yield* TestClock.adjust("179 minutes");
    setHidden(true);
    setHidden(false);
    yield* TestClock.adjust(0);
    expect(registration.update).toHaveBeenCalledTimes(3);
    yield* TestClock.adjust("1 minute");
    expect(registration.update).toHaveBeenCalledTimes(3);
    yield* Fiber.interrupt(running);
    yield* TestClock.adjust("4 hours");
    setHidden(true);
    setHidden(false);
    yield* TestClock.adjust(0);
    expect(registration.update).toHaveBeenCalledTimes(3);
  }).pipe(Effect.scoped),
);

it.effect("allows a manual check at any time and counts it toward the return interval", () =>
  Effect.gen(function* () {
    const { session, registration, setHidden } = fixture();
    registration.waiting = null;
    yield* session.run().pipe(Effect.forkScoped);
    yield* TestClock.adjust("50 minutes");
    expect(yield* session.update(false)).toBe("current");
    yield* TestClock.adjust("15 minutes");
    setHidden(true);
    setHidden(false);
    yield* TestClock.adjust(0);
    expect(registration.update).toHaveBeenCalledTimes(2);
  }).pipe(Effect.scoped),
);

it.effect("keeps checking while a background update installs", () =>
  Effect.gen(function* () {
    const requested = yield* Latch.make();
    const requestFinished = yield* Latch.make();
    const request = Promise.withResolvers<void>();
    const { session, available, checking, registration, waiting } = fixture();
    registration.waiting = null;
    registration.update.mockImplementation(() => {
      requested.openUnsafe();
      return request.promise;
    });

    yield* session.run().pipe(Effect.forkScoped);
    yield* requested.await;
    expect(checking).toHaveBeenLastCalledWith(true);

    waiting.state = "installing";
    registration.installing = waiting;
    registration.dispatchEvent(new Event("updatefound"));
    checking.mockImplementationOnce(() => requestFinished.openUnsafe());
    request.resolve();
    yield* requestFinished.await;
    expect(checking).toHaveBeenLastCalledWith(true);

    registration.installing = null;
    registration.waiting = waiting;
    waiting.state = "installed";
    waiting.dispatchEvent(new Event("statechange"));
    expect(available).toHaveBeenLastCalledWith(true);
    expect(checking).toHaveBeenLastCalledWith(false);
  }).pipe(Effect.scoped),
);

it.effect("offers an already waiting update and leaves the current tab open while changes are saving", () =>
  Effect.gen(function* () {
    const { session, available, canReload, reload, waiting } = fixture();
    canReload.mockReturnValue(false);
    expect(yield* session.update(false)).toBe("available");
    expect(yield* session.update(true)).toBe("saving");
    expect(available).toHaveBeenCalledExactlyOnceWith(true);
    expect(waiting.postMessage).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  }),
);

it.effect("waits for activation and checks for new writes again before reloading", () =>
  Effect.gen(function* () {
    const sent = yield* Latch.make();
    const { session, canReload, reload, waiting, activate } = fixture(() => sent.openUnsafe());
    const applying = yield* session.update(true).pipe(Effect.forkScoped);
    yield* sent.await;
    expect(waiting.postMessage).toHaveBeenCalledExactlyOnceWith({ type: "activate-update" });
    expect(reload).not.toHaveBeenCalled();
    canReload.mockReturnValue(false);
    activate();
    expect(yield* Fiber.join(applying)).toBe("saving");
    expect(reload).not.toHaveBeenCalled();
    canReload.mockReturnValue(true);
    assert.strictEqual(yield* session.update(true), "reloading");
    expect(reload).toHaveBeenCalledOnce();
  }).pipe(Effect.scoped),
);
