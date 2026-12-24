import type { Fiber } from "effect";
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
  writer?: Fiber.Fiber<unknown, unknown>;
  recovery?: Recovery;

  get hasPendingChanges() {
    return !!this.recovery;
  }
}

const sessions = new WeakMap<DatabaseSession, DraftSession>();

export function draftSession(database: DatabaseSession) {
  let session = sessions.get(database);
  if (!session) {
    session = new DraftSession();
    sessions.set(database, session);
  }
  return session;
}
