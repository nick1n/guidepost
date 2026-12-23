<script module lang="ts">
  import { asset } from "$app/paths";
  import { DURATION_HOLD, type KdIconName } from "#lib/constants.ts";
  import type { Track, TracksGame } from "../game.svelte.ts";
  import { names } from "../cards.ts";

  export const tracks = [
    {
      id: "path",
      art: asset("kdm/img/deck-path.png"),
      icon: "lantern",
      name: names.path,
      description: "Familiar ground. Strangers in the lantern light.",
    },
    {
      id: "trail",
      art: asset("kdm/img/deck-trail.png"),
      icon: "swords",
      name: names.trail,
      description: "Follow the quarry. Risk an ambush.",
    },
    {
      id: "unknown",
      art: asset("kdm/img/deck-unknown.png"),
      icon: "eye",
      name: names.unknown,
      description: "Rare treasures await those who survive.",
    },
  ] satisfies { id: Track; art: string; icon: KdIconName; name: string; description: string }[];
</script>

<script lang="ts">
  import { onDestroy } from "svelte";
  import { on } from "svelte/events";
  import { prefersReducedMotion } from "svelte/motion";
  import { getSiteMenu } from "#lib/app/menu/site-menu.svelte.ts";
  import KdIcon from "#lib/components/KdIcon.svelte";

  interface Props {
    game: TracksGame;
    available: boolean;
    controlsAvailable: boolean;
    shuffleRequest?: Track;
    onselect: (track: Track, rect: DOMRect) => void;
    restoreSelection: (node: HTMLElement) => void | (() => void);
  }

  let { game, available, controlsAvailable, shuffleRequest = $bindable(), onselect, restoreSelection }: Props = $props();
  const menu = getSiteMenu();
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

    onselect(track, event.currentTarget.getBoundingClientRect());
  }
  export function pressKey(event: KeyboardEvent) {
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
  }
</script>

<svelte:window {onkeyup} {onblur} />
{#if game.landing}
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
        disabled={!controlsAvailable || (game.pending && game.selected !== track.id)}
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
            {#if game.pending && game.selected === track.id}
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
{/if}

<style>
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
