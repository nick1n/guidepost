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
  import InlineMarkdown from "#lib/components/InlineMarkdown.svelte";
  import Markdown from "#lib/components/Markdown.svelte";
  import { on } from "svelte/events";
  import type { createBackgroundEditor } from "./background-editor.svelte.ts";
  import { isActionLayout, cardSize, typographyValue, type Card } from "../model/card";
  import type { createCardPreview } from "./card-preview.svelte.ts";

  interface Props {
    card: Card;
    preview: Pick<ReturnType<typeof createCardPreview>, "paint">;
    backgroundEditor: ReturnType<typeof createBackgroundEditor>;
    draftStatus: PreviewStatus | undefined;
    previewStatus: PreviewStatus | undefined;
    notices: readonly PreviewNotice[];
    loading: boolean;
  }

  let { card, preview, backgroundEditor, draftStatus, previewStatus, notices, loading }: Props = $props();

  const hasCustomImage = $derived(card.background === "Custom" && !!card.backgroundImage);
  const bleedPercent = $derived(`${(typographyValue(card, "bleedMargin") / cardSize) * 100}%`);
  const footerLines = $derived(
    card.footer
      .trim()
      .split(/\r\n?|\n/)
      .map((line) => line.trim())
      .filter(Boolean),
  );
  let showBleed = $state(false);
</script>

{#snippet statusRow(status: PreviewStatus | undefined, stacked = false)}
  <div class={["status-row", stacked && "stacked"]}>
    <span class={[status?.warning && "status-warning"]} role="status">{status?.message ?? ""}</span>
    {#if status?.action}
      <Button aria-label={status.action.ariaLabel} onclick={status.action.onclick}>
        {status.action.label}
      </Button>
    {/if}
  </div>
{/snippet}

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
    {#if showBleed}
      <div class="bleed-overlay" style:--bleed-margin={bleedPercent} aria-hidden="true"></div>
    {/if}
    <div class={["loading-overlay", loading && "is-loading"]} aria-hidden="true">
      <span class="spinner spin i-lucide:loader-circle"></span>
    </div>
  </div>
  <div class="visually-hidden">
    {#if card.subtitle}
      <Markdown text={card.subtitle} />
    {/if}
    {#if (isActionLayout(card.layout) || card.layout === "armor-set") && card.additionalText}
      <Markdown text={card.additionalText} />
    {/if}
    <Markdown text={card.content} />
    {#each footerLines as line, index (index)}
      <p><InlineMarkdown text={line} /></p>
    {/each}
  </div>
  <figcaption>
    <div class="preview-controls">
      <Button class="margin-toggle" aria-pressed={showBleed} onclick={() => (showBleed = !showBleed)}>Show margins</Button>
      {#if hasCustomImage}
        <Button
          class="background-toggle"
          aria-pressed={backgroundEditor.adjusting}
          onclick={() => (backgroundEditor.adjusting = !backgroundEditor.adjusting)}
        >
          Adjust background
        </Button>
      {/if}
      <span class="preview-size">{cardSize} x {cardSize} px</span>
    </div>
    <div class="status">
      {@render statusRow(draftStatus)}
      {@render statusRow(previewStatus, !!draftStatus && !!previewStatus)}
      {#each notices as notice, index (index)}
        <p id={notice.id} class={[notice.error && "status-warning"]} role={notice.error ? "alert" : undefined}>{notice.message}</p>
      {/each}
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

  .bleed-overlay {
    position: absolute;
    inset: 0;
    overflow: clip;
    pointer-events: none;

    &::before {
      position: absolute;
      inset: var(--bleed-margin);
      outline: 1px dashed #858fa9d9;
      box-shadow: 0 0 0 100vmax #63718f26;
      content: "";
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
    margin-block-start: 0.5rem;
    gap: 0.375rem;
    color: var(--muted-foreground);
  }

  .preview-controls {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr) minmax(0, 1fr);
    justify-items: center;
    gap: 0.5rem;
  }

  .preview-controls :global(:is(.margin-toggle, .background-toggle)) {
    max-inline-size: 100%;
    padding-inline: 0.375rem;
    font-size: 0.875rem;
  }

  .preview-controls :global(.margin-toggle) {
    justify-self: start;
  }

  .preview-controls :global(.background-toggle[aria-pressed="true"]) {
    border-color: var(--accent);
  }

  .preview-size {
    grid-column: 3;
    place-self: center end;
    text-align: end;
  }

  .status {
    overflow-wrap: anywhere;
  }

  .status-row {
    display: flex;
    column-gap: 0.5rem;
    flex-wrap: wrap;
    align-items: start;

    span {
      flex: 1 1 10rem;
    }

    &.stacked {
      margin-block-start: 0.375rem;
    }
  }

  .status-warning {
    color: var(--red-2);
  }

  @container (inline-size >= 32rem) {
    .preview-controls :global(:is(.margin-toggle, .background-toggle)) {
      padding-inline: 1rem;
      font-size: 1rem;
    }
  }
</style>
