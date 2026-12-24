import { Deferred, Effect, Fiber } from "effect";
import { untrack } from "svelte";
import type { Actions } from "#lib/app/actions.ts";
import type { DatabaseInvalidated } from "#lib/app/database/errors.ts";
import type { DatabaseSession } from "#lib/app/database/session.ts";
import { decodeBackgroundImage } from "../render/assets";
import type { Card } from "../model/card";
import { captureCardSnapshot, restoreCardSnapshot, restoreSnapshotImage, type CardSnapshot } from "../model/snapshot";
import type { createDraftStore } from "./dexie-store";
import { DraftError, type Draft } from "./draft-record";
import { cardFromTemplate, editedCardFields, initialCard, mergeTemplateEdits, type TemplateId } from "../model/templates";

import { draftIdentity, draftSession, type DraftIdentity, type SaveFailure } from "./draft-session";

function sameDraft(left: DraftIdentity, right: DraftIdentity) {
  return left.key === right.key && left.source === right.source;
}

const createAdapter = (session: DatabaseSession) =>
  Effect.tryPromise({
    try: () => import("./dexie-store"),
    catch: (cause) => new DraftError({ message: "Could not start card draft storage.", cause }),
  }).pipe(Effect.map((module) => module.createDraftStore(session)));

export function createEditorStore(actions: Actions, session: DatabaseSession, releaseBackground: () => void) {
  const drafts = draftSession(session);
  let card = $state<Card>({ ...initialCard });
  let baseline = $state.raw<Card>(initialCard);
  let template = $state<TemplateId | "">("");
  let ready = $state(false);
  let sharedPreview = $state(false);
  let saving = $state(false);
  let error = $state.raw<SaveFailure>();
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
  let writable = false;
  let disposed = $state(false);
  const initialSnapshot = captureCardSnapshot(initialCard, initialCard, "");
  const initialIdentity = draftIdentity(initialSnapshot);
  let confirmed = $state.raw(initialIdentity);
  let queued = initialIdentity;
  const currentDraft = $derived.by(snapshot);
  const currentIdentity = $derived(draftIdentity(currentDraft));
  const hasUnsavedChanges = $derived(!sameDraft(currentIdentity, confirmed));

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

  function saveFailed(failure: SaveFailure) {
    if (disposed && pending) {
      drafts.recovery = { draft: pending, confirmed, revision, sharedPreview, failure };
      return;
    }
    writable = failure._tag === "ReferenceCardDraftError" && !failure.conflict;
    error = failure;
    canRetry = writable;
  }

  function savePending(debounce = true) {
    if (!writable || saving || !pending) return;
    saving = true;
    canRetry = false;
    const delay = debounce && !disposed && !sharedPreview ? Deferred.makeUnsafe<void>() : undefined;
    flushDelay = delay;
    const previous = drafts.writer;
    const save = actions.run(
      Effect.gen(function* () {
        if (previous) yield* Fiber.await(previous);
        if (delay) yield* Effect.raceFirst(Effect.sleep("250 millis"), Deferred.await(delay));
        const adapter = (store ??= yield* createAdapter(session));
        // Each transaction completes before the newest waiting snapshot is written.
        while (pending) {
          const next = pending;
          revision = yield* sharedPreview ? adapter.replace(next) : adapter.save(next, revision);
          drafts.recovery = undefined;
          if (pending === next) pending = undefined;
          confirmed = draftIdentity(next);
          sharedPreview = false;
          error = undefined;
        }
      }).pipe(
        Effect.tapError((failure) => Effect.sync(() => saveFailed(failure))),
        Effect.ensuring(
          Effect.sync(() => {
            flushDelay = undefined;
            saving = false;
          }),
        ),
      ),
    );
    drafts.writer = save;
    save.addObserver(() => {
      if (drafts.writer === save) drafts.writer = undefined;
    });
    session.waitFor(save);
  }

  function enqueue(draft: Draft, identity: DraftIdentity) {
    if (!writable || sameDraft(identity, queued)) return;
    queued = identity;
    pending = draft;
    savePending();
  }

  function flushPendingEdits() {
    if (ready) enqueue(currentDraft, currentIdentity);
    if (flushDelay) Deferred.doneUnsafe(flushDelay, Effect.void);
  }

  // Synchronize the editable card with IndexedDB when a persisted field changes.
  $effect(() => {
    if (!ready) return;
    const draft = currentDraft;
    const identity = currentIdentity;
    untrack(() => enqueue(draft, identity));
  });

  function enableAutosave(identity = initialIdentity) {
    confirmed = identity;
    queued = confirmed;
    writable = true;
  }

  function recoverDraft(operation: Effect.Effect<void, DraftError | DatabaseInvalidated>) {
    ready = false;
    loadRecovery = undefined;
    error = undefined;
    loadFiber = actions.run(
      operation.pipe(
        Effect.tapError((failure) =>
          Effect.sync(() => {
            if (failure._tag === "ReferenceCardDraftError") loadRecovery = failure.unreadable ? "reset" : "retry";
            error = failure;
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

  function start(sharedCard?: Card) {
    if (disposed || error?._tag === "DatabaseInvalidated") return;
    if (sharedCard) {
      replaceCard(captureCardSnapshot(sharedCard, sharedCard, ""));
      enableAutosave(currentIdentity);
      sharedPreview = true;
      ready = true;
      return;
    }
    recoverDraft(
      Effect.gen(function* () {
        const adapter = (store ??= yield* createAdapter(session));
        const writer = drafts.writer;
        if (writer) yield* Fiber.await(writer);
        const recovery = drafts.recovery;
        if (recovery) {
          replaceCard(recovery.draft);
          pending = recovery.draft;
          queued = currentIdentity;
          confirmed = recovery.confirmed;
          revision = recovery.revision;
          sharedPreview = recovery.sharedPreview;
          saveFailed(recovery.failure);
          drafts.recovery = undefined;
          return;
        }
        const saved = yield* adapter.load();
        if (saved) replaceCard(saved.draft);
        revision = saved?.revision;
        enableAutosave(saved ? currentIdentity : initialIdentity);
      }),
    );
  }

  function resetUnreadable() {
    if (disposed || loadRecovery !== "reset" || !store) return;
    recoverDraft(
      store.resetUnreadable().pipe(
        Effect.tap(() =>
          Effect.sync(() => {
            revision = undefined;
            replaceCard(initialSnapshot);
            enableAutosave();
          }),
        ),
      ),
    );
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (loadFiber) Effect.runFork(Fiber.interrupt(loadFiber));
    flushPendingEdits();
    writable = false;
    clearRetainedImage();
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
    get sharedPreview() {
      return sharedPreview;
    },
    get hasPendingChanges() {
      return !disposed && (saving || hasUnsavedChanges);
    },
    get hasBlockedEdits() {
      return hasUnsavedChanges && (!writable || (!saving && !!error));
    },
    get error() {
      if (error?._tag === "DatabaseInvalidated" && hasUnsavedChanges) {
        return "Database changed. Export your edits from the menu, then reload this page.";
      }
      return error?.message ?? "";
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
    flushPendingEdits,
    mount(sharedCard?: Card) {
      const stop = session.registerWriter(dispose);
      start(sharedCard);
      return stop;
    },
    hasEdits: () => !!retainedImage || editedCardFields(card, baseline).length > 0,
    hasUnsavedStartupEdits: () => !sameDraft(currentIdentity, initialIdentity),
    clearTemplateSelection: () => (template = ""),
    applyTemplate,
    snapshot,
    importSnapshot: replaceCard,
    retryImage,
    clearRetainedImage,
    retry: () => savePending(false),
  };
}
