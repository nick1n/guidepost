<script lang="ts">
  import { getActions } from "#lib/app/actions.ts";
  import { getSiteMenu } from "#lib/app/menu/site-menu.svelte.ts";
  import Modal from "#lib/components/Modal.svelte";
  import { Effect, Fiber } from "effect";
  import { onMount } from "svelte";
  import CardConfirmationActions from "./CardConfirmationActions.svelte";
  import type { CardSnapshot } from "../card-snapshot";
  import { downloadEditableCard, readEditableCard } from "../editable-card";
  import type { createEditorStore } from "../state/editor-store.svelte.ts";

  let {
    draft,
    onerror,
  }: {
    draft: Pick<ReturnType<typeof createEditorStore>, "ready" | "snapshot" | "importSnapshot">;
    onerror: (message: string) => void;
  } = $props();

  const actions = getActions();
  const menu = getSiteMenu();
  let fileConfirmation: Modal;
  let cardFileInput: HTMLInputElement;
  let pendingCardFile: CardSnapshot | undefined;
  let readingCard = $state(false);
  let downloadingCard = $state(false);
  let fileFiber: Fiber.Fiber<unknown, unknown> | undefined;
  let downloadFiber: Fiber.Fiber<unknown, unknown> | undefined;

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
      import: () => cardFileInput.click(),
      export: downloadCardFile,
    });
    return () => {
      unregisterCardFiles();
      if (fileFiber) Effect.runFork(Fiber.interrupt(fileFiber));
      if (downloadFiber) Effect.runFork(Fiber.interrupt(downloadFiber));
    };
  });

  function openCardFile(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || readingCard) return;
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

  function closeCardFilePrompt() {
    pendingCardFile = undefined;
    fileConfirmation.close();
  }

  function applyCardFile() {
    if (!pendingCardFile) return;
    draft.importSnapshot(pendingCardFile);
    closeCardFilePrompt();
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

<input type="file" accept=".json,application/json" bind:this={cardFileInput} onchange={openCardFile} hidden />

<Modal
  bind:this={fileConfirmation}
  title="Open card file?"
  description="This replaces the card in the editor."
  ondismiss={closeCardFilePrompt}
>
  {#snippet footer()}
    <CardConfirmationActions cancel={closeCardFilePrompt} confirm={{ label: "Load card", onclick: applyCardFile }} />
  {/snippet}
</Modal>
