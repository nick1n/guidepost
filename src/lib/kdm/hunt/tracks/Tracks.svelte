<script lang="ts">
  import { asset } from "$app/paths";
  import { cubicInOut, cubicOut } from "svelte/easing";
  import { on } from "svelte/events";
  import { onDestroy, tick } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import MenuButton from "#lib/app/menu/MenuButton.svelte";
  import { getSiteMenu } from "#lib/app/menu/site-menu.svelte.ts";
  import { DURATION_HOLD, type KdIconName } from "#lib/constants.ts";
  import KdIcon from "#lib/components/KdIcon.svelte";
  import Button from "#lib/components/ui/Button.svelte";
  import HuntSelection from "../HuntSelection.svelte";
  import { swipe, type SwipeDirection } from "#lib/swipe.ts";
  import { defaultSettlementName, type Track, type TracksGame } from "./game.svelte.ts";
  import TrackCard from "./TrackCard.svelte";

  const tracks = [
    {
      id: "path",
      art: asset("kdm/img/deck-path.png"),
      icon: "lantern",
      name: "The Beaten Path",
      description: "Familiar ground. Strangers in the lantern light.",
    },
    {
      id: "trail",
      art: asset("kdm/img/deck-trail.png"),
      icon: "swords",
      name: "The Monster's Trail",
      description: "Follow the quarry. Risk an ambush.",
    },
    {
      id: "unknown",
      art: asset("kdm/img/deck-unknown.png"),
      icon: "eye",
      name: "The Unknown Way",
      description: "Rare treasures await those who survive.",
    },
  ] satisfies { id: Track; art: string; icon: KdIconName; name: string; description: string }[];

  let { game }: { game: TracksGame } = $props();
  const nameId = $props.id();
  const menu = getSiteMenu();
  const selected = $derived(tracks.find((track) => track.id === game.selected));
  const available = $derived(game.ready && !game.busy && !game.error);
  let shuffleRequest = $state<Track>();
  // Preserve pointer capture during a shuffle and keep controls steady behind dialogs.
  const controlsAvailable = $derived(game.ready && (!game.busy || !!game.panel || !!shuffleRequest) && !game.error);
  const linked = $derived(!game.reference && !!game.state?.links.length);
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
    if (!available) return;
    name = game.name;
    editing = true;
  }

  async function closeName(save = false, restoreFocus = true) {
    if (!editing) return;
    editing = false;
    if (save && available && name.trim() !== game.name) game.rename(name.trim());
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
    game.settings();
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

  let press: PointerEvent | undefined;
  let dragging = $state<Track>();
  let holdTimer: Timeout;
  const shuffling = $derived(available && shuffleRequest);
  let stroke: PointerEvent | undefined;
  let direction = 0;
  let reversals = 0;
  let horizontal = true;
  let suppressClick = false;

  function preserveScroll(decks: HTMLElement) {
    // Let vertical swipes scroll until a hold or horizontal drag takes over.
    return on(
      decks,
      "touchmove",
      (event) => {
        if ((dragging || shuffleRequest) && event.touches.length === 1 && event.cancelable) event.preventDefault();
      },
      { passive: false },
    );
  }

  function startShuffle(track: Track) {
    clearTimeout(holdTimer);
    suppressClick = true;
    if (available && game.refill(track)) shuffleRequest = track;
  }

  function pressDeck(event: PointerEvent & { currentTarget: HTMLButtonElement }, track: Track) {
    if (!available || event.currentTarget.disabled || !event.isPrimary || event.button !== 0 || press || deckKey) return;
    suppressClick = false;
    press = event;
    stroke = event;
    direction = reversals = 0;
    event.currentTarget.style.removeProperty("--pull");
    event.currentTarget.setPointerCapture(event.pointerId);
    holdTimer = setTimeout(() => startShuffle(track), DURATION_HOLD);
  }

  function shook(event: PointerEvent) {
    if (!stroke) return false;
    const dx = event.clientX - stroke.clientX;
    const dy = event.clientY - stroke.clientY;
    if (!direction) horizontal = Math.abs(dx) >= Math.abs(dy);
    const distance = horizontal ? dx : dy;
    if (Math.abs(distance) < 18) return false;
    if (event.timeStamp - stroke.timeStamp > 300) reversals = 0;
    else if (direction && Math.sign(distance) !== direction) reversals++;
    direction = Math.sign(distance);
    stroke = event;
    return reversals >= 2;
  }

  function dragDeck(event: PointerEvent & { currentTarget: HTMLButtonElement }, track: Track) {
    if (press?.pointerId !== event.pointerId) return;
    const x = event.clientX - press.clientX;
    const y = event.clientY - press.clientY;
    const distance = Math.hypot(x, y);
    if (!dragging && !shuffleRequest) {
      if (distance < 6 || (event.pointerType === "touch" && Math.abs(y) > Math.abs(x))) return;
      dragging = track;
      suppressClick = true;
      clearTimeout(holdTimer);
    }
    if (!shuffleRequest && shook(event)) startShuffle(track);
    const pull = 24 / (80 + distance);
    event.currentTarget.style.setProperty("--pull", `${x * pull}px ${y * pull}px`);
  }

  function releaseDeck(event?: PointerEvent) {
    if (!press || (event && event.pointerId !== press.pointerId)) return;
    clearTimeout(holdTimer);
    if (shuffling && event?.currentTarget instanceof HTMLButtonElement && !prefersReducedMotion.current) {
      const button = event.currentTarget;
      for (const pseudoElement of ["::before", "::after"]) {
        const { transform } = getComputedStyle(button, pseudoElement);
        button.animate([{ transform }, { transform: "none" }], { pseudoElement, duration: 160, easing: "ease-out" });
      }
    }
    press = undefined;
    dragging = undefined;
    stroke = undefined;
    shuffleRequest = undefined;
  }

  let deckKey: { key: string; track: Track; timer?: Timeout } | undefined;

  function canUseDeckKey(track: Track) {
    return (
      available &&
      !press &&
      !menu.open &&
      !game.panel &&
      !document.querySelector("dialog[open]") &&
      (!game.pending || game.selected === track) &&
      !document.activeElement?.closest("input, textarea, select, [contenteditable]")
    );
  }

  function releaseDeckKey() {
    if (!deckKey) return;
    clearTimeout(deckKey.timer);
    if (!deckKey.timer) shuffleRequest = undefined;
    deckKey = undefined;
  }

  function onkeyup(event: KeyboardEvent) {
    if (event.key !== deckKey?.key) return;
    const { track, timer } = deckKey;
    releaseDeckKey();
    if (!timer || !canUseDeckKey(track)) return;
    const button = document.querySelector<HTMLButtonElement>(`.tracks .deck[data-track="${track}"]`);
    if (button && !button.disabled) button.click();
    else if (!game.landing) game.select(track);
  }

  function onblur() {
    releaseDeck();
    releaseDeckKey();
  }

  onDestroy(onblur);

  function selectTrack(track: Track, event: MouseEvent & { currentTarget: HTMLButtonElement }) {
    if (!available || (suppressClick && event.detail !== 0)) return;
    origin = event.currentTarget.getBoundingClientRect();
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

  function discard(_node: Element) {
    return {
      duration: prefersReducedMotion.current ? 0 : 400,
      easing: cubicOut,
      css: (t: number, u: number) => `translate: ${u * 150}%; rotate: ${u * 15}deg; opacity: ${t}`,
    };
  }

  function flip() {
    if (!game.card || !available) return;
    if (game.face !== "front") game.setFace("front");
    else game.setFace(game.card.reverse ? "reverse" : "back");
  }

  function primaryAction() {
    if (!available) return;
    if (game.reference) game.returnToDeck();
    else if (game.pending) game.resolve();
    else if (selected) game.draw();
  }

  function swipeReader(direction: SwipeDirection) {
    if (game.landing || menu.open || game.panel || document.querySelector("dialog[open]")) return;
    if (direction === "up") goHome();
    else flip();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "Escape" && editing && !menu.open) {
      event.preventDefault();
      void closeName();
      return;
    }
    if (
      menu.open ||
      game.panel ||
      event.defaultPrevented ||
      event.repeat ||
      event.altKey ||
      event.metaKey ||
      event.isComposing ||
      document.querySelector("dialog[open]") ||
      (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]"))
    )
      return;

    if (event.ctrlKey) {
      if (event.shiftKey || event.key.toLowerCase() !== "z" || !available || !game.canUndo) return;
      event.preventDefault();
      game.undo();
      return;
    }

    if (/^[1-3]$/.test(event.key)) {
      const track = tracks[Number(event.key) - 1].id;
      if (deckKey || !canUseDeckKey(track)) return;
      event.preventDefault();
      const key = event.key;
      const timer = setTimeout(() => {
        if (deckKey?.key !== key) return;
        deckKey.timer = undefined;
        if (canUseDeckKey(track) && game.refill(track)) shuffleRequest = track;
      }, DURATION_HOLD);
      deckKey = { key, track, timer };
      return;
    }

    if (event.key === "/" || event.key === "?") {
      if (!available) return;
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
        flip();
        break;
      case "d":
      case "r":
        if (!available || game.reference || (!selected && !game.pending)) return;
        event.preventDefault();
        primaryAction();
        break;
    }
  }
</script>

<svelte:window {onkeydown} {onkeyup} {onblur} />

<main
  class={["tracks", game.landing && "landing"]}
  data-track={selected?.id}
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
            aria-disabled={!controlsAvailable}
            onclick={editName}
          >
            {game.name}
            <KdIcon i="edit" />
          </button>
        </h1>
      {/if}
    </header>
    <div class="decks" {@attach restoreSelection} {@attach preserveScroll}>
      {#each tracks as track, index (track.id)}
        {@const remaining = game.ready ? game.counts[track.id] : "–"}
        {@const discarded = game.discarded[track.id]}
        <button
          type="button"
          class={["deck", dragging === track.id && "dragging", shuffling === track.id && "shuffling"]}
          data-track={track.id}
          aria-keyshortcuts={String(index + 1)}
          data-swipe-ignore
          disabled={!controlsAvailable || (game.pending && selected?.id !== track.id)}
          onpointerdown={(event) => pressDeck(event, track.id)}
          onpointermove={(event) => dragDeck(event, track.id)}
          onlostpointercapture={releaseDeck}
          onpointerup={releaseDeck}
          onpointercancel={releaseDeck}
          onclick={(event) => selectTrack(track.id, event)}
        >
          <span class="face">
            <span class="art full-width" aria-hidden="true" style:--art={`url("${track.art}")`}></span>
            <span class="crest"><KdIcon i={track.icon} /></span>
            <strong>{track.name}</strong>
            <span class="description">{track.description}</span>
            <span class="deck-status">
              {#if game.pending && selected?.id === track.id}
                <span class="resolve-prompt">
                  <span class="control-icon i-material-symbols:warning-outline" aria-hidden="true"></span>
                  Resolve current event
                </span>
              {:else}
                <span class="remaining"><b>{remaining}</b> <span>{remaining === 1 ? "card" : "cards"}</span> left</span>
              {/if}
              {#if discarded > 0}
                <span class="discarded"><b>{discarded}</b> discarded</span>
              {/if}
            </span>
          </span>
        </button>
      {/each}
    </div>
  {:else}
    <h1 class="visually-hidden">Tracks of Death</h1>
    <div class="reader" in:openReader out:closeReader>
      <div class="stage">
        {#if game.ready && game.card}
          {#key game.card.image}
            <div class="drawn" out:discard>
              <TrackCard card={game.card} face={game.face} faceDown={game.faceDown} onflip={flip} />
            </div>
          {/key}
        {:else if game.ready && selected && !game.reference}
          <div class="deck-summary">
            <span class="crest"><KdIcon i={selected.icon} /></span>
            <strong>{selected.name}</strong>
            <span class="description">{game.counts[selected.id]} {game.counts[selected.id] === 1 ? "card" : "cards"} left</span>
          </div>
        {/if}
      </div>
      {#if linked}
        <Button class="return-event" disabled={!controlsAvailable || game.pending} onclick={() => available && game.back()}>
          Back to previous event
        </Button>
      {/if}
    </div>
  {/if}

  {#if game.error}
    <div class="notice" role="alert">
      <span>{game.error}</span>
      <Button onclick={() => game.retry()} disabled={game.busy}>Retry</Button>
    </div>
  {:else if !game.ready}
    <p class="notice" role="status">Loading settlement…</p>
  {/if}

  <footer>
    {#if game.landing}
      <HuntSelection
        label="Card index"
        action="Browse hunt events"
        aria-label="Card index"
        title="Card index (/)"
        aria-keyshortcuts="/"
        disabled={!controlsAvailable}
        onclick={() => available && (game.panel = "Card index")}
      >
        <span class="control-icon i-material-symbols:search" aria-hidden="true"></span>
      </HuntSelection>
      <Button class="settings" onclick={openSettings} disabled={!game.ready}>
        <span class="control-icon i-material-symbols:settings-outline" aria-hidden="true"></span>
        Settings
      </Button>
    {:else}
      <HuntSelection
        aria-label={selected ? `Select deck, ${selected.name}, ${game.counts[selected.id]} remaining` : "Select deck"}
        title="Select deck (Up/Down arrows)"
        label={selected?.name ?? "Tracks of Death"}
        action="Select deck"
        onclick={goHome}
        disabled={!game.ready || (game.busy && !game.panel)}
      >
        <span class="deck-icon"><KdIcon i="deck-lantern" /></span>
        {#if selected}
          <span class="stock" aria-hidden="true"><b class="count">{game.counts[selected.id]}</b>left</span>
        {/if}
      </HuntSelection>
      <Button
        class="primary-action"
        data-tracks-primary
        {@attach focusReader(available)}
        aria-keyshortcuts={game.reference ? undefined : "D R"}
        aria-label={!game.pending && !game.reference && selected ? `Draw from ${selected.name}` : undefined}
        disabled={!controlsAvailable || (!selected && !game.reference && !game.pending)}
        onclick={primaryAction}
      >
        {#if game.reference}
          {game.fromIndex ? "Card index" : "Return to deck"}
        {:else if game.pending}
          Resolve
        {:else}
          Draw
          <span class="control-icon i-material-symbols:playing-cards-outline" aria-hidden="true"></span>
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
          disabled={!controlsAvailable || !game.canUndo}
          onclick={() => available && game.undo()}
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
  [data-track="path"] {
    --track-color: var(--accent-green);
    --glow: var(--path-glow);
    --crest-color: var(--green-2);
    --brightness: 1.45;
    --crop: center calc(var(--focal-height) - 60cqw) / cover;
    --portrait: 74%;
  }
  [data-track="trail"] {
    --track-color: var(--accent-blue);
    --glow: var(--trail-glow);
    --crest-color: var(--blue-2);
    --brightness: 0.72;
    --crop: center calc(var(--focal-height) - 17cqw) / cover;
    --portrait: top;
  }
  [data-track="unknown"] {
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
      opacity: 1;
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
    padding-block: clamp(0.5rem, 4vh, 2.5rem) 0.5rem;
  }

  h1,
  .settlement-form {
    inline-size: min(100%, 36rem);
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
    color: var(--foreground);
  }

  .decks {
    display: grid;
    place-self: center;
    inline-size: min(100%, 27.25rem);
    padding: 0.375rem 0.5rem 1rem;
    gap: 1.25rem;
  }

  .deck {
    --rim: color-mix(in oklab, var(--crest-color) 38%, var(--grey-8));
    --focal-height: 2.625rem;
    --lift-transition: calc(2 * var(--duration-fast)) var(--ease-standard);
    display: flex;
    position: relative;
    border-radius: var(--radius-card);
    box-shadow: 0 13px 14px transparent;
    isolation: isolate;
    text-align: center;
    touch-action: pan-y pinch-zoom;
    user-select: none;
    -webkit-touch-callout: none;
    transition:
      translate var(--lift-transition),
      box-shadow var(--lift-transition);

    &::before,
    &::after {
      z-index: -1;
      position: absolute;
      inset: 0;
      transform-origin: 50% 85%;
      border: 1px solid var(--rim);
      border-radius: inherit;
      background: var(--background);
      content: "";
      pointer-events: none;
      transition: rotate var(--lift-transition);
    }
    &::before {
      rotate: var(--spread, 0deg);
    }
    &::after {
      rotate: calc(-1 * var(--spread, 0deg));
    }
    &:is(:focus-visible, :enabled:active) {
      --face-border: var(--crest-color);
    }
    &:disabled {
      opacity: 0.6;
    }
  }

  .face {
    display: flex;
    position: relative;
    flex: 1;
    flex-direction: column;
    align-items: center;
    padding-block: clamp(4rem, 46vw - 6.75rem, 5.25rem) 0.75rem;
    overflow: hidden;
    border: var(--border-width) solid var(--face-border, var(--rim));
    border-radius: inherit;
    background: color-mix(in oklab, var(--crest-color) 4%, var(--background));
    isolation: isolate;
    text-shadow: 0 1px 4px #000;
    transition: var(--transition-colors);
  }

  .art {
    container-type: inline-size;
    z-index: -1;
    position: absolute;
    inset: 0;
    mask-image: linear-gradient(black 25%, #0004 54%, #0002 70%, #0001);

    &::before,
    &::after {
      position: absolute;
      inset: 0;
      content: "";
    }
    &::before {
      background: var(--art) var(--crop) no-repeat;
      filter: brightness(var(--brightness)) saturate(0.75);
      transition: scale var(--duration-fast) var(--ease-standard);
    }
    &::after {
      background: radial-gradient(ellipse 75% 90% at 50% 35%, transparent 30%, #090908aa), color-mix(var(--crest-color) 10%, transparent);
    }
  }

  @media (width < 48rem) {
    [data-track="path"] .art::before {
      mask-image: linear-gradient(black 65%, transparent calc(var(--focal-height) + 40cqw));
    }
  }

  .crest {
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

  .deck .crest {
    justify-content: center;
    inline-size: 75%;
    color: var(--crest-color);
    &::before,
    &::after {
      inline-size: 36%;
    }
  }

  .deck[data-track="trail"] :global(.kd-icon) {
    scale: 0.82;
  }

  .deck strong {
    margin-block: 0.125rem 0.25rem;
    font: var(--font-bold) 1.375rem/var(--line-height-snug) var(--font-display);
  }

  .description {
    color: var(--muted-foreground);
    font-size: var(--text-sm);
    text-wrap: balance;
  }

  .deck .description {
    padding-inline: 0.75rem;
    color: var(--grey-1);
    font-size: var(--text-md);
    line-height: var(--line-height-snug);
  }

  .deck-status {
    color: var(--grey-1);
    font-size: var(--text-sm);
    line-height: var(--line-height-snug);
    font-variant-numeric: tabular-nums;
    & > span {
      position: absolute;
      inset-block-start: 0.5rem;
      inset-inline-start: 0.5rem;
      padding: 0.25rem 0.5rem;
      border-radius: var(--radius-control);
      background: #0b0b0bd9;
    }
    & .discarded {
      color: var(--grey-2);
      @media (width < 48rem) {
        inset-inline: auto 0.5rem;
      }
    }
    & b {
      font-size: 1rem;
    }
  }

  .remaining b {
    color: var(--crest-color);
  }

  .remaining span {
    display: none;
  }

  .resolve-prompt {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    color: var(--foreground);
    font-weight: var(--font-bold);
  }

  @media (width < 48rem) and (height < 45rem) {
    header {
      padding-block-start: 0.5rem;
    }
    .decks {
      gap: 1rem;
    }
    .face {
      --focal-height: 2rem;
      padding-block: 3rem 0.625rem;
    }
  }

  @media (min-width: 48rem) {
    .decks {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      inline-size: min(100%, 63rem);
      gap: clamp(1rem, 2vw, 1.5rem);
    }
    .face {
      padding-block: 0 1.125rem;
      text-shadow: none;
    }
    .art {
      position: relative;
      aspect-ratio: 1.19;
      overflow: hidden;
      mask-image: linear-gradient(black var(--fade, 52%), transparent);
      &::before {
        background: var(--art) center var(--portrait) / cover no-repeat;
      }
    }
    [data-track="unknown"] .art {
      --fade: 81%;
    }
    .deck .crest {
      margin-block-start: -0.25rem;
      font-size: 2.375rem;
    }
    .deck strong {
      margin-block: 0.5rem 0.375rem;
      font-size: clamp(1.375rem, 3vw, 1.75rem);
    }
    .deck .description {
      max-inline-size: 27ch;
      margin-block-end: 1.125rem;
      color: var(--grey-2);
      line-height: 1.5;
    }
    .deck-status {
      display: flex;
      align-items: baseline;
      margin-block-start: auto;
      color: var(--grey-2);
      font-size: var(--text-md);
      & .remaining,
      & .resolve-prompt,
      & .remaining + .discarded {
        position: static;
        padding: 0;
        background: transparent;
      }
      & .remaining + .discarded {
        margin-inline-start: 0.75rem;
        padding-inline-start: 0.75rem;
        border-radius: 0;
        border-inline-start: 1px solid var(--rim);
      }
      & .remaining span {
        display: inline;
      }
      & b {
        font-size: 1.125rem;
      }
    }
  }

  @media (hover: hover) and (prefers-reduced-motion: no-preference) {
    .settlement-name[aria-disabled="false"]:hover :global(.kd-icon) {
      rotate: -10deg;
    }
    .deck:enabled:hover {
      --spread: 2deg;
      translate: 0 -3px;
    }
    .deck:enabled:hover .art::before {
      scale: 1.035;
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .deck {
      transition-duration: 160ms;
    }

    .deck:enabled:active {
      translate: 0 3px;
    }

    .deck:is(.dragging, .shuffling):enabled {
      z-index: 1;
      translate: var(--pull, 0 0);
      box-shadow: 0 14px 22px #0008;
      cursor: grabbing;
      transition-duration: 70ms;
    }

    .deck.shuffling:enabled {
      &::before,
      &::after {
        animation: shuffle 720ms ease-in-out infinite;
      }
      &::after {
        animation-delay: -80ms;
        animation-direction: reverse;
      }
    }
  }

  @keyframes shuffle {
    25% {
      transform: translate(-9%, -2%) rotate(-5deg);
    }
    50% {
      transform: translate(0%, 2%) rotate(0deg);
    }
    75% {
      transform: translate(9%, -2%) rotate(5deg);
    }
  }

  .stage {
    container-type: size;
    display: grid;
    place-items: center;
    min-block-size: 0;
  }

  .drawn {
    display: grid;
    grid-area: 1 / 1;
    place-items: center;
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

  .tracks :global(.primary-action) {
    min-inline-size: clamp(5.125rem, 22vw, 8rem);
  }

  .deck-icon {
    display: grid;
    place-items: center;
    color: var(--track-color, var(--foreground));
    font-size: calc(var(--size-control) * 0.58);
    line-height: 1;
  }

  .deck-summary {
    display: grid;
    justify-items: center;
    gap: 0.5rem;
    text-align: center;

    & .crest {
      --rim: var(--track-color);
      font-size: clamp(2rem, 10cqh, 4rem);
    }
    & strong {
      font: var(--font-bold) clamp(1.5rem, 7cqw, 2rem) var(--font-display);
    }
  }

  :global(.primary-action) .control-icon {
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

  @media (hover: hover) {
    .landing:has(.deck:enabled:hover)::before {
      opacity: 1;
    }
    .landing:has(.deck[data-track="path"]:enabled:hover)::before {
      color: var(--path-glow);
    }
    .landing:has(.deck[data-track="trail"]:enabled:hover)::before {
      color: var(--trail-glow);
    }
    .landing:has(.deck[data-track="unknown"]:enabled:hover)::before {
      color: var(--unknown-glow);
    }
    .settlement-name[aria-disabled="false"]:hover {
      --edit-color: var(--accent);
      --edit-highlight: 1;
    }
    .deck:enabled:hover {
      --face-border: var(--crest-color);
      box-shadow: 0 13px 14px #0006;
    }
    .icon-button:enabled:hover {
      background: var(--card);
    }
  }
</style>
