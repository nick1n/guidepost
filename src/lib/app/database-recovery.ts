import Dexie from "dexie";
import type { Database } from "./database.ts";

/** Temporary development reset. Inspect the installed schema before Dexie can patch it on open. */
export async function clearIncompatibleTestData(expected: Database) {
  const inspect = async () => {
    if (indexedDB.databases && !(await indexedDB.databases()).some(({ name }) => name === expected.name)) return;

    // Without a declared version Dexie reads the existing stores and indexes as-is.
    const installed = new Dexie(expected.name);
    try {
      await installed.open();
      // An older client must stop before Dexie attempts to open or patch an unknown schema.
      if (installed.verno !== 1 && installed.verno !== 2 && installed.verno !== 3) {
        throw new Error(`Unsupported Guidepost database version ${installed.verno}`);
      }
      // Dexie can finish opening after a failed schema inspection. Never reset on an incomplete read.
      if (installed.tables.length !== installed.backendDB().objectStoreNames.length) {
        throw new Error("Could not inspect all Guidepost tables");
      }
      const matches =
        installed.verno === expected.verno &&
        installed.tables.length === expected.tables.length &&
        expected.tables.every(({ name, schema }) => {
          const actual = installed.tables.find((table) => table.name === name)?.schema;
          return (
            actual?.primKey.src === schema.primKey.src &&
            actual.indexes.length === schema.indexes.length &&
            schema.indexes.every((index) =>
              actual.indexes.some((other) => other.name === index.name && other.keyPath === index.keyPath && other.src === index.src),
            )
          );
        });
      if (matches) return;
    } catch (cause) {
      if (cause instanceof Dexie.NoSuchDatabaseError) return;
      throw cause;
    } finally {
      installed.close();
    }
    await Dexie.delete(expected.name);
  };

  // Two tabs must not both decide to delete the same database before either resets it.
  if (navigator.locks) await navigator.locks.request(`guidepost-reset:${expected.name}`, inspect);
  else await inspect();
}
