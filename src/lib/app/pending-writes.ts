import { createContext } from "svelte";

type WriteSource = {
  readonly hasPendingChanges: boolean;
  flushPendingEdits?: () => void;
};

export function createPendingWrites(...appSources: WriteSource[]) {
  const sources = new Set(appSources);

  function flush() {
    for (const source of sources) source.flushPendingEdits?.();
  }

  return {
    register(source: WriteSource) {
      sources.add(source);
      return () => {
        sources.delete(source);
      };
    },
    flush,
    canReload() {
      flush();
      for (const source of sources) {
        if (source.hasPendingChanges) return false;
      }
      return true;
    },
  };
}

export const [getPendingWrites, setPendingWrites] = createContext<ReturnType<typeof createPendingWrites>>();
