<script module lang="ts">
  import { normalizeSearch } from "#lib/helpers.ts";
  import { byId, cards, isSecret, type Card, type Track } from "../cards.ts";

  const hasNumber = (card: Card) => card.code !== card.title;
  const numeric = new Intl.Collator(undefined, { numeric: true });
  const catalog = cards
    .toSorted((a, b) => {
      if (hasNumber(a) !== hasNumber(b)) return hasNumber(a) ? -1 : 1;
      if (!hasNumber(a)) return a.title.localeCompare(b.title);
      return Number(isSecret(a)) - Number(isSecret(b)) || numeric.compare(a.id, b.id);
    })
    .map((card) => ({ card, text: `${card.id} ${card.title} ${card.family}`.toLowerCase() }));

  const sections = [
    { value: "cards", label: "Card index" },
    { value: "recent", label: "Hunt log" },
    { value: "guide", label: "Guide" },
  ] as const;
  export type IndexSection = (typeof sections)[number]["value"];
</script>

<script lang="ts">
  import { tick } from "svelte";
  import HoldRipple from "#lib/components/gestures/HoldRipple.svelte";
  import Button from "#lib/components/ui/Button.svelte";
  import CardSummary from "./CardSummary.svelte";
  import Field from "#lib/components/ui/Field.svelte";
  import SearchInput from "#lib/components/ui/SearchInput.svelte";
  import SegmentedControl from "#lib/components/ui/SegmentedControl.svelte";
  import { swipe, type SwipeDirection } from "#lib/swipe.ts";
  import { cardStatus } from "../decks.ts";
  import type { TracksGame } from "../game.svelte.ts";

  interface Props {
    game: TracksGame;
    edit: (card: Card, track: Track | null, trigger: HTMLElement) => void;
    section: IndexSection;
    onselect: (section: IndexSection) => void;
  }

  let { game, edit, section, onselect }: Props = $props();
  let search = $state("");
  let searchInput = $state<HTMLInputElement>();
  let showRemoveHint = $state(false);
  const filters = (["All", "In deck", "Discarded", "Archived"] as const).map((value) => ({ value, label: value }));
  let filter = $state<(typeof filters)[number]["value"]>("All");
  const decks = $derived(game.state);
  const term = $derived(normalizeSearch(search));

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
    showRemoveHint = false;
    adjacent = { value: section, side: -Math.sign(offset) };
    onselect(next);
    void settle();
  }

  function swipeSection(direction: SwipeDirection) {
    const offset = direction === "left" ? 1 : -1;
    selectSection(neighbor(offset), offset);
  }

  export async function focusSearch() {
    if (section !== "cards") {
      selectSection("cards");
      await tick();
    }
    searchInput?.focus();
  }

  function entry(card: Card, frame?: NonNullable<TracksGame["state"]>["recent"][number]) {
    const track = frame?.source ?? game.trackFor(card.id);
    const status = cardStatus(decks, card.id);
    return { card, track, status, drawnAt: frame?.drawnAt, key: frame ?? card.id };
  }

  const rowsByCard = $derived(catalog.map(({ card, text }) => ({ ...entry(card), text })));
  const matches = $derived(rowsByCard.filter((row) => (filter === "All" || row.status === filter) && row.text.includes(term)));

  // Fill the dialog first, then mount the remaining results between paints.
  const batchSize = 16;
  let visibleMatches = $derived(matches.slice(0, batchSize));

  function renderMatches() {
    const rows = matches;
    if (rows.length <= batchSize) return;
    let count = batchSize;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(append);
    });
    function append() {
      count += batchSize;
      visibleMatches = rows.slice(0, count);
      if (count < rows.length) frame = requestAnimationFrame(append);
    }
    return () => {
      cancelAnimationFrame(frame);
      if (rows === matches) visibleMatches = rows.slice(0, batchSize);
    };
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.isComposing || event.repeat || event.defaultPrevented) return;
    const first = matches[0];
    if (!first || !searchInput) return;
    event.preventDefault();
    edit(first.card, first.track ?? null, searchInput);
  }

  const recent = $derived(
    (decks?.recent ?? []).flatMap((frame) => {
      const card = byId.get(frame.id);
      return card ? [entry(card, frame)] : [];
    }),
  );
</script>

{#snippet outcome(code: string, text: string)}
  <li>
    <strong>{code}</strong>
    <span>{text}</span>
    <HoldRipple
      ontap={() => (showRemoveHint = true)}
      onhold={() => game.removeRecord(code)}
      holdHint="Hold or press Shift+Enter to remove this recorded outcome."
    >
      {#snippet children(events, paint)}
        <button
          type="button"
          class="remove"
          aria-label={`Remove recorded outcome for ${code}`}
          title="Hold to remove recorded outcome"
          disabled={game.busy || !!game.error}
          {...events}
        >
          {@render paint()}
          <span class="control-icon i-material-symbols:delete-outline" aria-hidden="true"></span>
        </button>
      {/snippet}
    </HoldRipple>
  </li>
{/snippet}

<div
  class="index"
  {@attach swipe({ directions: ["left", "right"], onSwipe: swipeSection, onDrag: dragSection, threshold: 64, duration: Infinity })}
>
  <SegmentedControl variant="underline" options={sections} value={section} onselect={selectSection} />
  <div class={["viewport", drag && "dragging"]} bind:this={viewport} style:--drag-x={`${drag}px`} style:--side={adjacent?.side ?? 0}>
    {#each panels as { value } (value)}
      <div class="content" inert={value !== section}>
        {#if value === "cards"}
          <Field>
            {#snippet children({ id })}
              <label for={id}>Find an event</label>
              <SearchInput
                {id}
                bind:element={searchInput}
                bind:value={search}
                {onkeydown}
                placeholder="Number or name"
                aria-keyshortcuts="/"
                data-card-index-search
              />
            {/snippet}
          </Field>
          <SegmentedControl options={filters} value={filter} onselect={(value) => (filter = value)} />
        {:else if value === "recent"}
          {#if decks && (decks.pickaxe || decks.survivor || decks.resources.length || Object.keys(decks.notes).length)}
            <h3>
              Recorded outcomes{#if showRemoveHint}<span class="hint">Hold to remove</span>{/if}
            </h3>
            <ul class="records">
              {#if decks.pickaxe}{@render outcome("20A", "Pickaxe archived")}{/if}
              {#if decks.survivor}{@render outcome("50B", decks.survivor)}{/if}
              {#if decks.resources.length}{@render outcome("86A", decks.resources.join(", "))}{/if}
              {#each Object.entries(decks.notes) as [code, note] (code)}{@render outcome(code, note)}{/each}
            </ul>
          {/if}
          <h3>Recent draws</h3>
        {/if}
        {#if value !== "guide"}
          {const rows = $derived(value === "cards" ? visibleMatches : recent)}
          {#if rows.length}
            <ul
              class="cards"
              aria-label={value === "cards" ? "Matching cards" : "Recent draws"}
              {@attach value === "cards" ? renderMatches : undefined}
            >
              {#each rows as { card, track, status, drawnAt, key } (key)}
                <li class="entry">
                  <button type="button" class="card full-width" onclick={(event) => edit(card, track ?? null, event.currentTarget)}>
                    <CardSummary {card} {track} {status} {drawnAt} index />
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
    border-block-start: var(--border-width) solid var(--color-divider);
  }
  .shortcuts {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    align-items: baseline;
    margin-block: 0.25rem;
    gap: 0.5rem;
    font-size: var(--text-sm);
  }
  dt {
    white-space: nowrap;
  }
  label,
  h3 {
    font-weight: var(--font-bold);
    font-size: var(--text-md);
  }

  .guide-links {
    display: flex;
  }

  .cards {
    flex: 1 1 auto;
    min-block-size: 10rem;
    padding: 0.25rem;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .records {
    padding-inline: 0.5rem 0.125rem;
    border-radius: var(--radius-control);
    background: var(--card);
  }
  .records li {
    display: grid;
    grid-template-columns: 3ch minmax(0, 1fr) auto;
    align-items: center;
    padding-block: 0.125rem;
    gap: 0.25rem;
    & + & {
      border-block-start: 1px solid var(--control-border);
    }
  }
  .records strong {
    color: var(--accent-blue);
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
  }
  .remove {
    display: grid;
    position: relative;
    place-items: center;
    min-inline-size: var(--size-control);
    min-block-size: var(--size-control);
    border-radius: var(--radius-control);
    color: var(--muted-foreground);
    &:disabled {
      color: var(--control-disabled-foreground);
    }
  }
  .content > h3 {
    display: flex;
    column-gap: 0.5rem;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
  }
  .records + h3 {
    margin-block-start: 0.5rem;
  }
  .hint {
    font-weight: var(--font-normal);
    font-size: var(--text-sm);
  }

  .entry {
    border-block-start: var(--border-width) solid var(--control-border);
  }

  .card {
    text-align: start;
  }

  @media (hover: hover) {
    .remove:enabled:hover {
      background: var(--control-destructive-hover-background);
      color: var(--foreground);
    }
    .card:enabled:hover {
      background: var(--control-hover-background);
      transition-duration: 0s;
    }
  }

  .content > p {
    color: var(--muted-foreground);
  }
</style>
