<script module lang="ts">
  const sections = [
    { value: "cards", label: "Cards" },
    { value: "recent", label: "Recent" },
    { value: "guide", label: "Guide" },
  ] as const;
  export type IndexSection = (typeof sections)[number]["value"];
</script>

<script lang="ts">
  import { tick } from "svelte";
  import Accordion from "#lib/components/ui/Accordion.svelte";
  import Button from "#lib/components/ui/Button.svelte";
  import CardSummary from "./CardSummary.svelte";
  import Field from "#lib/components/ui/Field.svelte";
  import SegmentedControl from "#lib/components/ui/SegmentedControl.svelte";
  import { swipe, type SwipeDirection } from "#lib/swipe.ts";
  import { byId, cards, isSecret, type Card, type Track } from "../cards.ts";
  import { cardStatus } from "../decks.ts";
  import type { TracksGame } from "../game.svelte.ts";

  interface Props {
    game: TracksGame;
    edit: (card: Card, track: Track | null) => void;
    section: IndexSection;
    onselect: (section: IndexSection) => void;
  }

  let { game, edit, section, onselect }: Props = $props();
  let search = $state("");
  const filters = (["All", "In deck", "Discarded", "Archived"] as const).map((value) => ({ value, label: value }));
  let filter = $state<(typeof filters)[number]["value"]>("All");
  const decks = $derived(game.state);
  const term = $derived(search.trim().toLowerCase());
  const hasNumber = (card: Card) => card.code !== card.title;
  const results = $derived(
    cards
      .filter((card) => (card.id + " " + card.title + " " + card.family).toLowerCase().includes(term))
      .sort((a, b) => {
        if (hasNumber(a) !== hasNumber(b)) return hasNumber(a) ? -1 : 1;
        if (!hasNumber(a)) return a.title.localeCompare(b.title);
        return Number(isSecret(a)) - Number(isSecret(b)) || a.id.localeCompare(b.id, undefined, { numeric: true });
      }),
  );

  const index = $derived(sections.findIndex((option) => option.value === section));
  let viewport: HTMLDivElement;
  let drag = $state(0);
  let adjacent = $state.raw<{ value: IndexSection; side: number }>();
  const panels = $derived(sections.filter(({ value }) => value === section || value === adjacent?.value));

  function neighbor(side: number) {
    return sections[(index + side + sections.length) % sections.length].value;
  }

  async function settle() {
    drag = 0;
    const leaving = adjacent;
    await tick();
    if (!viewport || leaving !== adjacent) return;
    // A new drag can replace the preview before the previous slide finishes.
    const slides = viewport.querySelector(":scope > [inert]")?.getAnimations() ?? [];
    await Promise.allSettled(slides.map((slide) => slide.finished));
    if (adjacent === leaving) adjacent = undefined;
  }

  function dragSection(distance: number) {
    if (!drag && Math.abs(distance) <= 16) return;
    if (!distance) {
      void settle();
      return;
    }
    const side = -Math.sign(distance);
    if (!drag || adjacent?.side !== side) adjacent = { value: neighbor(side), side };
    drag = distance;
  }

  function selectSection(next: IndexSection, offset = sections.findIndex((option) => option.value === next) - index) {
    adjacent = { value: section, side: -Math.sign(offset) };
    onselect(next);
    void settle();
  }

  function swipeSection(direction: SwipeDirection) {
    const offset = direction === "left" ? 1 : -1;
    selectSection(neighbor(offset), offset);
  }

  function entry(card: Card, frame?: NonNullable<TracksGame["state"]>["recent"][number]) {
    const track = frame?.source ?? game.trackFor(card.id);
    const status = cardStatus(decks, card.id);
    return { card, track, status, key: frame ?? card.id };
  }

  const matches = $derived(results.map((card) => entry(card)).filter((row) => filter === "All" || row.status === filter));
  const recent = $derived(
    (decks?.recent ?? []).flatMap((frame) => {
      const card = byId.get(frame.id);
      return card ? [entry(card, frame)] : [];
    }),
  );
</script>

<div
  class="index"
  {@attach swipe({ directions: ["left", "right"], onSwipe: swipeSection, onDrag: dragSection, threshold: 64, duration: Infinity })}
>
  <SegmentedControl variant="underline" options={sections} value={section} onselect={selectSection} />
  <div class={["viewport", drag && "dragging"]} bind:this={viewport} style:--drag-x={`${drag}px`} style:--side={adjacent?.side ?? 0}>
    {#each panels as { value } (value)}
      <div class="content" inert={value !== section}>
        {#if value === "cards"}
          <Field label="Find an event">
            {#snippet children({ id })}
              <input {id} class="full-width" type="search" bind:value={search} placeholder="Number or name" data-card-index-search />
            {/snippet}
          </Field>
          <SegmentedControl options={filters} value={filter} onselect={(value) => (filter = value)} />
          {#if decks && (decks.pickaxe || decks.survivor || decks.resources.length || Object.keys(decks.notes).length)}
            <Accordion title="Recorded outcomes">
              <ul class="records">
                {#if decks.pickaxe}<li>20A Pickaxe archived</li>{/if}
                {#if decks.survivor}<li>50B {decks.survivor}</li>{/if}
                {#if decks.resources.length}<li>86A {decks.resources.join(", ")}</li>{/if}
                {#each Object.entries(decks.notes) as [code, note] (code)}<li>{code} {note}</li>{/each}
              </ul>
            </Accordion>
          {/if}
        {/if}
        {#if value !== "guide"}
          {@const rows = value === "cards" ? matches : recent}
          {#if rows.length}
            <ul class="cards" aria-label={value === "cards" ? "Matching cards" : "Recent draws"}>
              {#each rows as { card, track, status, key } (key)}
                <li class="entry">
                  <button type="button" class="card full-width" onclick={() => edit(card, track ?? null)}>
                    <CardSummary {card} {track} {status} index />
                  </button>
                </li>
              {/each}
            </ul>
          {:else}
            <p role="status">{value === "recent" ? "No events drawn yet." : "No events match."}</p>
          {/if}
        {:else}
          <div class="guide">
            <section>
              <h3>Keyboard shortcuts</h3>
              <dl class="shortcuts">
                <dt><kbd>1</kbd>, <kbd>2</kbd>, <kbd>3</kbd></dt>
                <dd>Select a deck in display order. Hold the key to shuffle that deck.</dd>
                <dt><kbd>D</kbd> or <kbd>R</kbd></dt>
                <dd>Draw the next card or open Resolve.</dd>
                <dt><kbd>←</kbd> or <kbd>→</kbd></dt>
                <dd>Flip the current card.</dd>
                <dt><kbd>↑</kbd> or <kbd>↓</kbd></dt>
                <dd>Return to deck selection.</dd>
                <dt><kbd>/</kbd></dt>
                <dd>Open the card index and focus search.</dd>
                <dt><kbd>?</kbd></dt>
                <dd>Open this guide.</dd>
                <dt><kbd>Ctrl</kbd> + <kbd>Z</kbd></dt>
                <dd>Undo the last Tracks action.</dd>
                <dt><kbd>Esc</kbd></dt>
                <dd>Close the open dialog.</dd>
              </dl>
            </section>
            <hr />
            <p>Choose a track when leaving the starting space. Draw from it whenever instructed to roll on the Hunt Event Table.</p>
            <p>
              After Overwhelming Darkness or its replacement, the next revealer may switch tracks once. The table decides when to switch.
            </p>
            <p>Keep the same revealer for linked events. Use Resolve to record an outcome or follow a card instruction.</p>
            <p>Tracks of Death is an unofficial fan expansion<br />by <strong>Maximo1984</strong> and <strong>Venim</strong>.</p>
            <div class="guide-links">
              <Button
                href="https://docs.google.com/spreadsheets/d/1hBB4sGEFVuzstsZvY0nyNlw1ocXa7y5wZNzCXJdAAwY/edit?gid=1415263086#gid=1415263086&range=A27"
                target="_blank"
                rel="noopener"
              >
                CCG release overview spreadsheet <span class="control-icon i-material-symbols:arrow-outward" aria-hidden="true"></span>
              </Button>
            </div>
          </div>
        {/if}
      </div>
    {/each}
  </div>
</div>

<style>
  .index,
  .guide {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.5rem;
  }

  .index {
    grid-template-rows: auto minmax(0, 1fr);
    block-size: 100%;
  }
  .viewport {
    --pull: clamp(-100%, var(--drag-x), 100%);
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    margin-inline: -0.25rem;
    overflow: clip;
  }
  .content {
    display: flex;
    grid-area: 1 / 1;
    flex-direction: column;
    padding-inline: 0.25rem;
    overflow-y: auto;
    overscroll-behavior: contain;
    gap: 0.5rem;
    translate: var(--pull);
    transition: translate var(--duration-fast) var(--ease-standard);

    &[inert] {
      translate: calc(var(--side) * 100% + var(--pull));
    }
  }
  .dragging .content {
    transition: none;
  }
  @starting-style {
    .content:not([inert]) {
      translate: calc(var(--side) * -100%);
    }
  }
  .guide {
    padding-block-end: 0.5rem;
  }
  hr {
    border: 0;
    border-block-start: var(--border-width) solid var(--color-divider);
  }
  .shortcuts {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    align-items: baseline;
    margin-block: 0.25rem;
    gap: 0.5rem 0.5rem;
    font-size: var(--text-sm);
  }
  dt {
    white-space: nowrap;
  }
  h3 {
    font-weight: var(--font-bold);
  }
  dd {
    color: var(--muted-foreground);
  }

  .guide-links {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .cards {
    flex: 1 1 auto;
    min-block-size: 10rem;
    padding: 0.25rem;
    overflow-y: auto;
    overscroll-behavior: contain;
    list-style: none;
  }

  .records {
    padding-inline-start: 1.25rem;
  }

  .entry {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    & + & {
      border-block-start: 1px solid var(--control-border);
    }
  }

  .card {
    min-inline-size: 0;
    border-radius: 0;
    text-align: start;
    transition: var(--transition-colors);
  }

  @media (hover: hover) {
    .card:enabled:hover {
      background: var(--control-hover-background);
    }
  }

  p {
    color: var(--muted-foreground);
  }
</style>
