import { expect, it } from "@effect/vitest";
import { Deferred, Effect, Fiber } from "effect";
import { DatabaseService, DatabaseSession } from "#lib/app/database/session.ts";
import { Notifications } from "#lib/app/notifications/notifications.ts";
import { createPreferenceLifecycle } from "#lib/app/preferences/preference-lifecycle.ts";

it.effect("starts independent sessions and waits for their finalizers on interruption", () =>
  Effect.gen(function* () {
    const started = [yield* Deferred.make<void>(), yield* Deferred.make<void>()];
    const finalizerStarted = [yield* Deferred.make<void>(), yield* Deferred.make<void>()];
    const releaseFinalizers = yield* Deferred.make<void>();
    const interrupted = yield* Deferred.make<void>();
    const database = new DatabaseSession();
    const finalized: number[] = [];
    let pending = false;
    let calls = 0;
    const session = (index: number) => ({
      get hasPendingChanges() {
        return index === 0 && pending;
      },
      run: (shared: DatabaseSession) => {
        expect(shared).toBe(database);
        calls++;
        return Deferred.succeed(started[index], undefined).pipe(
          Effect.andThen(Effect.never),
          Effect.ensuring(
            Effect.gen(function* () {
              yield* Deferred.succeed(finalizerStarted[index], undefined);
              yield* Deferred.await(releaseFinalizers);
              finalized.push(index);
            }),
          ),
        );
      },
    });
    const lifecycle = createPreferenceLifecycle(session(0), session(1));
    const run = lifecycle.run().pipe(Effect.provide(DatabaseService.layer(database)));
    expect(calls).toBe(0);
    expect(lifecycle.hasPendingChanges).toBe(false);
    pending = true;
    expect(lifecycle.hasPendingChanges).toBe(true);

    const fiber = yield* run.pipe(Effect.provide(Notifications.layer), Effect.forkChild);
    yield* Deferred.await(started[0]);
    yield* Deferred.await(started[1]);
    expect(calls).toBe(2);

    const interruption = yield* Fiber.interrupt(fiber).pipe(Effect.andThen(Deferred.succeed(interrupted, undefined)), Effect.forkChild);
    yield* Deferred.await(finalizerStarted[0]);
    yield* Deferred.await(finalizerStarted[1]);
    expect(yield* Deferred.isDone(interrupted)).toBe(false);
    yield* Deferred.succeed(releaseFinalizers, undefined);
    yield* Fiber.join(interruption);
    expect(finalized.sort()).toEqual([0, 1]);
    expect(yield* Deferred.isDone(interrupted)).toBe(true);
  }),
);
