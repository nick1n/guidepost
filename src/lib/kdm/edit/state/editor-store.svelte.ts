import { Deferred, Effect, Fiber } from "effect";
import { untrack } from "svelte";
import type { Actions } from "#lib/app/actions.ts";
import { decodeBackgroundImage } from "../card-assets";
import type { Card } from "../card-model";
import { captureCardSnapshot, restoreCardSnapshot, restoreSnapshotImage, type CardSnapshot } from "../card-snapshot";
import type { createDraftStore } from "./dexie-draft";
import { DraftError, type Draft } from "./draft-record";
import { cardFromTemplate, editedCardFields, initialCard, mergeTemplateEdits, type TemplateId } from "../templates";

export function createEditorStore(actions: Actions, releaseBackground: () => void) {
  let card = $state<Card>({ ...initialCard });
  let baseline = $state.raw<Card>(initialCard);
  let template = $state<TemplateId | "">("");
  let ready = $state(false);
  let saving = $state(false);
  let error = $state("");
  let canRetry = $state(false);
  let loadRecovery = $state<"retry" | "reset">();
  let imageError = $state(false);
  let restoringImage = $state(false);
  let retainedImage = $state.raw<CardSnapshot["image"]>();

  let store: ReturnType<typeof createDraftStore> | undefined;
  let revision: string | undefined;
  let loadFiber: Fiber.Fiber<unknown, unknown> | undefined;
  let imageFiber: Fiber.Fiber<unknown, unknown> | undefined;
  let recoveryRequest: symbol | undefined;
  let flushDelay: Deferred.Deferred<void> | undefined;
  let pending: Draft | undefined;
  let lastKey: string;
  let lastSource: Blob | undefined;
  let writable = false;
  let disposed = false;
  const initialSnapshot = captureCardSnapshot(initialCard, initialCard, "");

  function snapshot(): Draft {
    return captureCardSnapshot(card, baseline, template, retainedImage);
  }

  function replaceCard(snapshot: CardSnapshot) {
    releaseBackground();
    clearRetainedImage();
    const restored = restoreCardSnapshot(snapshot);
    card = restored.card;
    baseline = restored.baseline;
    template = restored.template;
    retainedImage = restored.image;
    retryImage();
  }

  function recoverImage(image: NonNullable<CardSnapshot["image"]>) {
    return decodeBackgroundImage(image.source).pipe(
      Effect.match({
        onFailure: () => {
          if (retainedImage === image) imageError = true;
        },
        onSuccess: (bitmap) => {
          if (disposed || retainedImage !== image) {
            bitmap.close();
            return;
          }
          card.backgroundImage = restoreSnapshotImage(image, bitmap);
          retainedImage = undefined;
          imageError = false;
        },
      }),
    );
  }

  function retryImage() {
    const image = retainedImage;
    if (!image || restoringImage) return;
    const request = Symbol();
    recoveryRequest = request;
    restoringImage = true;
    imageFiber = actions.run(
      recoverImage(image).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            if (recoveryRequest === request) restoringImage = false;
          }),
        ),
      ),
    );
  }

  function clearRetainedImage() {
    retainedImage = undefined;
    imageError = false;
    recoveryRequest = undefined;
    restoringImage = false;
    if (imageFiber) Effect.runFork(Fiber.interrupt(imageFiber));
    imageFiber = undefined;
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

  function enableAutosave(saved?: Draft) {
    const confirmed = saved ? snapshot() : initialSnapshot;
    lastKey = snapshotKey(confirmed);
    lastSource = confirmed.image?.source;
    writable = true;
  }

  function recoverDraft(operation: Effect.Effect<void, DraftError>) {
    ready = false;
    loadRecovery = undefined;
    error = "";
    loadFiber = actions.run(
      operation.pipe(
        Effect.tapError((failure) =>
          Effect.sync(() => {
            loadRecovery = failure.unreadable ? "reset" : "retry";
            if (!failure.unreadable) {
              store?.close();
              store = undefined;
            }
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

  function start() {
    recoverDraft(
      Effect.gen(function* () {
        const module = yield* Effect.tryPromise({
          try: () => import("./dexie-draft"),
          catch: (cause) => new DraftError({ message: "Could not start card draft storage.", cause }),
        });
        const adapter = module.createDraftStore();
        store = adapter;
        const saved = yield* adapter.load();
        if (saved) replaceCard(saved.draft);
        revision = saved?.revision;
        enableAutosave(saved?.draft);
      }),
    );
  }

  function resetUnreadable() {
    if (loadRecovery !== "reset" || !store) return;
    recoverDraft(
      store.resetUnreadable().pipe(
        Effect.tap(() =>
          Effect.sync(() => {
            revision = undefined;
            enableAutosave();
          }),
        ),
      ),
    );
  }

  function dispose() {
    disposed = true;
    if (loadFiber) Effect.runFork(Fiber.interrupt(loadFiber));
    if (ready) enqueue(snapshot());
    clearRetainedImage();
    if (flushDelay) Effect.runFork(Deferred.succeed(flushDelay, undefined));
    if (!saving) store?.close();
  }

  function applyTemplate(id: TemplateId, keepEdits: boolean) {
    const next = cardFromTemplate(id);
    if (keepEdits) {
      const merged = mergeTemplateEdits(next, card, baseline);
      baseline = merged.baseline;
      card = merged.card;
      template = id;
    } else {
      replaceCard(captureCardSnapshot(next, next, id));
    }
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
    get loadRecovery() {
      return loadRecovery;
    },
    get imageError() {
      return imageError;
    },
    get restoringImage() {
      return restoringImage;
    },
    start,
    resetUnreadable,
    dispose,
    hasEdits: () => !!retainedImage || editedCardFields(card, baseline).length > 0,
    hasUnsavedStartupEdits: () => snapshotKey(snapshot()) !== snapshotKey(initialSnapshot),
    clearTemplateSelection: () => (template = ""),
    applyTemplate,
    snapshot,
    importSnapshot: replaceCard,
    retryImage,
    clearRetainedImage,
    retry: () => savePending(false),
  };
}
