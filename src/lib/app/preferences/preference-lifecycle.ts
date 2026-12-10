import { Effect, Scope } from "effect";
import { reportAction, type ActionError } from "#lib/app/actions.ts";

type StoredPreferences = {
  readonly hasPendingChanges: boolean;
  run(): Effect.Effect<void, ActionError>;
};

export function createPreferenceLifecycle(...sessions: StoredPreferences[]) {
  return {
    get hasPendingChanges() {
      return sessions.some((session) => session.hasPendingChanges);
    },
    run: Effect.fn("Preferences.run")(
      function* () {
        yield* Effect.forEach(sessions, (session) => reportAction(session.run()).pipe(Effect.forkScoped), { discard: true });
        return yield* Effect.never;
      },
      (run) => Effect.flatMap(Scope.make("parallel"), (scope) => Scope.use(run, scope)),
    ),
  };
}
