<script lang="ts">
  import { beforeNavigate } from "$app/navigation";
  import { getActions } from "#lib/app/actions.ts";
  import BackToTop from "#lib/components/BackToTop.svelte";
  import Modal from "#lib/components/Modal.svelte";
  import { onMount } from "svelte";
  import { on } from "svelte/events";
  import { createBackgroundEditor } from "#lib/kdm/edit/ui/background-editor.svelte.ts";
  import CardFields from "#lib/kdm/edit/ui/CardFields.svelte";
  import CardFileActions from "#lib/kdm/edit/ui/CardFileActions.svelte";
  import CardPreview, { type PreviewStatus } from "#lib/kdm/edit/ui/CardPreview.svelte";
  import { createCardPreview } from "#lib/kdm/edit/ui/card-preview.svelte.ts";
  import { createEditorStore } from "#lib/kdm/edit/state/editor-store.svelte.ts";

  const actions = getActions();
  const draft = createEditorStore(actions, (): void => {
    backgroundEditor.remove();
  });
  const card = $derived(draft.card);
  const preview = createCardPreview(actions, () => card);
  const backgroundEditor = createBackgroundEditor(
    () => card,
    () => preview.metrics?.backgroundHeight,
    actions,
    draft.clearRetainedImage,
  );
  let recoveryConfirmation: Modal;
  let pendingRecovery = $state<"retry" | "reset">("retry");
  let fileError = $state("");

  const loadingMessage = $derived.by(() => {
    if (draft.loadRecovery || preview.assetError || preview.recipeError) return "";
    if (draft.ready && preview.loadingRecipeArtwork) return "Loading recipe background…";
    if (!draft.ready || !preview.artworkReady) return "Loading card editor…";
    if (card.background === "Custom" && draft.restoringImage) return "Restoring background image…";
    return "";
  });

  const previewWarning = $derived.by(() => {
    const metrics = preview.metrics;
    if (!draft.ready || !preview.artworkReady || !metrics) return "";
    if (metrics.titleOverflow && metrics.subtitleOverflow) return "Shorten the title and subtitle to fit the header at full size.";
    if (metrics.titleOverflow) return "Shorten the title to fit the header at full size.";
    if (metrics.subtitleOverflow) return "Shorten the subtitle to fit the header at full size.";
    if (metrics.footerOverflow) return "Shorten the footer text to fit it on the card.";
    if (!metrics.fits) return "Shorten the body content to fit it on the card.";
    if (metrics.bodyOverlap) return "Increase the line height to keep the body text from overlapping.";
    if (metrics.bodyClipped) return "Adjust the body typography to keep the body text inside the card.";
    return "";
  });

  const status = $derived.by<PreviewStatus | undefined>(() => {
    if (draft.loadRecovery) {
      return {
        message: draft.error,
        warning: true,
        action: { label: draft.loadRecovery === "reset" ? "Reset card draft" : "Retry loading", onclick: requestDraftRecovery },
      };
    }
    if (draft.error) {
      return {
        message: draft.error,
        warning: true,
        action: draft.canRetry ? { label: "Retry", ariaLabel: "Retry draft save", onclick: draft.retry } : undefined,
      };
    }
    if (preview.assetError) {
      return {
        message: preview.assetError,
        warning: true,
        action: { label: "Retry", ariaLabel: "Retry preview assets", onclick: preview.retryAssets },
      };
    }
    if (preview.recipeError) {
      return {
        message: preview.recipeError,
        warning: true,
        action: { label: "Retry", ariaLabel: "Retry recipe backgrounds", onclick: preview.retryRecipeArtwork },
      };
    }
    if (preview.exportError) return { message: preview.exportError, warning: true };
    if (card.background === "Custom" && draft.imageError && !draft.restoringImage) {
      return {
        message: "Could not restore the background image.",
        warning: true,
        action: { label: "Retry", ariaLabel: "Retry background image", onclick: draft.retryImage },
      };
    }
    if (previewWarning) return { message: previewWarning, warning: true };
    if (loadingMessage) return { message: loadingMessage };
    if (backgroundEditor.canAdjust) return { message: "Drag to move the image. Scroll to zoom." };
  });

  onMount(() => {
    draft.start();
    const stopPreview = preview.start();
    return () => {
      draft.dispose();
      backgroundEditor.remove();
      stopPreview();
    };
  });

  function onbeforeunload(event: BeforeUnloadEvent) {
    event.preventDefault();
    event.returnValue = "";
  }

  // Register the unload prompt while a write is active or the current card has unsaved edits.
  $effect(() => {
    if (draft.shouldWarnBeforeUnload) return on(window, "beforeunload", onbeforeunload);
  });

  beforeNavigate(({ from, to, willUnload, cancel }) => {
    if (willUnload || from?.url.pathname === to?.url.pathname || !draft.hasBlockedEdits) return;
    if (!window.confirm("Leave the card editor? Your unsaved edits will be lost.")) cancel();
  });

  function requestDraftRecovery() {
    const recovery = draft.loadRecovery;
    if (!recovery) return;
    if (recovery === "retry" && !draft.hasUnsavedStartupEdits()) {
      draft.start();
      return;
    }
    pendingRecovery = recovery;
    recoveryConfirmation.show();
  }

  function confirmDraftRecovery() {
    if (pendingRecovery === "reset") draft.resetUnreadable();
    else draft.start();
  }
</script>

<svelte:head>
  <title>Reference Card Editor | Guidepost</title>
  <meta name="description" content="Make and download gear sized reference cards." />
</svelte:head>

<main class="scrollbar-stable">
  <header>
    <h1>Reference Card Editor</h1>
    <button
      class="save-button"
      type="button"
      onclick={preview.savePng}
      disabled={!draft.ready || !preview.canSave}
      aria-busy={preview.exporting}
    >
      <span class="control-icon i-material-symbols:download" aria-hidden="true"></span>
      Save PNG
    </button>
  </header>
  <CardFileActions {draft} onerror={(message) => (fileError = message)} />

  <div class="workspace">
    <CardPreview {card} {preview} {status} {fileError} {backgroundEditor} loading={!!loadingMessage} />
    <CardFields {draft} {backgroundEditor} preview={preview.metrics} oninteract={preview.preloadRecipeArtwork} />
  </div>
</main>

<BackToTop viewportThreshold={0.5} />

<Modal
  bind:this={recoveryConfirmation}
  title={pendingRecovery === "reset" ? "Reset card draft?" : "Load saved draft?"}
  description={pendingRecovery === "reset"
    ? "This deletes the unreadable saved draft and replaces your current card with the starter card. Export it first to keep your edits."
    : "If the saved draft loads, it will replace your current unsaved edits. Export the current card first to keep them."}
  confirmLabel={pendingRecovery === "reset" ? "Reset card draft" : "Load saved draft"}
  variant={pendingRecovery === "reset" ? "destructive" : "primary"}
  onconfirm={confirmDraftRecovery}
/>

<style>
  main {
    --select-border-color: var(--grey-4);
    max-inline-size: 76rem;
    margin-inline: auto;
    padding: 1.5rem 1rem 4rem;
  }

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    margin-block-end: 1.5rem;
    gap: 0.75rem;
  }

  h1 {
    font-weight: var(--font-bold);
    font-size: clamp(1.75rem, 5vw, 3rem);
    line-height: var(--line-height-tight);
    font-family: var(--font-display);
    letter-spacing: var(--letter-spacing-tight);
  }

  button {
    min-inline-size: var(--size-control);
    min-block-size: var(--size-control);
    padding: 0.5rem 1rem;
    border-radius: var(--radius-control);
    background: var(--accent);
    color: var(--background);
    font-weight: var(--font-bold);
    transition: var(--transition-colors);

    &:not(:disabled):hover {
      background: var(--blue-2);
    }

    &:disabled {
      background: var(--card);
      color: var(--muted-foreground);
      cursor: default;
    }
  }

  .save-button {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
  }

  .workspace {
    display: grid;
    align-items: start;
    gap: 1.25rem;
  }

  @media (min-width: 58rem) {
    .workspace {
      grid-template-columns: minmax(23rem, 5fr) minmax(0, 7fr);
      gap: 2rem;
    }
  }
</style>
