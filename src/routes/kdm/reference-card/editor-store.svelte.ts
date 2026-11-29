import { Deferred, Effect, Fiber } from "effect";
import { untrack } from "svelte";
import type { Actions } from "#lib/app/actions.ts";
import { decodeBackgroundImage } from "./card-assets";
import type { Card } from "./card";
import type { createDraftStore } from "./dexie-draft";
import { DraftError, type Draft } from "./draft-record";
import { cardFromTemplate, editedCardFields, initialCard, mergeTemplateEdits, type TemplateId } from "./templates";

export function createEditorStore(actions: Actions) {
  let card = $state<Card>({ ...initialCard });
  let baseline = $state.raw<Card>(initialCard);
  let template = $state<TemplateId | "">("");
  let ready = $state(false);
  let saving = $state(false);
  let error = $state("");
  let canRetry = $state(false);

  let store: ReturnType<typeof createDraftStore> | undefined;
  let revision: string | undefined;
  let loadFiber: Fiber.Fiber<unknown, unknown> | undefined;
  let flushDelay: Deferred.Deferred<void> | undefined;
  let pending: Draft | undefined;
  let lastKey: string;
  let lastSource: Blob | undefined;
  let writable = false;
  let disposed = false;

  function snapshot(): Draft {
    const { backgroundImage, ...fields } = card;
    const { backgroundImage: _, ...baselineFields } = baseline;
    const draft = {
      card: $state.snapshot(fields),
      baseline: $state.snapshot(baselineFields),
      template,
    };
    if (!backgroundImage) return draft;
    const { bitmap: _bitmap, ...image } = backgroundImage;
    return { ...draft, image };
  }

  function snapshotKey({ image, ...draft }: Draft) {
    if (!image) return JSON.stringify(draft);
    const { source: _source, ...placement } = image;
    return JSON.stringify({ ...draft, placement });
  }

  function savePending(debounce = true) {
    const adapter = store;
    if (!writable || !adapter || saving || !pending) return;
    saving = true;
    canRetry = false;
    actions.run(
      Effect.gen(function* () {
        if (debounce && !disposed) {
          const flush = yield* Deferred.make<void>();
          flushDelay = flush;
          yield* Effect.raceFirst(Effect.sleep("250 millis"), Deferred.await(flush));
          flushDelay = undefined;
        }
        // Each transaction completes before the newest waiting snapshot is written.
        while (pending) {
          const next = pending;
          pending = undefined;
          revision = yield* adapter.save(next, revision).pipe(
            Effect.tapError((failure) =>
              Effect.sync(() => {
                pending ??= next;
                writable = !failure.conflict;
                error = failure.message;
                canRetry = writable && !disposed;
              }),
            ),
          );
          error = "";
        }
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            saving = false;
            if (disposed) adapter.close();
          }),
        ),
      ),
    );
  }

  function enqueue(draft: Draft) {
    if (!writable) return;
    const key = snapshotKey(draft);
    const source = draft.image?.source;
    if (key === lastKey && source === lastSource) return;
    lastKey = key;
    lastSource = source;
    pending = draft;
    savePending(!disposed);
  }

  // Synchronize the editable card with IndexedDB when a persisted field changes.
  $effect(() => {
    if (!ready) return;
    const draft = snapshot();
    untrack(() => enqueue(draft));
  });

  function start() {
    loadFiber = actions.run(
      Effect.gen(function* () {
        const module = yield* Effect.tryPromise({
          try: () => import("./dexie-draft"),
          catch: (cause) => new DraftError({ message: "Could not start card draft storage.", cause }),
        });
        const adapter = module.createDraftStore();
        store = adapter;
        const saved = yield* adapter.load();
        if (saved) {
          const draft = saved.draft;
          const image = draft.image;
          const bitmap = image ? yield* decodeBackgroundImage(image.source) : undefined;
          card = { ...draft.card, ...(image && bitmap ? { backgroundImage: { ...image, bitmap } } : {}) };
          baseline = draft.baseline;
          template = draft.template;
          revision = saved.revision;
        }
        const initial = snapshot();
        lastKey = snapshotKey(initial);
        lastSource = initial.image?.source;
        writable = true;
      }).pipe(
        Effect.tapError((failure) =>
          Effect.sync(() => {
            store?.close();
            store = undefined;
            error = failure.message;
          }),
        ),
        Effect.ensuring(
          Effect.sync(() => {
            if (!disposed) ready = true;
          }),
        ),
      ),
    );
  }

  function dispose() {
    disposed = true;
    if (loadFiber) Effect.runFork(Fiber.interrupt(loadFiber));
    if (ready) enqueue(snapshot());
    if (flushDelay) Effect.runFork(Deferred.succeed(flushDelay, undefined));
    if (!saving) store?.close();
  }

  function applyTemplate(id: TemplateId, keepEdits: boolean) {
    const next = cardFromTemplate(id);
    if (keepEdits) {
      const merged = mergeTemplateEdits(next, card, baseline);
      baseline = merged.baseline;
      card = merged.card;
    } else {
      baseline = next;
      card = { ...next };
    }
    template = id;
  }

  return {
    get card() {
      return card;
    },
    get template() {
      return template;
    },
    get ready() {
      return ready;
    },
    get saving() {
      return saving;
    },
    get error() {
      return error;
    },
    get canRetry() {
      return canRetry;
    },
    start,
    dispose,
    hasEdits: () => editedCardFields(card, baseline).length > 0,
    clearTemplateSelection: () => (template = ""),
    applyTemplate,
    retry: () => savePending(false),
  };
}
