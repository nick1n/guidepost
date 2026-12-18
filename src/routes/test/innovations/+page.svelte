<script lang="ts">
  import { resolve } from "$app/paths";
  import InlineMarkdown from "#lib/components/InlineMarkdown.svelte";
  import KdIcon from "#lib/components/KdIcon.svelte";
  import Markdown from "#lib/components/Markdown.svelte";
  import MarkdownTable from "#lib/components/MarkdownTable.svelte";
  import type { KdIconName } from "#lib/constants.ts";
  import { pluralize } from "#lib/helpers.ts";
  import type { PageProps } from "./$types";
  import Header from "#lib/app/Header.svelte";

  let { data }: PageProps = $props();

  const sources: Record<string, { label: string; icon: KdIconName }> = {
    "flower-knight": { label: "Flower Knight", icon: "monster-flower-knight" },
    spidicules: { label: "Spidicules", icon: "monster-spidicules" },
  };

  function fitActionHeader(heading: HTMLHeadingElement) {
    const probe = heading.querySelector(".wrap-probe");
    if (!(probe instanceof HTMLElement)) return;

    const observer = new ResizeObserver(() => {
      const style = getComputedStyle(probe);
      const textHeight = probe.getBoundingClientRect().height - parseFloat(style.paddingBlockStart) - parseFloat(style.paddingBlockEnd);
      heading.classList.toggle("stack-cost", textHeight > parseFloat(style.lineHeight) * 1.5);
      heading.classList.add("fit-header");
    });
    observer.observe(probe);
    return () => observer.disconnect();
  }

  function tiltOnHover(slot: HTMLDivElement) {
    const canTilt = window.matchMedia("(any-hover: hover) and (prefers-reduced-motion: no-preference)");
    const listeners = new AbortController();
    const { signal } = listeners;

    slot.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerType !== "mouse" || !canTilt.matches) return;

        const { left, top, width, height } = slot.getBoundingClientRect();
        const x = (event.clientX - left) / width - 0.5;
        const y = (event.clientY - top) / height - 0.5;
        slot.style.setProperty("--tilt-x", `${y * 4}deg`);
        slot.style.setProperty("--tilt-y", `${-x * 4}deg`);
      },
      { signal },
    );
    slot.addEventListener(
      "pointerleave",
      () => {
        slot.style.removeProperty("--tilt-x");
        slot.style.removeProperty("--tilt-y");
      },
      { signal },
    );

    return () => listeners.abort();
  }
</script>

<svelte:head>
  <title>Innovation cards | Guidepost</title>
</svelte:head>

<main>
  <Header title="Innovation cards"></Header>

  <div class="cards">
    {#each data.cards as card (card.id)}
      {@const source = card.source ? sources[card.source] : undefined}
      <div class="card-slot" {@attach tiltOnHover}>
        <article aria-labelledby={card.id}>
          <header>
            {#if source}
              <span class="source-crest">
                <KdIcon i={source.icon} label={source.label} />
              </span>
            {/if}
            <h2 id={card.id}>{card.name}</h2>
            {#if card.keywords}
              <p class="keywords">{card.keywords}</p>
            {/if}
          </header>

          {#if card.artwork}
            <div class="art" aria-hidden="true">
              <span
                class={["illustration", card.artwork]}
                style:--artwork-rotation={card.artworkRotation}
                style:--artwork-scale={card.artworkScale}
              ></span>
            </div>
          {/if}

          {#if card.highlight}
            <p class="highlight full-width"><InlineMarkdown text={card.highlight} /></p>
          {/if}
          {#if card.description}
            <div class="passive"><Markdown text={card.description} /></div>
          {/if}

          {#each card.actions as action (action.headingId)}
            <section class="action" aria-labelledby={action.headingId}>
              <h3 id={action.headingId} style:--endeavors={action.endeavors} {@attach action.endeavors > 1 ? fitActionHeader : undefined}>
                {#if action.endeavors > 1}
                  <span class="action-title wrap-probe" aria-hidden="true"><InlineMarkdown text={action.name} /></span>
                {/if}
                <span class={["action-header", action.endeavors > 1 && "measured"]}>
                  {#if action.endeavors > 0}
                    <span class="cost" role="img" aria-label={pluralize(action.endeavors, "endeavor")}>
                      {#each Array.from({ length: action.endeavors }, (_, index) => index + 1) as token (token)}
                        <KdIcon i="endeavor" />
                      {/each}
                    </span>
                  {/if}
                  <span class="action-title"><InlineMarkdown text={action.name} /></span>
                </span>
              </h3>
              {#if action.description}
                <div class="action-description"><Markdown text={action.description} /></div>
              {/if}
              {#if action.prompts}
                <div class="action-table"><MarkdownTable rows={action.prompts} labelledBy={action.headingId} /></div>
              {/if}
            </section>
          {/each}
        </article>
      </div>
    {/each}
  </div>
</main>

<style>
  main {
    min-block-size: var(--viewport-height);
    padding-inline: max(clamp(1.25rem, 4vw, 3rem), calc((100% - 60rem) / 2));
    padding-block: clamp(1rem, 3vw, 2.5rem);
    background: var(--background);
  }

  a {
    color: var(--muted-foreground);
    font-size: var(--text-md);

    &:is(:hover, :focus-visible) {
      color: var(--accent);
    }
  }

  h1 {
    margin-block: 0.5rem 1.25rem;
    font-weight: var(--font-bold);
    font-size: var(--text-2xl);
    font-family: var(--font-display);
    letter-spacing: var(--letter-spacing-tight);
  }

  .cards {
    --card-width: 18rem;
    --card-gap: 1rem;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    max-inline-size: var(--card-width);
    margin-inline: auto;
    gap: var(--card-gap);
  }

  @media (min-width: 38rem) {
    .cards {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      max-inline-size: calc(2 * var(--card-width) + var(--card-gap));
    }
  }

  .card-slot {
    display: grid;
  }

  article {
    --kd-icon-text: var(--contrast-foreground);
    --paper: color-mix(in oklch, var(--grey-1) 78%, var(--innovation-action));
    --art-ink: color-mix(in oklch, var(--grey-8) 76%, var(--innovation-highlight));
    --label-shadow: 0 1px 1px #32270f99;
    --markdown-highlight-shadow: var(--label-shadow);
    --markdown-table-divider: color-mix(var(--innovation-highlight) 50%, transparent);
    --markdown-table-stripe: color-mix(var(--innovation-highlight) 12%, transparent);
    --markdown-table-label: var(--art-ink);
    --card-padding: 0.875rem;
    padding: var(--card-padding);
    transform: perspective(55rem);
    border-radius: var(--radius-card);
    background: linear-gradient(var(--paper), var(--grey-0) 45%, var(--paper));
    box-shadow: 0 0.75rem 1.5rem color-mix(var(--contrast) 35%, transparent);
    color: var(--grey-10);
    font-size: var(--text-md);
    line-height: 1.375;
    overflow-wrap: anywhere;
  }

  header {
    display: grid;
    position: relative;
    align-content: center;
    min-block-size: 2.875rem;
    text-align: center;

    &:has(.source-crest) {
      padding-inline: 2rem;
    }
  }

  h2 {
    font-weight: var(--font-bold);
    font-size: var(--text-card-title);
    line-height: var(--line-height-tight);
    font-family: var(--font-display);
    letter-spacing: var(--letter-spacing-tight);
  }

  .keywords {
    margin-block-start: 0.25rem;
    color: var(--grey-7);
    font-size: var(--text-sm);
    line-height: var(--line-height-snug);
  }

  .source-crest {
    display: grid;
    position: absolute;
    place-items: center;
    inline-size: 1.75rem;
    block-size: 3rem;
    inset-block-start: calc(-1 * var(--card-padding));
    inset-inline-start: 0;
    padding-block-end: 0.375rem;
    background: var(--innovation-highlight);
    color: var(--contrast-foreground);
    font-size: var(--text-xl);
    clip-path: polygon(0 0, 100% 0, 100% 80%, 50% 100%, 0 80%);
  }

  .art {
    display: grid;
    place-items: center;
    min-block-size: 7.5rem;
    margin-block: 0.25rem 0.625rem;
    color: var(--art-ink);
  }

  .illustration {
    --size-icon: 5.75rem;
    rotate: var(--artwork-rotation, none);
    scale: var(--artwork-scale, none);
  }

  .highlight,
  .passive {
    text-align: center;
    white-space: pre-line;
    text-wrap: balance;
  }

  .highlight {
    margin-block-end: 0.625rem;
    padding: 0.375rem 0.5rem;
    border: 2px solid var(--innovation-action);
    border-radius: var(--radius-control);
    background: var(--innovation-highlight);
    color: var(--contrast-foreground);
    font-weight: var(--font-bold);
    text-shadow: var(--label-shadow);
  }

  .cards :global(.markdown-bonuses) {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    padding: 0;
    gap: 0.75rem;
    list-style: none;
  }

  .cards :global(.markdown-bonuses li) {
    display: grid;
    justify-items: center;
    gap: 0.25rem;
    text-align: center;
  }

  .cards :global(.markdown-bonus-amount) {
    display: grid;
    place-items: center;
    min-inline-size: 2.5rem;
    min-block-size: 2.5rem;
    padding-inline: 0.25rem;
    border: var(--border-width) solid currentColor;
    background: #fff;
  }

  .passive + .action,
  .action + .action {
    margin-block-start: 0.625rem;
  }

  h3 {
    --endeavor-size: 1.125rem;
    /* The endeavor glyph advances 1093 units in the 1000-unit KD Icons em. */
    --endeavor-width: calc(1.093 * var(--endeavor-size));
    --endeavor-gap: 2px;
    --stacked-cost-width: calc(1rem + var(--endeavor-width));
    --cost-width: calc(1rem + var(--endeavors) * var(--endeavor-width) + (var(--endeavors) - 1) * var(--endeavor-gap));

    display: grid;
    position: relative;
    grid-template-columns: minmax(0, 1fr);
    overflow: hidden;
    border-radius: var(--radius-control);
    background: var(--innovation-highlight);
    line-height: var(--line-height-snug);
  }

  .action-title {
    padding-inline: 0.5rem;
    padding-block: calc(0.375rem + 1px) calc(0.375rem - 1px);
    text-shadow: var(--label-shadow);
  }

  .wrap-probe {
    visibility: hidden;
    /* Measure the title with the horizontal cost so changing its width cannot flip the query. */
    grid-area: 1 / 1;
    min-block-size: calc(var(--endeavor-size) + 0.75rem);
    padding-inline-start: calc(0.5rem + var(--cost-width));
  }

  .action-header {
    display: flex;
    grid-area: 1 / 1;
    align-items: center;
    color: var(--contrast-foreground);
  }

  .measured {
    container: action-header / size;
  }

  h3:global(.fit-header) .wrap-probe {
    position: absolute;
    inset-block-start: 0;
    inset-inline: 0;
  }

  h3:global(.fit-header) .measured {
    container-type: normal;
  }

  .cost {
    display: flex;
    flex: none;
    align-items: center;
    align-self: stretch;
    justify-content: center;
    inline-size: var(--cost-width);
    min-block-size: calc(var(--endeavor-size) + 0.75rem);
    padding-block-start: 2px;
    gap: var(--endeavor-gap);
    background: var(--innovation-action);
    font-size: var(--endeavor-size);
  }

  @container action-header (height >= calc(1.5lh + 0.75rem)) and (height >= 2.375rem) {
    .cost {
      flex-direction: column;
      inline-size: var(--stacked-cost-width);
    }
  }

  h3:global(.stack-cost) .cost {
    flex-direction: column;
    inline-size: var(--stacked-cost-width);
  }

  .action-description {
    padding: 0.5rem 0.375rem 0;
  }

  .action-table {
    margin-block-start: 0.25rem;
  }

  @media (any-hover: hover) and (prefers-reduced-motion: no-preference) {
    article {
      transform: perspective(55rem) rotateX(clamp(-2deg, var(--tilt-x, 0deg), 2deg)) rotateY(clamp(-2deg, var(--tilt-y, 0deg), 2deg));
    }

    .card-slot:not(:hover) > article {
      transition: transform var(--duration-fast) var(--ease-standard);
    }
  }
</style>
