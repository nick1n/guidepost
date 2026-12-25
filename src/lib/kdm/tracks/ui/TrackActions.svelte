<script lang="ts">
  import { asset } from "$app/paths";
  import { getAbortSignal, tick } from "svelte";
  import Modal from "#lib/components/ui/Modal.svelte";
  import Button from "#lib/components/ui/Button.svelte";
  import ModalAction from "#lib/components/ui/ModalAction.svelte";
  import Select from "#lib/components/ui/Select.svelte";
  import CardIndex, { type IndexSection } from "./CardIndex.svelte";
  import CardSummary from "./CardSummary.svelte";
  import { destiny, outcomes } from "../outcomes.ts";
  import { active, canRestore, cardStatus } from "../decks.ts";
  import { byId, decks as deckInfo, tracks, type Card, type Track } from "../cards.ts";
  import type { TracksGame } from "../game.svelte.ts";
  let { game }: { game: TracksGame } = $props();
  let modal: Modal;
  let index = $state<CardIndex>();
  let dialog = $state<HTMLDialogElement>();
  let value = $state("");
  let first = $state("Bone");
  let second = $state("");
  let destination = $state<Track>("path");
  let indexEdit = $state.raw<{ track: Track | null; trigger: HTMLElement }>();
  const invalid = $derived(game.ready && game.tracks && game.reference && game.matches.length !== 1);
  const requestedPanel = $derived(game.panel ?? (invalid ? "Select event" : undefined));
  const current = $derived({
    panel: requestedPanel,
    decks: game.state,
    pending: game.pending,
    prompt: game.prompt,
    matches: game.matches,
    canRefill: game.selected && game.discarded[game.selected] > 0,
  });
  let outgoing = $state.raw<typeof current>();
  const { panel, decks, pending, prompt, matches, canRefill } = $derived(outgoing ?? current);
  const browsingIndex = $derived(panel === "Card index" || panel === "Guide");
  let chosenSection = $state<IndexSection>();
  const indexSection = $derived(chosenSection ?? (panel === "Guide" ? "guide" : "cards"));
  const card = $derived(byId.get(game.editing ?? ""));
  const editingIndex = $derived(panel === "Current event" && !!indexEdit);
  const title = $derived.by(() => {
    if (browsingIndex) return "Card index";
    if (editingIndex) return "Edit card";
    if (panel === "Current event" && pending) return "Resolve";
    return panel ?? "Hunt events";
  });
  const restorable = $derived(card && decks && canRestore(decks, card));
  const status = $derived(card && cardStatus(decks, card.id));
  const readOnlyIndex = $derived(editingIndex && (pending || (!restorable && status !== "In deck" && status !== "Discarded")));
  const restoreTrack = $derived(card && (game.trackFor(card.id) ?? decks?.recent.find((frame) => frame.id === card.id)?.source));
  const displayTrack = $derived(indexEdit?.track ?? restoreTrack);
  const live = $derived(decks ? active(decks) : []);
  const actions = $derived(decks && card ? outcomes(decks, card) : undefined);
  const promptCard = $derived(byId.get(prompt ?? ""));
  const record = $derived(promptCard?.record);
  const destinyKnown = $derived(live.includes(destiny.id) || decks?.archived.includes(destiny.id));
  function close() {
    // A choice can update the decks immediately. Keep the outgoing panel's data
    // and controls in place until the sheet finishes fading.
    outgoing = current;
    modal.close();
    game.panel = undefined;
  }
  function dismiss() {
    close();
    if (invalid) game.returnToDeck();
  }
  function edit(card: Card, track: Track | null, trigger: HTMLElement) {
    indexEdit = { track, trigger };
    game.actions(card.id);
  }
  async function back() {
    const trigger = indexEdit?.trigger;
    game.panel = "Card index";
    indexEdit = undefined;
    await tick();
    trigger?.focus();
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
  function onkeydown(event: KeyboardEvent) {
    if (
      !browsingIndex ||
      event.key !== "/" ||
      event.defaultPrevented ||
      event.isComposing ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey
    )
      return;
    if (event.target instanceof HTMLInputElement && event.target.type === "search") return;
    event.preventDefault();
    if (!event.repeat) void index?.focusSearch();
  }
  function showPanel() {
    if (!modal.show()) return;
    if (panel === "Card index") void index?.focusSearch();
    if (panel === "Guide") dialog?.querySelector<HTMLInputElement>("input[value=guide]")?.focus();
  }
  // Synchronize menu commands and incoming ambiguous links with the native dialog.
  $effect(() => {
    const next = requestedPanel;
    const signal = getAbortSignal();
    // Modal flushes pending DOM changes for focus and transitions once this update has finished.
    queueMicrotask(async () => {
      if (signal.aborted || requestedPanel !== next) return;
      if (!next) modal.close();
      // Keep the outgoing content mounted until it is invisible, even on a quick reopen.
      if (outgoing) {
        const fade = modal.closingTransition();
        if (fade) await Promise.allSettled([fade.finished]);
        if (signal.aborted || requestedPanel !== next) return;
        chosenSection = undefined;
        indexEdit = undefined;
        outgoing = undefined;
      }
      if (!next) return;
      value = "";
      first = "Bone";
      second = "";
      destination = game.selected ?? "path";
      if (dialog && !dialog.open) showPanel();
    });
  });
</script>

<Modal bind:this={modal} bind:element={dialog} {title} hideTitle={browsingIndex} {onkeydown} ondismiss={dismiss}>
  <div class={["events", browsingIndex && "index-panel"]}>
    {#if browsingIndex || editingIndex}
      <div hidden={editingIndex}>
        <CardIndex bind:this={index} {game} {edit} section={indexSection} onselect={(section) => (chosenSection = section)} />
      </div>
    {/if}
    {#if panel === "Select event"}
      {#each matches as c (c.id)}<Button onclick={() => lookup(c)}>{label(c)}</Button>
      {:else}<p>That event is unavailable.</p>{/each}
    {:else if panel === "Reset decks"}
      <p class="question">Rebuild all three decks?</p>
      <p>Resetting clears saved outcomes and draw history. Your settlement name and deck settings stay the same.</p>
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
            {#if decks?.resources.length}
              Recorded resources: {decks.resources.join(", ")}.
              {#if decks.archived.includes("86A")}Clear the record after applying the effects. 86A is archived.
              {:else}Clear the record and return to 86A after applying the effects.{/if}
            {:else}
              No resources recorded.
              {#if decks?.archived.includes("86A")}86A is archived.{:else}Return to 86A after applying the effects.{/if}
            {/if}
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
      {#if restorable && !pending && !readOnlyIndex}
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
        {#if pending}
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
        <ModalAction label="Export tracker sheets" class="export" onclick={() => game.exportSheets()} />
        <ModalAction label="Cancel" onclick={dismiss} />
        <ModalAction label="Reset decks" variant="destructive" onclick={() => run(() => game.confirmReset())} />
      {:else if panel === "Select event"}
        <ModalAction label="Return to deck" onclick={dismiss} />
      {:else}
        {#if browsingIndex}
          <ModalAction label="Tracks of Death v4 PDF" class="export" href={asset("kdm/tracks/tracks-of-death-v4.pdf")} download>
            <span class="control-icon i-material-symbols:download" aria-hidden="true"></span>
          </ModalAction>
        {/if}
        {#if editingIndex}<ModalAction label="Back" onclick={back} {@attach (button: HTMLButtonElement) => button.focus()} />
        {:else}<Button aria-keyshortcuts="Escape" onclick={dismiss}>Close</Button>{/if}
        {#if panel === "Reshuffle" && canRefill}
          <ModalAction label="Shuffle used cards" variant="primary" onclick={() => run(() => game.refill())} />
        {:else if panel === "Resolve" && prompt}
          {#if prompt === "69A"}
            <ModalAction label="No ring used" disabled={game.busy} onclick={() => run(() => game.resolveTimeLapse(false))} />
            <ModalAction
              label={destinyKnown ? "Used the Hours Ring" : "Add " + destiny.title}
              variant="primary"
              disabled={game.busy}
              onclick={() => run(() => game.resolveTimeLapse(true))}
            />
          {:else if record}
            {#if !record.required}
              <ModalAction label="Correct outcome" disabled={game.busy} onclick={() => run(() => game.cancelRequirement())} />
            {/if}
            <ModalAction label="Save record" variant="primary" disabled={game.busy || (record.text && !value.trim())} onclick={save} />
          {/if}
        {:else if panel === "Current event" && decks && card}
          {#if editingIndex}
            <ModalAction label="View card" onclick={() => lookup(card)} />
          {/if}
          {#if !readOnlyIndex && pending}
            {#if !card.mandatory}<ModalAction
                label="No change"
                variant="primary"
                disabled={game.busy}
                onclick={() => run(() => game.noChange())}
              />{/if}
          {:else if !readOnlyIndex && restorable}
            <ModalAction
              label="Shuffle into deck"
              disabled={game.busy}
              onclick={() => game.restore(card.id, restoreTrack ?? destination)}
            />
          {:else if !readOnlyIndex}
            {#if status === "In deck"}
              <ModalAction label="Discard" disabled={game.busy} onclick={() => game.discard(card.id)} />
            {:else if status === "Discarded" && restoreTrack}
              {const target = $derived(restoreTrack)}
              <ModalAction label="Shuffle into deck" disabled={game.busy} onclick={() => game.shuffleIntoDeck(card.id, target)} />
            {/if}
            {#if !card.archive && !decks.archived.includes(card.id)}
              <ModalAction label="Archive" variant="destructive" disabled={game.busy} onclick={() => game.archive(card.id)} />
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
    padding-inline: 0.5rem;
    gap: 0.5rem;
    overflow-wrap: anywhere;
  }
  .index-panel {
    grid-template-rows: minmax(0, 1fr);
    block-size: 45rem;
    max-block-size: 100%;
  }
  p {
    color: var(--muted-foreground);
  }
  .question {
    color: var(--foreground);
    font-weight: var(--font-bold);
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    inline-size: min(31rem, calc(100vw - 3.5rem));
    padding-block-start: 0.5rem;
    gap: 0.5rem;
    border-block-start: var(--border-width) solid var(--control-border);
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
    padding: 0.6rem;
    border-color: var(--grey-2);
  }
</style>
