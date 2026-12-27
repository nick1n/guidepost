<script lang="ts">
  import { isPrimaryPointer } from "#lib/browser.ts";
  import { asset } from "$app/paths";
  import type { AssetPath } from "$app/types";
  import { onDestroy } from "svelte";
  import { on } from "svelte/events";
  import { prefersReducedMotion } from "svelte/motion";
  import { DURATION_HOLD } from "#lib/constants.ts";
  import { pluralize } from "#lib/helpers.ts";
  import { tracks, decks, type Track } from "../cards.ts";
  import type { TrackControls } from "./controls.svelte.ts";
  import RippleLayer from "#lib/components/gestures/RippleLayer.svelte";
  import KdIcon from "#lib/components/KdIcon.svelte";

  interface Props {
    controls: TrackControls;
    onselect: (track: Track, rect: DOMRect) => void;
    restoreSelection: (node: HTMLElement) => void | (() => void);
  }

  let { controls, onselect, restoreSelection }: Props = $props();
  const game = $derived(controls.game);
  const buttons = $state<Partial<Record<Track, HTMLButtonElement>>>({});
  const ripples = $state<Partial<Record<Track, RippleLayer>>>({});
  let press: { event: PointerEvent; ripple: RippleLayer } | undefined;
  let dragging = $state<Track>();
  let holdTimer: Timeout;
  const shuffling = $derived(controls.available && controls.shuffleRequest);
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
        if ((dragging || controls.shuffleRequest) && event.touches.length === 1 && event.cancelable) event.preventDefault();
      },
      { passive: false },
    );
  }

  function startShuffle(track: Track) {
    clearTimeout(holdTimer);
    suppressClick = true;
    if (controls.available && game.refill(track)) controls.shuffleRequest = track;
  }

  function pressDeck(event: PointerEvent & { currentTarget: HTMLButtonElement }, track: Track) {
    if (!controls.available || event.currentTarget.disabled || !isPrimaryPointer(event) || press || deckKey) return;
    suppressClick = false;
    const ripple = ripples[track]!;
    ripple.show(event.currentTarget, { x: event.clientX, y: event.clientY });
    press = { event, ripple };
    stroke = event;
    direction = reversals = 0;
    event.currentTarget.style.removeProperty("--pull");
    event.currentTarget.setPointerCapture(event.pointerId);
    holdTimer = setTimeout(() => {
      ripple.complete();
      startShuffle(track);
    }, DURATION_HOLD);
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
    if (press?.event.pointerId !== event.pointerId) return;
    const x = event.clientX - press.event.clientX;
    const y = event.clientY - press.event.clientY;
    const distance = Math.hypot(x, y);
    if (!dragging && !controls.shuffleRequest) {
      if (distance < 6 || (event.pointerType === "touch" && Math.abs(y) > Math.abs(x))) return;
      dragging = track;
      press.ripple.fade();
      suppressClick = true;
      clearTimeout(holdTimer);
    }
    if (!controls.shuffleRequest && shook(event)) startShuffle(track);
    const pull = 24 / (80 + distance);
    event.currentTarget.style.setProperty("--pull", `${x * pull}px ${y * pull}px`);
  }

  function releaseDeck(event?: PointerEvent) {
    if (!press || (event && event.pointerId !== press.event.pointerId)) return;
    clearTimeout(holdTimer);
    if (shuffling && event?.currentTarget instanceof HTMLButtonElement && !prefersReducedMotion.current) {
      const button = event.currentTarget;
      for (const pseudoElement of ["::before", "::after"]) {
        const { transform } = getComputedStyle(button, pseudoElement);
        button.animate([{ transform }, { transform: "none" }], { pseudoElement, duration: 160, easing: "ease-out" });
      }
    }
    press.ripple.fade();
    press = undefined;
    dragging = undefined;
    stroke = undefined;
    controls.shuffleRequest = undefined;
  }

  let deckKey: { code: string; track: Track; timer?: Timeout } | undefined;

  function canUseDeckKey(track: Track, event?: KeyboardEvent) {
    return controls.available && !press && controls.canUseShortcut(event) && (!game.pending || game.selected === track);
  }

  function releaseDeckKey() {
    if (!deckKey) return;
    ripples[deckKey.track]?.fade();
    clearTimeout(deckKey.timer);
    if (!deckKey.timer) controls.shuffleRequest = undefined;
    deckKey = undefined;
  }

  function onkeyup(event: KeyboardEvent) {
    // Shift can change the reported character between press and release.
    if ((event.code || event.key) !== deckKey?.code) return;
    const { track, timer } = deckKey;
    releaseDeckKey();
    if (!timer || !canUseDeckKey(track)) return;
    if (game.landing) selectTrack(track);
    else game.select(track);
  }

  function onblur() {
    releaseDeck();
    releaseDeckKey();
  }

  onDestroy(onblur);

  function selectTrack(track: Track, event?: MouseEvent) {
    const button = buttons[track];
    if (!button || button.disabled || !controls.available || (suppressClick && event?.detail)) return;
    onselect(track, button.getBoundingClientRect());
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.ctrlKey || !/^[1-9]$/.test(event.key) || deckKey) return;
    const track = tracks[Number(event.key) - 1];
    if (!track || !canUseDeckKey(track, event)) return;
    event.preventDefault();
    const code = event.code || event.key;
    if (game.landing && buttons[track]) ripples[track]?.show(buttons[track]);
    const timer = setTimeout(() => {
      if (deckKey?.code !== code) return;
      deckKey.timer = undefined;
      ripples[track]?.complete();
      if (canUseDeckKey(track) && game.refill(track)) controls.shuffleRequest = track;
    }, DURATION_HOLD);
    deckKey = { code, track, timer };
  }
</script>

<svelte:window {onkeydown} {onkeyup} {onblur} />
{#if game.landing}
  <div class="decks" {@attach restoreSelection} {@attach preserveScroll}>
    {#each tracks as track, index (track)}
      {const display = decks[track]}
      {const remaining = $derived(game.counts[track])}
      {const discarded = $derived(game.discarded[track])}
      <button
        type="button"
        class={["deck", dragging === track && "dragging", shuffling === track && "shuffling"]}
        bind:this={buttons[track]}
        data-track={track}
        aria-keyshortcuts={String(index + 1)}
        data-swipe-ignore
        disabled={!controls.enabled || (game.pending && game.selected !== track)}
        onpointerdown={(event) => pressDeck(event, track)}
        onpointermove={(event) => dragDeck(event, track)}
        onlostpointercapture={releaseDeck}
        onpointerup={releaseDeck}
        onpointercancel={releaseDeck}
        onclick={(event) => selectTrack(track, event)}
      >
        <span class="face">
          <span class="art full-width" aria-hidden="true" style:--art={`url("${asset(display.art as AssetPath)}")`}></span>
          <span class="crest"><KdIcon i={display.icon} /></span>
          <strong>{display.name}</strong>
          <span class="description">{display.description}</span>
          <span class="deck-status">
            {#if game.pending && game.selected === track}
              <span class="resolve-prompt">
                <span class="control-icon i-material-symbols:warning-outline" aria-hidden="true"></span>
                Resolve current event
              </span>
            {:else}
              <span class="remaining"><b>{game.ready ? remaining : "–"}</b> <span>{pluralize(remaining, "card")}</span> left</span>
            {/if}
            {#if discarded > 0}
              <span class="discarded"><b>{discarded}</b> discarded</span>
            {/if}
          </span>
        </span>
        <RippleLayer bind:this={ripples[track]} hold />
      </button>
    {/each}
  </div>
{/if}

<style>
  .decks {
    display: grid;
    place-self: center;
    inline-size: min(100%, 27rem);
    gap: 1rem;
  }

  .deck {
    --ripple-color: var(--crest-color);
    --rim: color-mix(in oklch, var(--crest-color) 38%, var(--grey-8));
    --focal-height: 2.625rem;
    --lift-transition: calc(2 * var(--duration-fast)) var(--ease-standard);
    display: flex;
    position: relative;
    border-radius: var(--radius-card);
    background: var(--rim);
    box-shadow: 0 13px 14px transparent;
    isolation: isolate;
    text-align: center;
    touch-action: pan-y pinch-zoom;
    -webkit-touch-callout: none;
    transition:
      translate var(--lift-transition),
      box-shadow var(--lift-transition);

    &::before,
    &::after {
      z-index: -1;
      position: absolute;
      inset: 1px;
      transform-origin: 50% 85%;
      border: 1px solid var(--hunt-event-border);
      border-radius: inherit;
      background: var(--hunt-event-background);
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
    background: color-mix(in oklch, var(--crest-color) 4%, var(--background));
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
      inset-inline: auto 0.5rem;
      color: var(--grey-2);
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

  @media (hover: hover) {
    .deck:enabled:hover {
      --face-border: var(--crest-color);
      box-shadow: 0 13px 14px #0006;
    }
  }
</style>
