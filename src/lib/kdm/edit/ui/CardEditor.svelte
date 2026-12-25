<script lang="ts">
  import Button from "#lib/components/ui/Button.svelte";
  import { beforeNavigate } from "$app/navigation";
  import { page } from "$app/state";
  import { getActions } from "#lib/app/actions.ts";
  import { getDatabaseSession } from "#lib/app/database/context.ts";
  import { getPendingWrites } from "#lib/app/pending-writes.ts";
  import BackToTop from "#lib/components/BackToTop.svelte";
  import CopyField from "#lib/components/ui/CopyField.svelte";
  import CopyIcon from "#lib/components/ui/CopyIcon.svelte";
  import Modal from "#lib/components/ui/Modal.svelte";
  import { onMount, untrack } from "svelte";
  import type { Card } from "../model/card";
  import { encodeCardShare, encodeCardSharePrefix } from "../share/link";
  import { createBackgroundEditor } from "./background-editor.svelte.ts";
  import CardFields from "./CardFields.svelte";
  import CardFileActions from "./CardFileActions.svelte";
  import CardPreview, { type PreviewNotice, type PreviewStatus } from "./CardPreview.svelte";
  import { createCardPreview } from "./card-preview.svelte.ts";
  import { createEditorStore } from "../state/editor-store.svelte.ts";

  interface Props {
    sharedCard: Card | undefined;
    invalidShare: boolean;
    onsharechange: (hash: string, localDraft: boolean) => void;
  }

  let { sharedCard, invalidShare, onsharechange }: Props = $props();
  const actions = getActions();
  const pendingWrites = getPendingWrites();
  const draft = createEditorStore(actions, getDatabaseSession(), (): void => {
    backgroundEditor.remove();
  });
  const card = $derived(draft.card);
  const preview = createCardPreview(actions, () => card);
  const restoringCustomBackground = $derived(card.background === "Custom" && draft.restoringImage);
  const canExportPng = $derived(draft.ready && preview.canExport && !restoringCustomBackground);
  const backgroundEditor = createBackgroundEditor(
    () => card,
    () => preview.metrics?.backgroundHeight,
    actions,
    draft.clearRetainedImage,
  );
  let recoveryConfirmation: Modal;
  let pendingRecovery = $state<"retry" | "reset">("retry");
  let fileError = $state("");
  let failedShareLink = $state<string>();
  const shareUrlDebounceMs = 400;
  const sharePrefix = $derived(draft.ready ? encodeCardSharePrefix(card) : "");
  const shareHash = $derived(sharePrefix ? `#${encodeCardShare(card, sharePrefix)}` : "");
  const shareLink = $derived(shareHash ? new URL(shareHash, (page.shallow?.url ?? page.url).href).href : "");
  const id = $props.id();
  const shareHelpId = $derived(card.background === "Custom" ? `${id}-share-help` : undefined);
  const copyErrorMessage = "Could not copy the link. Select it to copy manually.";
  const previewNotices = $derived<PreviewNotice[]>([
    { message: fileError, error: true },
    { message: invalidShare ? "This share link could not be opened." : "", error: true },
    { message: failedShareLink === shareLink ? copyErrorMessage : "", error: true },
    { message: shareHelpId ? "Share links use Paper for custom backgrounds." : "", id: shareHelpId },
    { message: draft.sharedPreview ? "Editing this shared card replaces your local draft." : "" },
  ]);

  const loadingMessage = $derived.by(() => {
    if (draft.loadRecovery || preview.assetError || preview.optionalArtworkError) return "";
    if (draft.ready) {
      const artworkLoadingMessage = preview.artworkLoadingMessage;
      if (artworkLoadingMessage) return artworkLoadingMessage;
    }
    if (!draft.ready || !preview.artworkReady) return "Loading card editor…";
    if (restoringCustomBackground) return "Restoring background image…";
    return "";
  });

  const previewWarning = $derived.by(() => {
    const metrics = preview.metrics;
    if (!draft.ready || !preview.artworkReady || !metrics) return "";
    if (metrics.titleOverflow && metrics.subtitleOverflow) return "Shorten the title and subtitle to fit the header at full size.";
    if (metrics.titleOverflow) return "Shorten the title to fit the header at full size.";
    if (metrics.subtitleOverflow) return "Shorten the subtitle to fit the header at full size.";
    if (metrics.footerOverflow) return "Shorten the footer text to fit it on the card.";
    if (metrics.armorBonusOverflow) return "Shorten the armor bonus to fit it on the card.";
    if (!metrics.fits) return "Shorten the body content to fit it on the card.";
    if (metrics.bodyOverlap) return "Increase the line height to keep the body text from overlapping.";
    if (metrics.bodyClipped) return "Adjust the body typography to keep the body text inside the card.";
    return "";
  });

  const draftStatus = $derived.by<PreviewStatus | undefined>(() => {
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
  });

  const previewStatus = $derived.by<PreviewStatus | undefined>(() => {
    if (preview.assetError) {
      return {
        message: preview.assetError,
        warning: true,
        action: { label: "Retry", ariaLabel: "Retry preview assets", onclick: preview.retryAssets },
      };
    }
    const optionalArtworkError = preview.optionalArtworkError;
    if (optionalArtworkError) return optionalArtworkError;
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
    const stopDraft = draft.mount(sharedCard);
    const unregister = pendingWrites.register(draft);
    const stopPreview = preview.start();
    return () => {
      stopDraft();
      unregister();
      backgroundEditor.remove();
      stopPreview();
    };
  });

  // Sync the address after edits settle while the share field follows each draft change.
  $effect(() => {
    const hash = shareHash;
    if (!hash) return;
    const timer = window.setTimeout(() => onsharechange(hash, !draft.sharedPreview), shareUrlDebounceMs);
    return () => window.clearTimeout(timer);
  });

  // Reload from local storage as soon as the first shared-card edit is saved, even if its link is unchanged.
  $effect(() => {
    if (sharedCard && draft.ready && !draft.sharedPreview) {
      untrack(() => onsharechange(window.location.hash, true));
    }
  });

  beforeNavigate(({ from, to, shallow, willUnload, cancel }) => {
    if (willUnload || !draft.hasBlockedEdits) return;
    if (shallow && (to?.url.href === shareLink || to?.url.href === window.location.href)) return;
    if (from?.url.pathname === to?.url.pathname && (!sharedCard || from?.url.hash === to?.url.hash)) return;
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

<CardFileActions {draft} onerror={(message) => (fileError = message)} />

<div class="workspace">
  <div class="preview-column">
    <header class="card-actions">
      <Button
        class="image-button"
        onclick={() => preview.exportPng("copy")}
        disabled={!canExportPng}
        aria-busy={preview.exporting === "copy"}
      >
        <CopyIcon copied={preview.copiedImage} failed={preview.copyFailed} />
        Copy image
      </Button>
      <div class="share-field">
        <CopyField
          text={shareLink}
          label="Share link"
          copyLabel="Copy share link"
          describedBy={shareHelpId}
          successMessage="Share link copied."
          errorMessage={copyErrorMessage}
          bind:failedText={failedShareLink}
        />
      </div>
      <Button
        variant="primary"
        class="image-button save-button"
        onclick={() => preview.exportPng("save")}
        disabled={!canExportPng}
        aria-busy={preview.exporting === "save"}
      >
        <span class="control-icon i-material-symbols:download" aria-hidden="true"></span>
        Save PNG
      </Button>
    </header>
    <CardPreview {card} {preview} {draftStatus} {previewStatus} notices={previewNotices} {backgroundEditor} loading={!!loadingMessage} />
  </div>
  <CardFields {draft} {backgroundEditor} preview={preview.metrics} />
</div>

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
  .card-actions {
    --action-gap: 0.5rem;

    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    reading-flow: grid-rows;
    margin-block-end: var(--action-gap);
    gap: var(--action-gap);
  }

  .share-field {
    grid-area: 2 / 1 / auto / -1;
  }

  .card-actions :global(.image-button) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding-inline: 0.5rem;
    gap: 0.5rem;
  }

  :global(.save-button) {
    --control-primary-foreground: var(--contrast-foreground);
  }

  .workspace {
    display: grid;
    align-items: start;
    gap: 1.25rem;
  }

  .preview-column {
    container-type: inline-size;
    justify-self: center;
    inline-size: min(100%, 42rem);
  }

  @container (inline-size >= 30rem) {
    .card-actions {
      grid-template-columns: auto minmax(0, 1fr) auto;
    }

    .share-field {
      grid-area: auto;
    }

    .card-actions :global(.image-button) {
      padding-inline: 1rem;
    }
  }

  @media (min-width: 58rem) {
    .workspace {
      grid-template-columns: minmax(23rem, 5fr) minmax(0, 7fr);
      gap: 2rem;
    }

    .preview-column {
      position: sticky;
      grid-row: 1;
      grid-column: 2;
      inset-block-start: 1rem;
    }
  }
</style>
