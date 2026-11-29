import { assert, expect, it } from "@effect/vitest";
import { Effect, Fiber, Latch } from "effect";
import { afterEach, vi } from "vitest";
import { createUpdateSession } from "#lib/app/update-session.ts";

afterEach(() => vi.unstubAllGlobals());

function fixture(postMessage: (message: unknown) => void = () => {}) {
  const current = Object.assign(new EventTarget(), { state: "activated" });
  const waiting = Object.assign(new EventTarget(), { state: "installed", postMessage: vi.fn(postMessage) });
  const registration = { active: current, waiting: waiting as typeof waiting | null };
  const workers = Object.assign(new EventTarget(), {
    controller: current,
    getRegistration: () => Promise.resolve(registration),
  });
  vi.stubGlobal("navigator", { serviceWorker: workers });
  const available = vi.fn();
  const canReload = vi.fn(() => true);
  const reload = vi.fn();
  const session = createUpdateSession({ available, canReload, reload });
  function activate() {
    registration.waiting = null;
    registration.active = workers.controller = waiting;
    workers.dispatchEvent(new Event("controllerchange"));
    waiting.state = "activated";
    waiting.dispatchEvent(new Event("statechange"));
  }
  return { session, available, canReload, reload, waiting, activate };
}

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
