<script lang="ts">
  import { cubicInOut, cubicOut } from "svelte/easing";
  import { tick } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import MenuButton from "#lib/app/menu/MenuButton.svelte";
  import { getSiteMenu } from "#lib/app/menu/site-menu.svelte.ts";
  import KdIcon from "#lib/components/KdIcon.svelte";
  import Button from "#lib/components/ui/Button.svelte";
  import HuntSelection from "#lib/kdm/hunt-cards/HuntSelection.svelte";
  import { swipe, type SwipeDirection } from "#lib/swipe.ts";
  import { defaultSettlementName, type Track, type TracksGame } from "../game.svelte.ts";
  import { decks } from "../cards.ts";
  import { TrackControls } from "./controls.svelte.ts";
  import TrackDecks from "./TrackDecks.svelte";
  import TrackReader from "./TrackReader.svelte";

  let { game }: { game: TracksGame } = $props();
  const nameId = $props.id();
  const menu = getSiteMenu();
  const controls = $derived(new TrackControls(game, menu));
  const selected = $derived(game.selected);
  const loading = $derived(!game.ready && !game.error);
  let editing = $state(false);
  let name = $state("");
  let nameTrigger = $state<HTMLButtonElement>();
  let focusDeck = false;
  let focusDraw = false;
  let origin: DOMRect | undefined;
  let destination: DOMRect | undefined;

  function focusReader(ready: boolean) {
    return (button: HTMLElement) => {
      // The settlement button disappears when its deck selection is committed.
      if (!focusDraw || !ready) return;
      button.focus();
      focusDraw = false;
    };
  }

  function editName() {
    if (!controls.available) return;
    name = game.name;
    editing = true;
  }

  async function closeName(save = false, restoreFocus = true) {
    if (!editing) return;
    editing = false;
    if (save && controls.available && name.trim() !== game.name) game.rename(name.trim());
    if (restoreFocus) {
      await tick();
      nameTrigger?.focus();
    }
  }

  function onsubmit(event: SubmitEvent) {
    event.preventDefault();
    void closeName(true);
  }

  function openSettings(event: MouseEvent) {
    // The drawer's window listener would treat this same click as an outside dismissal.
    event.stopPropagation();
    menu.onopen("page");
  }

  function offset(from: DOMRect, to: DOMRect) {
    return {
      x: to.left + to.width / 2 - from.left - from.width / 2,
      y: to.top + to.height / 2 - from.top - from.height / 2,
    };
  }

  function openReader(reader: HTMLElement) {
    const from = origin;
    origin = undefined;
    // A previously drawn card already has its own deal animation.
    if (!from || game.card || prefersReducedMotion.current) return { duration: 0 };
    const { x, y } = offset(reader.getBoundingClientRect(), from);
    return {
      duration: 320,
      easing: cubicOut,
      css: (t: number, u: number) => `transform: translate(${x * u}px, ${y * u}px) scale(${1 - u * 0.25}); opacity: ${t}`,
    };
  }

  function closeReader(reader: HTMLElement) {
    // The returning deck is measured once the selector has mounted and restored focus.
    return () => {
      const to = destination;
      destination = undefined;
      if (!to || prefersReducedMotion.current) return { duration: 0 };
      const from = reader.getBoundingClientRect();
      const { x, y } = offset(from, to);
      const scale = Math.min(0.8, to.height / from.height);
      return {
        duration: 300,
        easing: cubicInOut,
        css: (t: number, u: number) => `transform: translate(${x * u}px, ${y * u}px) scale(${t + u * scale}); opacity: ${t * t}`,
      };
    };
  }

  function selectTrack(track: Track, rect: DOMRect) {
    origin = rect;
    focusDraw = true;
    game.select(track);
  }

  function goHome() {
    if (game.busy) return;
    focusDeck = true;
    game.home();
  }

  function restoreSelection(decks: HTMLElement) {
    if (!focusDeck) return;
    focusDeck = false;
    const buttons = [...decks.querySelectorAll("button")];
    const selectedDeck = buttons.find((button) => button.dataset.track === game.selected) ?? buttons[0];
    selectedDeck.focus();
    if (prefersReducedMotion.current) return;
    destination = selectedDeck.getBoundingClientRect();
    const animations = buttons.map((button) => {
      const active = button === selectedDeck;
      return button.animate(
        [
          { opacity: 0, transform: active ? "scale(1.05)" : "translateY(12px) scale(0.97)" },
          { opacity: 1, transform: "none" },
        ],
        { delay: active ? 150 : 200, duration: 280, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "backwards" },
      );
    });
    return () => animations.forEach((animation) => animation.cancel());
  }

  function primaryAction() {
    if (!controls.available) return;
    if (game.reference) game.returnToDeck();
    else if (game.pending) game.resolve();
    else if (selected) game.draw();
  }

  function swipeReader(direction: SwipeDirection) {
    if (game.landing || controls.blocked()) return;
    if (direction === "up") goHome();
    else if (direction === "left" || direction === "right") controls.flip(direction);
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "Escape" && editing && !menu.open) {
      event.preventDefault();
      void closeName();
      return;
    }
    if (!controls.canUseShortcut(event)) return;

    if (event.ctrlKey) {
      if (event.shiftKey || event.key.toLowerCase() !== "z" || !controls.available || !game.canUndo) return;
      event.preventDefault();
      game.undo();
      return;
    }

    if (event.key === "/" || event.key === "?") {
      if (!controls.available) return;
      event.preventDefault();
      game.panel = event.key === "?" ? "Guide" : "Card index";
      return;
    }
    if (game.landing) return;

    switch (event.key.toLowerCase()) {
      case "arrowup":
      case "arrowdown":
        event.preventDefault();
        goHome();
        break;
      case "arrowleft":
      case "arrowright":
        event.preventDefault();
        controls.flip(event.key === "ArrowLeft" ? "left" : "right");
        break;
      case "d":
      case "r":
        if (!controls.available || game.reference || (!selected && !game.pending)) return;
        event.preventDefault();
        primaryAction();
        break;
    }
  }
</script>

{#snippet failureNotice()}
  <div class="notice" role="alert">
    <span>{game.error}</span>
    {#if !game.requiresReload}<Button onclick={() => game.retry()} disabled={game.busy}>Retry</Button>{/if}
  </div>
{/snippet}

<svelte:window {onkeydown} />
<main
  class={["tracks", game.landing && "landing"]}
  data-track={selected}
  {@attach swipe({ directions: ["left", "right", "up"], onSwipe: swipeReader })}
>
  {#if game.landing}
    <header>
      {#if editing}
        <form class="settlement-form" {onsubmit}>
          <label for={nameId} class="visually-hidden">Settlement name</label>
          <input
            id={nameId}
            {@attach (input) => {
              input.focus();
              input.select();
            }}
            bind:value={name}
            placeholder={defaultSettlementName}
            maxlength={80}
            enterkeyhint="done"
            onblur={() => closeName(true, false)}
          />
        </form>
      {:else}
        <h1>
          <button
            class="settlement-name"
            type="button"
            aria-label={`Edit settlement name, ${game.name}`}
            bind:this={nameTrigger}
            aria-disabled={!controls.enabled}
            onclick={editName}
          >
            {game.name}
            <KdIcon i="edit" />
          </button>
        </h1>
      {/if}
      {#if game.requiresReload}{@render failureNotice()}{/if}
    </header>
  {/if}
  <TrackDecks {controls} onselect={selectTrack} {restoreSelection} />
  {#if !game.landing}
    <h1 class="visually-hidden">Tracks of Death</h1>
    <div class="reader" in:openReader out:closeReader>
      <TrackReader {controls} />
    </div>
  {/if}

  {#if game.error && (!game.landing || !game.requiresReload)}
    {@render failureNotice()}
  {/if}

  <footer>
    <span class="visually-hidden" role="status">{loading ? "Loading settlement…" : ""}</span>
    {#if game.landing}
      <HuntSelection
        label="Card index"
        action="Browse hunt events"
        aria-label="Card index"
        title="Card index (/)"
        aria-keyshortcuts="/"
        disabled={!controls.enabled}
        onclick={() => controls.available && (game.panel = "Card index")}
      >
        <span class="control-icon i-material-symbols:search" aria-hidden="true"></span>
      </HuntSelection>
      <Button class="settings" onclick={openSettings} disabled={!game.ready} aria-busy={loading}>
        {#if loading}
          <!-- Inline Lucide's loader-circle so it paints before the scoped icon CSS loads. -->
          <svg class="spin" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
        {:else}
          <span class="control-icon icon-change i-material-symbols:settings-outline" aria-hidden="true"></span>
        {/if}
        <span class="settings-label">{loading ? "Loading…" : "Settings"}</span>
      </Button>
    {:else}
      <HuntSelection
        aria-label={selected ? `Select deck, ${decks[selected].name}, ${game.counts[selected]} remaining` : "Select deck"}
        title="Select deck (Up/Down arrows)"
        aria-keyshortcuts="ArrowUp ArrowDown"
        label={selected ? decks[selected].name : "Tracks of Death"}
        action="Select deck"
        onclick={goHome}
        disabled={!game.ready || (game.busy && !game.panel)}
      >
        <span class="deck-icon"><KdIcon i="deck-lantern" /></span>
        {#if selected}
          <span class="stock" aria-hidden="true"><b class="count">{game.counts[selected]}</b>left</span>
        {/if}
      </HuntSelection>
      <Button
        class="primary-action"
        data-tracks-primary
        {@attach focusReader(controls.available)}
        aria-keyshortcuts={game.reference ? undefined : "D R"}
        aria-label={!game.pending && !game.reference && selected ? `Draw from ${decks[selected].name}` : undefined}
        disabled={!controls.enabled || (!selected && !game.reference && !game.pending)}
        onclick={primaryAction}
      >
        {#if game.reference}
          {game.fromIndex ? "Card index" : "Return to deck"}
        {:else}
          {game.pending ? "Resolve" : "Draw"}
          {#key game.pending}
            <span
              class={[
                "control-icon",
                "icon-change",
                game.pending ? "i-material-symbols:warning-outline" : "i-material-symbols:playing-cards-outline",
              ]}
              aria-hidden="true"
            ></span>
          {/key}
        {/if}
      </Button>
    {/if}
    <div class="tools">
      {#if !game.landing}
        <button
          class="icon-button"
          type="button"
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
          aria-keyshortcuts="Control+Z"
          disabled={!controls.enabled || !game.canUndo}
          onclick={() => controls.available && game.undo()}
        >
          <span class="menu-icon control-icon i-material-symbols:undo" aria-hidden="true"></span>
        </button>
      {/if}
      <MenuButton />
    </div>
  </footer>
  <p class="visually-hidden" aria-live="polite">
    {#if game.faceDown}
      Face-down card
    {:else if game.card && !game.landing}
      {game.card.label}, {game.face}
    {/if}
  </p>
</main>

<style>
  [data-track="path"],
  main :global(.deck[data-track="path"]) {
    --track-color: var(--accent-green);
    --glow: var(--path-glow);
    --crest-color: var(--green-2);
    --brightness: 1.45;
    --crop: center calc(var(--focal-height) - 60cqw) / cover;
    --portrait: 74%;
  }
  [data-track="trail"],
  main :global(.deck[data-track="trail"]) {
    --track-color: var(--accent-blue);
    --glow: var(--trail-glow);
    --crest-color: var(--blue-2);
    --brightness: 0.72;
    --crop: center calc(var(--focal-height) - 17cqw) / cover;
    --portrait: top;
  }
  [data-track="unknown"],
  main :global(.deck[data-track="unknown"]) {
    --track-color: var(--accent-red);
    --glow: var(--unknown-glow);
    --crest-color: var(--red-3);
    --brightness: 1.12;
    --crop: 40% calc(var(--focal-height) + 1.125rem - 74cqw) / 118% auto;
    --portrait: bottom;
  }

  main {
    --inset-top: max(0.5rem, env(safe-area-inset-top));
    --inset-right: max(0.5rem, env(safe-area-inset-right));
    --inset-left: max(0.5rem, env(safe-area-inset-left));
    --path-glow: color-mix(var(--accent-green) 14%, transparent);
    --trail-glow: color-mix(var(--accent-blue) 14%, transparent);
    --unknown-glow: color-mix(var(--accent-red) 20%, transparent);
    display: grid;
    position: relative;
    grid-template-rows: minmax(0, 1fr) auto;
    block-size: calc(var(--viewport-height) - var(--border-width));
    padding: var(--inset-top) var(--inset-right) max(0.5rem, env(safe-area-inset-bottom)) var(--inset-left);
    overflow: clip;
    gap: 0.5rem;
    background: var(--background);
    touch-action: pinch-zoom;

    &::before {
      position: fixed;
      inset: 0;
      background: radial-gradient(ellipse at 50% 42%, currentColor, transparent 115%);
      content: "";
      color: var(--glow, color-mix(var(--grey-4) 14%, transparent));
      pointer-events: none;
      transition:
        opacity var(--duration-medium) var(--ease-standard),
        color var(--duration-medium) var(--ease-standard);
    }
  }

  .landing {
    grid-template-rows: auto 1fr auto;
    overflow: hidden auto;
    touch-action: auto;

    &::before {
      opacity: 0;
    }
  }

  /* Keep the departing reader over the two incoming rows without moving the footer. */
  .landing .reader {
    z-index: 1;
    position: absolute;
    grid-area: 1 / 1 / 3 / 2;
    inset: 0;
    pointer-events: none;
  }

  .landing:has(.reader) header,
  .landing:has(.reader) :global(.settings) {
    animation: reveal-controls var(--duration-fast) var(--ease-standard);
  }

  @keyframes reveal-controls {
    from {
      opacity: 0;
    }
  }

  header {
    display: grid;
    position: relative;
    justify-items: center;
    padding-block: clamp(0.5rem, 4vh, 2rem) 0.5rem;
  }

  h1,
  .settlement-form {
    inline-size: min(100%, 27rem);
    min-inline-size: 0;
    text-align: center;
  }

  .settlement-name,
  input {
    inline-size: 100%;
    min-block-size: 3rem;
    padding: 0.375rem 0.75rem;
    border: none;
    border-radius: 0;
    border-block-end: var(--border-width) solid var(--control-border);
    font: var(--font-bold) var(--text-xl) var(--font-display);
    text-align: center;
    overflow-wrap: anywhere;
  }

  .settlement-name {
    position: relative;
    &::after {
      position: absolute;
      block-size: var(--border-width);
      inset-block-end: calc(-1 * var(--border-width));
      inset-inline: 0;
      scale: var(--edit-highlight, 0.35) 1;
      background: linear-gradient(to right, transparent, var(--accent), transparent);
      content: "";
      opacity: var(--edit-highlight, 0);
      transition:
        opacity var(--duration-fast) var(--ease-standard),
        scale var(--duration-medium) var(--ease-standard);
    }
  }

  .settlement-name :global(.kd-icon) {
    margin-inline-start: 0.375rem;
    color: var(--edit-color, var(--muted-foreground));
    transition:
      var(--transition-colors),
      rotate var(--duration-fast) var(--ease-standard);
  }

  .settlement-name:focus-visible {
    --edit-color: var(--accent);
    --edit-highlight: 1;
  }

  input {
    background: transparent;
  }

  main :global(.crest) {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    color: var(--track-color);
    font-size: 1.875rem;
    line-height: var(--line-height-none);
    &::before,
    &::after {
      inline-size: 3rem;
      block-size: 0.25rem;
      border-radius: 1rem;
      background: linear-gradient(to right, transparent, var(--rim));
      content: "";
    }
    &::after {
      rotate: 180deg;
    }
  }

  main :global(.description) {
    color: var(--muted-foreground);
    font-size: var(--text-sm);
    text-wrap: balance;
  }

  @media (width < 48rem) and (height < 45rem) {
    header {
      padding-block-start: 0.5rem;
    }
  }
  @media (hover: hover) and (prefers-reduced-motion: no-preference) {
    .settlement-name[aria-disabled="false"]:hover :global(.kd-icon) {
      rotate: -10deg;
    }
  }
  .reader {
    display: grid;
    z-index: 0;
    grid-template-rows: minmax(0, 1fr) auto;
    min-block-size: 0;
    margin-right: calc(-1 * var(--inset-right));
    margin-left: calc(-1 * var(--inset-left));
    margin-block-start: calc(-1 * var(--inset-top));
  }

  .reader :global(.return-event) {
    justify-self: center;
    margin-block-start: 0.25rem;
  }

  footer {
    display: grid;
    position: relative;
    grid-template-columns: minmax(0, 1fr) auto minmax(min-content, 1fr);
    align-items: center;
    gap: 0.25rem;
  }

  .tools {
    display: flex;
    grid-column: 3;
    align-items: center;
    justify-self: end;
    gap: 0.25rem;
  }

  .icon-button {
    display: grid;
    place-items: center;
    min-inline-size: var(--size-control);
    min-block-size: var(--size-control);
    border-radius: var(--radius-control);
    &:disabled {
      opacity: 0.5;
    }
  }

  .tracks :global(.settings),
  .tracks :global(.primary-action) {
    display: flex;
    grid-column: 2;
    align-items: center;
    justify-content: center;
    padding-inline: clamp(0.5rem, 2vw, 1rem);
    gap: 0.375rem;
  }

  .tracks :global(.settings[aria-busy="true"]) {
    color: var(--foreground);
    font-family: Arial, Helvetica, sans-serif;
  }

  .spin {
    inline-size: var(--size-icon-control);
    block-size: var(--size-icon-control);
  }

  .settings-label {
    min-inline-size: 4.875rem;
  }

  .tracks :global(.primary-action) {
    min-inline-size: clamp(7rem, 22vw, 8rem);
  }

  .deck-icon {
    display: grid;
    place-items: center;
    color: var(--track-color, var(--foreground));
    font-size: calc(var(--size-control) * 0.58);
    line-height: 1;
  }

  .i-material-symbols\:playing-cards-outline {
    scale: 1 -1;
  }

  .stock {
    display: grid;
    justify-items: center;
    color: var(--muted-foreground);
    font-size: var(--text-xs);
    line-height: var(--line-height-none);
  }

  .count {
    color: var(--foreground);
    font-size: var(--text-xl);
    font-variant-numeric: tabular-nums;
  }

  .notice {
    display: flex;
    z-index: 1;
    position: absolute;
    align-items: center;
    inline-size: fit-content;
    max-inline-size: calc(100% - 2rem);
    margin-inline: auto;
    inset-block-start: max(1rem, env(safe-area-inset-top));
    inset-inline: 1rem;
    padding: 0.5rem;
    gap: 0.5rem;
    border: var(--border-width) solid var(--control-border);
    border-radius: var(--radius-control);
    background: var(--panel);
  }

  header .notice {
    position: static;
    margin-block-start: 0.5rem;
  }

  @keyframes pulse-glow {
    50% {
      scale: var(--pulse-strength);
      filter: brightness(var(--pulse-strength)) saturate(var(--pulse-strength));
    }
  }

  @media (hover: hover) {
    .landing:has(:global(.deck:enabled:hover))::before {
      opacity: 1;
      @media (prefers-reduced-motion: no-preference) {
        animation: pulse-glow var(--pulse-duration) ease-in-out infinite;
      }
    }
    .landing:has(:global(.deck[data-track="path"]:enabled:hover))::before {
      --pulse-duration: 7s;
      --pulse-strength: 1.1;
      color: var(--path-glow);
    }
    .landing:has(:global(.deck[data-track="trail"]:enabled:hover))::before {
      --pulse-duration: 5s;
      --pulse-strength: 1.2;
      color: var(--trail-glow);
    }
    .landing:has(:global(.deck[data-track="unknown"]:enabled:hover))::before {
      --pulse-duration: 3s;
      --pulse-strength: 1.35;
      color: var(--unknown-glow);
    }
    .settlement-name[aria-disabled="false"]:hover {
      --edit-color: var(--accent);
      --edit-highlight: 1;
    }
    .icon-button:enabled:hover {
      background: var(--card);
    }
  }
</style>
