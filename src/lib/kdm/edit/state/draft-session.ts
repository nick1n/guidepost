import { Effect, Fiber } from "effect";
import type { Actions } from "#lib/app/actions.ts";
import type { DatabaseInvalidated } from "#lib/app/database/errors.ts";
import type { DatabaseSession } from "#lib/app/database/session.ts";
import type { Draft, DraftError } from "./draft-record";

export function draftIdentity({ image, ...draft }: Draft) {
  if (!image) return { key: JSON.stringify(draft), source: undefined };
  const { source, ...placement } = image;
  return { key: JSON.stringify({ ...draft, placement }), source };
}

export type DraftIdentity = ReturnType<typeof draftIdentity>;
export type SaveFailure = DraftError | DatabaseInvalidated;

type Recovery = {
  draft: Draft;
  confirmed: DraftIdentity;
  revision: string | undefined;
  sharedPreview: boolean;
  failure: SaveFailure;
};

// Route changes can remount the editor before its last write reaches IndexedDB.
class DraftSession {
  private writer?: Fiber.Fiber<void, SaveFailure>;
  private recovery?: Recovery;

  constructor(private readonly database: DatabaseSession) {}

  get hasPendingChanges() {
    return !!this.recovery;
  }

  runSave(actions: Actions, save: Effect.Effect<void, SaveFailure>) {
    const writer = actions.run(this.writer ? Effect.andThen(Fiber.await(this.writer), save) : save);
    this.writer = writer;
    writer.addObserver(() => {
      if (this.writer === writer) this.writer = undefined;
    });
    this.database.waitFor(writer);
  }

  readonly takeRecovery = Effect.gen({ self: this }, function* () {
    while (this.writer) yield* Fiber.await(this.writer);
    const recovery = this.recovery;
    this.clearRecovery();
    return recovery;
  });

  retainRecovery(recovery: Recovery) {
    this.recovery = recovery;
  }

  clearRecovery() {
    this.recovery = undefined;
  }
}

const sessions = new WeakMap<DatabaseSession, DraftSession>();

export function draftSession(database: DatabaseSession) {
  let session = sessions.get(database);
  if (!session) {
    session = new DraftSession(database);
    sessions.set(database, session);
  }
  return session;
}
