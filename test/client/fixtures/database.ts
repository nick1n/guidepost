import "fake-indexeddb/auto";
import Dexie from "dexie";
import { Effect } from "effect";
import { afterEach } from "vitest";
import { DatabaseSession } from "#lib/app/database/session.ts";

/** Each session models one tab. Close them all before deleting the test databases. */
export function databaseFixture() {
  const sessions: DatabaseSession[] = [];
  const databases = new Set<string>();

  afterEach(async () => {
    await Effect.runPromise(Effect.forEach(sessions, (session) => session.finalize, { discard: true }));
    sessions.length = 0;
    for (const name of databases) await Dexie.delete(name);
    databases.clear();
  });

  return (name = `guidepost-test-${crypto.randomUUID()}`) => {
    databases.add(name);
    function session() {
      const tab = new DatabaseSession(name);
      sessions.push(tab);
      return tab;
    }
    return { name, session, inspect: session().open };
  };
}
