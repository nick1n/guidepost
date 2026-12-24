<script lang="ts">
  import { getActions } from "#lib/app/actions.ts";
  import { getSiteMenu } from "#lib/app/menu/site-menu.svelte.ts";
  import Modal from "#lib/components/ui/Modal.svelte";
  import FilePicker from "#lib/components/ui/FilePicker.svelte";
  import { Effect, Fiber } from "effect";
  import { onMount } from "svelte";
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

  onMount(() => {
    const unregisterCardFiles = menu.registerCardFiles({
      get ready() {
        return draft.ready;
      },
      get importing() {
        return readingCard;
      },
      get exporting() {
        return downloadingCard;
      },
      import: () => cardFileInput.choose(),
      export: downloadCardFile,
    });
    return () => {
      unregisterCardFiles();
      if (fileFiber) Effect.runFork(Fiber.interrupt(fileFiber));
      if (downloadFiber) Effect.runFork(Fiber.interrupt(downloadFiber));
    };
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

<FilePicker accept=".json,application/json" bind:this={cardFileInput} onselect={openCardFile} />

<Modal
  bind:this={fileConfirmation}
  title="Open card file?"
  description="This replaces the card in the editor."
  confirmLabel="Load card"
  ondismiss={clearPendingCardFile}
  onconfirm={applyCardFile}
/>
