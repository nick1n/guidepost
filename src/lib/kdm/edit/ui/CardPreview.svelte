<script module lang="ts">
  export type PreviewStatus = {
    message: string;
    warning?: boolean;
    action?: { label: string; ariaLabel?: string; onclick: () => void };
  };

  export type PreviewNotice = { message: string; id?: string; error?: boolean };
</script>

<script lang="ts">
  import Button from "#lib/components/ui/Button.svelte";
  import Markdown from "#lib/components/Markdown.svelte";
  import { on } from "svelte/events";
  import type { createBackgroundEditor } from "./background-editor.svelte.ts";
  import { cardSize, type Card } from "../card-model";
  import type { createCardPreview } from "./card-preview.svelte.ts";

  interface Props {
    card: Card;
    preview: Pick<ReturnType<typeof createCardPreview>, "paint">;
    backgroundEditor: ReturnType<typeof createBackgroundEditor>;
    status: PreviewStatus | undefined;
    notices: readonly PreviewNotice[];
    loading: boolean;
  }

  let { card, preview, backgroundEditor, status, notices, loading }: Props = $props();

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
      <span class="spinner spin i-lucide:loader-circle"></span>
    </div>
  </div>
  <div class="visually-hidden">
    {#if card.subtitle}<p>{card.subtitle}</p>{/if}
    {#if card.layout === "armor-set" && card.armorBonus}<Markdown text={card.armorBonus} />{/if}
    <Markdown text={card.content} />
    {#if card.footer.trim()}<p>{card.footer}</p>{/if}
  </div>
  <figcaption>
    <div class="status">
      <span class={[status?.warning && "status-warning"]} role="status">{status?.message ?? ""}</span>
      {#if status?.action}
        <Button aria-label={status.action.ariaLabel} onclick={status.action.onclick}>
          {status.action.label}
        </Button>
      {/if}
      {#each notices as notice, index (index)}
        <p id={notice.id} class={[notice.error && "status-warning"]} role={notice.error ? "alert" : undefined}>{notice.message}</p>
      {/each}
    </div>
    <div class="preview-controls">
      <span class="preview-size">{cardSize} x {cardSize} px</span>
      {#if hasCustomImage}
        <Button
          class="background-toggle"
          aria-pressed={backgroundEditor.adjusting}
          onclick={() => (backgroundEditor.adjusting = !backgroundEditor.adjusting)}
        >
          Adjust background
        </Button>
      {/if}
    </div>
  </figcaption>
</figure>

<style>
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

  .preview-controls :global(.background-toggle) {
    font-size: 1rem;

    &:global([aria-pressed="true"]) {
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
    animation-play-state: paused;
  }

  .is-loading .spinner {
    animation-play-state: running;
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
</style>
