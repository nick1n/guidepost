<script lang="ts">
  import { cardPackLabel, isSecret, decks, type Card, type Track } from "../cards.ts";

  interface Props {
    card: Card;
    track?: Track | null;
    status?: string;
    index?: boolean;
  }

  let { card, track, status, index = false }: Props = $props();
</script>

<svelte:element this={index ? "span" : "div"} class={["summary", index && "index-row"]}>
  <svelte:element this={index ? "span" : "div"} class="description">
    <svelte:element this={index ? "strong" : "h3"} class={card.code !== card.title ? "numbered" : undefined}>
      {#if card.code !== card.title}<span class="number">{card.code}</span>{/if}
      <span>{card.title}</span>
    </svelte:element>
    <span class="subtitle">
      {#if track}<span data-track={track}>{decks[track].name}</span>{/if}
      {#if isSecret(card)}<span>Secret Hunt Event</span>{/if}
      <span>{cardPackLabel(card)}</span>
    </span>
  </svelte:element>
  <span class="status" data-status={status}>{status}</span>
  {#if index}<span class="chevron i-material-symbols:chevron-right" aria-hidden="true"></span>{/if}
</svelte:element>

<style>
  .summary {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    min-inline-size: 0;
    padding: 0.5rem 0.25rem;
    gap: 0.5rem;
    color: var(--muted-foreground);
  }
  .index-row {
    grid-template-columns: minmax(0, 1fr) auto auto;
  }
  .description {
    display: grid;
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  strong,
  h3 {
    color: var(--foreground);
    font-weight: var(--font-bold);
  }
  .numbered {
    display: grid;
    grid-template-columns: 3ch minmax(0, 1fr);
    column-gap: 0.25rem;
    align-items: baseline;
  }
  .subtitle {
    display: flex;
    column-gap: 0.5rem;
    flex-wrap: wrap;
  }
  .number,
  .status,
  .subtitle {
    font-size: var(--text-sm);
  }
  .number {
    color: var(--muted-foreground);
    font-variant-numeric: tabular-nums;
  }
  [data-status="In deck"] {
    color: var(--accent-green);
  }
  [data-status="Discarded"] {
    color: var(--accent-red);
  }
  [data-status="Discovered"] {
    color: var(--accent-blue);
  }
  [data-track="path"] {
    color: var(--accent-green);
  }
  [data-track="trail"] {
    color: var(--accent-blue);
  }
  [data-track="unknown"] {
    color: var(--accent-red);
  }
  @media (width < 32rem) {
    .summary {
      row-gap: 0;
      padding-block: 0.375rem;
      line-height: 1.25;
    }
    .index-row {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .index-row .status {
      grid-column: 1;
    }
    .chevron {
      grid-area: 1 / 2 / 3;
    }
  }
</style>
