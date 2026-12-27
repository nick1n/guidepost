<script lang="ts">
  import { getActions } from "#lib/app/actions.ts";
  import { getSiteMenu } from "#lib/app/menu/site-menu.svelte.ts";
  import PageMenu from "#lib/app/menu/PageMenu.svelte";
  import MenuRow from "#lib/components/ui/MenuRow.svelte";
  import Modal from "#lib/components/ui/Modal.svelte";
  import FilePicker from "#lib/components/ui/FilePicker.svelte";
  import { Effect, Fiber } from "effect";
  import { onDestroy } from "svelte";
  import type { CardSnapshot } from "../model/snapshot";
  import type { CardDownloadError } from "../files/download";
  import { downloadEditableCard, readEditableCard, type EditableCardError } from "../files/editable-card";
  import type { createEditorStore } from "../state/editor-store.svelte.ts";

  interface Props {
    draft: Pick<ReturnType<typeof createEditorStore>, "ready" | "snapshot" | "importSnapshot">;
    onerror: (message: string) => void;
  }

  let { draft, onerror }: Props = $props();

  const actions = getActions();
  const menu = getSiteMenu();
  let fileConfirmation: Modal;
  let cardFileInput: FilePicker;
  let pendingCardFile: CardSnapshot | undefined;
  let readingCard = $state(false);
  let downloadingCard = $state(false);
  let fileFiber: Fiber.Fiber<void | CardSnapshot, EditableCardError> | undefined;
  let downloadFiber: Fiber.Fiber<void, CardDownloadError | EditableCardError> | undefined;

  const disabled = $derived(!draft.ready || readingCard || downloadingCard);

  onDestroy(() => {
    if (fileFiber) Effect.runFork(Fiber.interrupt(fileFiber));
    if (downloadFiber) Effect.runFork(Fiber.interrupt(downloadFiber));
  });

  function openCardFile(file: File) {
    if (readingCard) return;
    onerror("");
    readingCard = true;
    fileFiber = actions.run(
      readEditableCard(file).pipe(
        Effect.tap((snapshot) =>
          Effect.sync(() => {
            menu.onclose();
            if (fileConfirmation.show()) pendingCardFile = snapshot;
          }),
        ),
        Effect.tapError((error) => Effect.sync(() => onerror(error.message))),
        Effect.ensuring(Effect.sync(() => (readingCard = false))),
      ),
    );
  }

  function clearPendingCardFile() {
    pendingCardFile = undefined;
  }

  function applyCardFile() {
    if (!pendingCardFile) return;
    draft.importSnapshot(pendingCardFile);
    clearPendingCardFile();
  }

  function downloadCardFile() {
    if (downloadingCard) return;
    onerror("");
    downloadingCard = true;
    downloadFiber = actions.run(
      downloadEditableCard(draft.snapshot()).pipe(
        Effect.tapError((error) => Effect.sync(() => onerror(error.message))),
        Effect.ensuring(Effect.sync(() => (downloadingCard = false))),
      ),
    );
  }
</script>

<PageMenu>
  {#snippet children({ main })}
    {#if main}
      <div class="menu-group" role="group" aria-label="Card files">
        <MenuRow
          label="Import card"
          subtitle="Restore a card from a .json file"
          icon="i-material-symbols:upload-file-outline"
          {disabled}
          aria-busy={readingCard}
          onclick={() => cardFileInput.choose()}
        />
        <MenuRow
          label="Export card"
          subtitle="Back up this card as .json"
          icon="i-material-symbols:download"
          {disabled}
          aria-busy={downloadingCard}
          onclick={downloadCardFile}
        />
      </div>
    {/if}
  {/snippet}
</PageMenu>

<FilePicker accept=".json,application/json" bind:this={cardFileInput} onselect={openCardFile} />

<Modal
  bind:this={fileConfirmation}
  title="Open card file?"
  description="This replaces the card in the editor."
  confirmLabel="Load card"
  ondismiss={clearPendingCardFile}
  onconfirm={applyCardFile}
/>
