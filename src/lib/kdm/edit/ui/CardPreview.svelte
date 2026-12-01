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
    fileError,
    loading,
  }: {
    card: Card;
    preview: Pick<ReturnType<typeof createCardPreview>, "paint">;
    backgroundEditor: ReturnType<typeof createBackgroundEditor>;
    status: PreviewStatus | undefined;
    fileError: string;
    loading: boolean;
  } = $props();

  const hasCustomImage = $derived(card.background === "Custom" && !!card.backgroundImage);
</script>

<figure>
  <div class="canvas-frame">
    <div role="img" aria-label={card.title.trim() ? `Preview of ${card.title}` : "Card preview"} aria-busy={loading}>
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
    <div class={["loading-overlay", loading && "is-loading"]} aria-hidden="true">
      <span class="spinner i-lucide:loader-circle"></span>
    </div>
  </div>
  <div class="visually-hidden">
    {#if card.subtitle}<p>{card.subtitle}</p>{/if}
    <Markdown text={card.content} />
    {#if card.footer.trim()}<p>{card.footer}</p>{/if}
  </div>
  <figcaption>
    <div class="status">
      <span class={[status?.warning && "status-warning"]} role="status">{status?.message ?? ""}</span>
      {#if status?.action}
        <button type="button" class="secondary" aria-label={status.action.ariaLabel} onclick={status.action.onclick}>
          {status.action.label}
        </button>
      {/if}
      <p class="status-warning" role="alert">{fileError}</p>
    </div>
    <div class="preview-controls">
      <span class="preview-size">{cardSize} x {cardSize} px</span>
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

  .canvas-frame {
    position: relative;
  }

  .adjust-background {
    cursor: move;
    touch-action: none;
  }

  .background-toggle {
    font-size: 1rem;

    &[aria-pressed="true"] {
      border-color: var(--accent);
    }
  }

  .loading-overlay {
    display: grid;
    position: absolute;
    place-items: center;
    inset: 0;
    background: #00000099;
    color: var(--foreground);
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--duration-fast) var(--ease-standard);

    &.is-loading {
      opacity: 1;
    }
  }

  .spinner {
    --size-icon: 2rem;
    animation: spin 1s linear infinite paused;
  }

  .is-loading .spinner {
    animation-play-state: running;
  }

  @keyframes spin {
    to {
      transform: rotate(1turn);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spinner {
      animation: none;
    }
  }

  figcaption {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    margin-block-start: 0.5rem;
    gap: 0.5rem;
    color: var(--muted-foreground);
  }

  .preview-controls {
    display: grid;
    justify-items: end;
    gap: 0.5rem;
  }

  .preview-size {
    white-space: nowrap;
  }

  .status {
    display: flex;
    column-gap: 0.5rem;
    flex-wrap: wrap;
    align-items: start;

    span {
      flex: 1 1 10rem;
      overflow-wrap: anywhere;
    }

    p {
      flex-basis: 100%;
      overflow-wrap: anywhere;
    }
  }

  .status-warning {
    color: var(--red-2);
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
