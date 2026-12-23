<script lang="ts">
  import { asset } from "$app/paths";
  import { untrack } from "svelte";
  import Modal from "#lib/components/ui/Modal.svelte";
  import Button from "#lib/components/ui/Button.svelte";
  import Select from "#lib/components/ui/Select.svelte";
  import CardIndex, { type IndexSection } from "./CardIndex.svelte";
  import CardSummary from "./CardSummary.svelte";
  import { destiny, outcomes } from "../outcomes.ts";
  import { active, canRestore, cardStatus } from "../decks.ts";
  import { byId, decks as deckInfo, tracks, type Card, type Track } from "../cards.ts";
  import type { TracksGame } from "../game.svelte.ts";
  let { game }: { game: TracksGame } = $props();
  let modal: Modal;
  let dialog = $state<HTMLDialogElement>();
  let value = $state("");
  let first = $state("Bone");
  let second = $state("");
  let destination = $state<Track>("path");
  let indexEdit = $state<{ card: Card; track: Track | null }>();
  const decks = $derived(game.state);
  const invalid = $derived(game.ready && game.tracks && game.reference && game.matches.length !== 1);
  const panel = $derived(game.panel ?? (invalid ? "Select event" : undefined));
  const browsingIndex = $derived(panel === "Card index" || panel === "Guide");
  let chosenSection = $state<IndexSection>();
  const indexSection = $derived(chosenSection ?? (panel === "Guide" ? "guide" : "cards"));
  const card = $derived(byId.get(game.editing ?? ""));
  const editingIndex = $derived(panel === "Current event" && !!indexEdit);
  const restorable = $derived(card && decks && canRestore(decks, card));
  const status = $derived(card && cardStatus(decks, card.id));
  const readOnlyIndex = $derived(editingIndex && (game.pending || (!restorable && status !== "In deck" && status !== "Discarded")));
  const restoreTrack = $derived(card && (game.trackFor(card.id) ?? decks?.recent.find((frame) => frame.id === card.id)?.source));
  const displayTrack = $derived(indexEdit?.track ?? restoreTrack);
  const live = $derived(decks ? active(decks) : []);
  const actions = $derived(decks && card ? outcomes(decks, card) : undefined);
  const prompt = $derived(game.prompt);
  const promptCard = $derived(byId.get(prompt ?? ""));
  const record = $derived(promptCard?.record);
  const canRefill = $derived(game.selected && game.discarded[game.selected] > 0);
  const destinyKnown = $derived(live.includes(destiny.id) || decks?.archived.includes(destiny.id));
  function close() {
    modal.close();
    chosenSection = undefined;
    indexEdit = undefined;
    game.panel = undefined;
  }
  function dismiss() {
    chosenSection = undefined;
    indexEdit = undefined;
    game.panel = undefined;
    if (invalid) game.returnToDeck();
  }
  function edit(card: Card, track: Track | null) {
    indexEdit = { card, track };
    game.actions(card.id);
  }
  function back() {
    game.panel = "Card index";
    indexEdit = undefined;
  }
  function run(action: () => void) {
    close();
    action();
  }
  function label(c: Card) {
    return c.label + (c.code === "37" || c.code === "Labyrinth" ? " (" + c.track + ")" : "");
  }
  function lookup(c: Card) {
    const fromIndex = browsingIndex || editingIndex;
    run(() => game.view(c.id, fromIndex));
  }
  function save() {
    run(() => game.record(value, [first, second].filter(Boolean)));
  }
  function showPanel() {
    if (!modal.show()) return false;
    if (panel === "Card index") dialog?.querySelector<HTMLInputElement>("[data-card-index-search]")?.focus();
    return true;
  }
  // Synchronize menu commands and incoming ambiguous links with the native dialog.
  $effect(() => {
    const next = panel;
    if (next)
      untrack(() => {
        value = "";
        first = "Bone";
        second = "";
        destination = game.selected ?? "path";
        if (dialog && !dialog.open && !showPanel()) {
          // A quick reopen can arrive before the shared sheet's closing transition ends.
          void Promise.allSettled(dialog.getAnimations({ subtree: true }).map((animation) => animation.finished)).then(() => {
            if (panel === next && dialog?.isConnected && !dialog.open) showPanel();
          });
        }
      });
    else untrack(() => modal.close());
  });
</script>

<Modal
  --modal-footer-padding={browsingIndex ? "0 1rem 1rem" : undefined}
  fullWidthOnMobile
  bind:this={modal}
  bind:element={dialog}
  title={editingIndex ? "Edit card" : panel === "Current event" && game.pending ? "Resolve" : (panel ?? "Hunt events")}
  ondismiss={dismiss}
>
  <div class={["events", browsingIndex && "index-panel"]}>
    {#if browsingIndex || editingIndex}
      <div hidden={editingIndex}><CardIndex {game} {edit} section={indexSection} onselect={(section) => (chosenSection = section)} /></div>
    {/if}
    {#if panel === "Select event"}
      {#each game.matches as c (c.id)}<Button onclick={() => lookup(c)}>{label(c)}</Button>
      {:else}<p>That event is unavailable.</p>{/each}
    {:else if panel === "Reset decks"}
      <p class="question">Rebuild all three decks?</p>
      <p>Resetting clears saved outcomes, draw history and discoveries. Your settlement name and deck settings stay the same.</p>
    {:else if panel === "Reshuffle"}
      {#if canRefill}
        <p class="question">This deck is empty.</p>
        <p>Shuffle its used cards back into the deck?</p>
      {:else}<p>No used cards are available. Choose another deck.</p>{/if}
    {:else if panel === "Resolve" && prompt}
      <h3>{promptCard?.title}</h3>
      {#if prompt === "69A"}
        <p class="question">Did the group use an Hours Ring to choose the result?</p>
        {#if destinyKnown}
          <p>
            {destiny.title} is already {decks?.archived.includes(destiny.id) ? "archived" : "in play"}. No extra copy will be added.
          </p>
        {:else}
          <p>Using the ring adds {destiny.label} to {deckInfo[destiny.track!].name}.</p>
        {/if}
      {:else}
        {#if prompt === "86A"}
          {#each [0, 1] as i (i)}
            <label>
              Resource {i + 1}
              <Select
                value={i === 0 ? first : second}
                onchange={(e) => {
                  if (i === 0) first = e.currentTarget.value;
                  else second = e.currentTarget.value;
                }}
              >
                {#if i === 1}<option value="">None</option>{/if}
                {#each ["Bone", "Hide", "Organ", "Vermin", "Scrap"] as r (r)}<option>{r}</option>{/each}
              </Select>
            </label>
          {/each}
        {:else if prompt === "86B"}
          <p>
            Recorded resources: {decks?.resources.join(", ")}.
            {#if decks?.archived.includes("86A")}Clear the record after applying the effects. 86A is archived.
            {:else}Clear the record and return to 86A after applying the effects.{/if}
          </p>
        {:else if prompt === "20A"}
          <p>Mark the pickaxe as archived?</p>
        {:else if record}
          {#if prompt === "19A"}<p>Recording the lantern also replaces 19A with 19B.</p>{/if}
          <label>{record.label}<input bind:value maxlength="80" /></label>
        {/if}
      {/if}
    {:else if panel === "Current event" && decks && card}
      <CardSummary {card} track={displayTrack} {status} />
      {#if restorable && !game.pending && !readOnlyIndex}
        {#if !restoreTrack}
          <label>
            Deck<Select bind:value={destination}>
              {#each tracks as t (t)}<option value={t}>{deckInfo[t].name}</option>{/each}
            </Select>
          </label>
        {/if}
      {:else if !prompt && !readOnlyIndex}
        {#if decks.survivor && card.family === "50"}<p>Recorded survivor: {decks.survivor}</p>{/if}
        {#if decks.pickaxe && card.family === "20"}<p>Pickaxe archived</p>{/if}
        {#if card.id === "19B" && decks.notes["19A"]}<p>Hanging gear: {decks.notes["19A"]}</p>{/if}
        {#if game.pending}
          {#if card.id === "79A"}<p>Record the Portcullis Key in the settlement notes.</p>{/if}
          {#if card.id === "24A"}<p>On a 10+, replace this event. Otherwise, select No change.</p>
          {:else if card.id === "36A"}<p>Follow 141 if the survivors ambush their quarry. Otherwise, follow 142.</p>
          {:else if card.mandatory}<p>Choose the result shown on the card.</p>
          {:else}<p>Choose the outcome shown on the card. If none applies, select No change.</p>{/if}
        {/if}
        {#if actions?.record}<Button disabled={game.busy} onclick={() => game.require(card.id)}>{actions.record}</Button>{/if}
        {#each actions?.choices ?? [] as choice (choice.label)}
          <Button disabled={game.busy} onclick={() => run(() => game.choose(choice))}>{choice.label}</Button>
        {/each}
      {/if}
    {/if}
  </div>
  {#snippet footer()}
    <div class="controls">
      {#if panel === "Reset decks"}
        <Button class="export" onclick={() => game.exportSheets()}>Export tracker sheets</Button>
        <Button onclick={dismiss}>Cancel</Button>
        <Button variant="destructive" onclick={() => run(() => game.confirmReset())}>Reset decks</Button>
      {:else if panel === "Select event"}
        <Button onclick={dismiss}>Return to deck</Button>
      {:else}
        {#if browsingIndex}
          <Button class="export" href={asset("kdm/tracks/tracks-of-death-v4.pdf")} download>
            Tracks of Death v4 PDF <span class="control-icon i-material-symbols:download" aria-hidden="true"></span>
          </Button>
        {/if}
        {#if editingIndex}<Button onclick={back}>Back</Button>
        {:else}<Button onclick={dismiss}>Close</Button>{/if}
        {#if panel === "Reshuffle" && canRefill}
          <Button variant="primary" onclick={() => run(() => game.refill())}>Shuffle used cards</Button>
        {:else if panel === "Resolve" && prompt}
          {#if prompt === "69A"}
            <Button disabled={game.busy} onclick={() => run(() => game.resolveTimeLapse(false))}>No ring used</Button>
            <Button variant="primary" disabled={game.busy} onclick={() => run(() => game.resolveTimeLapse(true))}>
              {destinyKnown ? "Used the Hours Ring" : "Add " + destiny.title}
            </Button>
          {:else if record}
            {#if !record.required}
              <Button disabled={game.busy} onclick={() => run(() => game.cancelRequirement())}>Correct outcome</Button>
            {/if}
            <Button variant="primary" disabled={game.busy || (record.text && !value.trim())} onclick={save}>Save record</Button>
          {/if}
        {:else if panel === "Current event" && decks && card}
          {#if editingIndex}
            <Button onclick={() => lookup(card)}>View card</Button>
          {/if}
          {#if !readOnlyIndex && game.pending}
            {#if !card.mandatory}<Button variant="primary" disabled={game.busy} onclick={() => run(() => game.noChange())}>
                No change
              </Button>{/if}
          {:else if !readOnlyIndex && restorable}
            <Button disabled={game.busy} onclick={() => game.restore(card.id, restoreTrack ?? destination)}>Shuffle into deck</Button>
          {:else if !readOnlyIndex}
            {#if status === "In deck"}
              <Button disabled={game.busy} onclick={() => game.discard(card.id)}>Discard</Button>
            {:else if status === "Discarded" && restoreTrack}
              {@const target = restoreTrack}
              <Button disabled={game.busy} onclick={() => game.shuffleIntoDeck(card.id, target)}>Shuffle into deck</Button>
            {/if}
            {#if !card.archive && !decks.archived.includes(card.id)}
              <Button variant="destructive" disabled={game.busy} onclick={() => game.archive(card.id)}>Archive</Button>
            {/if}
          {/if}
        {/if}
      {/if}
    </div>
  {/snippet}
</Modal>

<style>
  .events {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    inline-size: min(32rem, calc(100vw - 2.5rem));
    max-inline-size: 100%;
    padding-inline: 1rem;
    gap: 0.5rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .index-panel {
    grid-template-rows: minmax(0, 1fr);
    block-size: 45rem;
    max-block-size: 100%;
    padding-block-end: 0;
  }
  p {
    color: var(--muted-foreground);
    text-wrap: pretty;
  }
  .question {
    color: var(--foreground);
    font-weight: var(--font-bold);
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    inline-size: min(30rem, calc(100vw - 4.5rem));
    padding-block-start: 0.875rem;
    gap: 0.5rem;
    border-block-start: 1px solid var(--control-border);
  }
  .controls :global(.export) {
    margin-inline-end: auto;
  }
  .controls :global(a.export) {
    justify-content: center;
    text-align: center;
  }
  @media (width < 32rem) {
    .events,
    .controls {
      inline-size: 100%;
    }

    .controls :global(button) {
      flex: 1 auto;
    }
    .controls :global(.export) {
      flex-basis: 100%;
    }
  }
  h3 {
    font-weight: var(--font-bold);
  }
  label {
    display: grid;
    gap: 0.25rem;
  }
  input {
    min-width: 0;
    padding: 0.6rem;
    border: var(--border-width) solid var(--grey-2);
    border-radius: var(--radius-control);
    background: var(--background);
    color: var(--foreground);
  }
</style>
