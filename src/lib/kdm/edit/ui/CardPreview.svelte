<script module lang="ts">
  export type PreviewStatus = {
    message: string;
    warning?: boolean;
    action?: { label: string; ariaLabel?: string; onclick: () => void };
  };
</script>

<script lang="ts">
  import Markdown from "#lib/components/Markdown.svelte";
  import { on } from "svelte/events";
  import type { createBackgroundEditor } from "./background-editor.svelte.ts";
  import { cardSize, type Card } from "../card-model";
  import type { createCardPreview } from "./card-preview.svelte.ts";

  let {
    card,
    preview,
    backgroundEditor,
    status,
  }: {
    card: Card;
    preview: Pick<ReturnType<typeof createCardPreview>, "paint">;
    backgroundEditor: ReturnType<typeof createBackgroundEditor>;
    status: PreviewStatus | undefined;
  } = $props();

  const hasCustomImage = $derived(card.background === "Custom" && !!card.backgroundImage);
</script>

<figure>
  <div role="img" aria-label={card.title.trim() ? `Preview of ${card.title}` : "Card preview"}>
    <canvas
      {@attach preview.paint}
      {@attach (element) =>
        backgroundEditor.canAdjust ? on(element, "wheel", backgroundEditor.zoomBackground, { passive: false }) : undefined}
      class={[backgroundEditor.canAdjust && "adjust-background"]}
      onpointerdown={backgroundEditor.onpointerdown}
      onpointermove={backgroundEditor.onpointermove}
      onlostpointercapture={backgroundEditor.onlostpointercapture}
      width={cardSize}
      height={cardSize}
      aria-hidden="true"
    ></canvas>
  </div>
  <div class="visually-hidden">
    {#if card.subtitle}<p>{card.subtitle}</p>{/if}
    <Markdown text={card.content} />
    {#if card.footer.trim()}<p>{card.footer}</p>{/if}
  </div>
  <figcaption>
    <div class="preview-info">
      {#if hasCustomImage}
        <button
          class="secondary background-toggle"
          type="button"
          aria-pressed={backgroundEditor.adjusting}
          onclick={() => (backgroundEditor.adjusting = !backgroundEditor.adjusting)}
        >
          Adjust background
        </button>
      {/if}
      <span class="preview-size">{cardSize} x {cardSize} px</span>
    </div>
    <div class={["status", status?.warning && "status-warning"]}>
      <span role="status">{status?.message ?? ""}</span>
      {#if status?.action}
        <button type="button" class="secondary" aria-label={status.action.ariaLabel} onclick={status.action.onclick}>
          {status.action.label}
        </button>
      {/if}
    </div>
  </figcaption>
</figure>

<style>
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

  .secondary {
    border: var(--border-width) solid var(--grey-4);
    background: var(--panel);
    color: var(--foreground);

    &:not(:disabled):hover {
      background: var(--card);
    }
  }

  figure {
    justify-self: center;
    inline-size: min(100%, 42rem);
  }

  canvas {
    display: block;
    aspect-ratio: 1;
    inline-size: 100%;
    block-size: auto;
    background: var(--panel);
  }

  .adjust-background {
    cursor: move;
    touch-action: none;
  }

  .background-toggle {
    grid-column: 2;
    font-size: 1rem;

    &[aria-pressed="true"] {
      border-color: var(--accent);
    }
  }

  .preview-info {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    margin-block-start: 0.5rem;
    gap: 0.5rem;
    color: var(--muted-foreground);
  }

  .preview-size {
    grid-column: 3;
    text-align: end;
  }

  .status {
    display: flex;
    align-items: start;
    justify-content: space-between;
    min-block-size: max(2lh, var(--size-control));
    margin-block-start: 0.25rem;
    gap: 0.5rem;
    color: var(--muted-foreground);

    &.status-warning {
      color: var(--red-2);
    }

    button {
      flex-shrink: 0;
    }
  }

  @media (min-width: 58rem) {
    figure {
      position: sticky;
      grid-row: 1;
      grid-column: 2;
      inset-block-start: 1rem;
    }
  }
</style>
