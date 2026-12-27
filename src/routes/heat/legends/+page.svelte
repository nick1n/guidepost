<script lang="ts">
  import { asset } from "$app/paths";
  import { shuffle } from "#lib/helpers.ts";
  import { onDestroy } from "svelte";

  // Helmet colors in speed order, from 10 to 19 on each card.
  const deck = [
    ["pink", "yellow", "orange", "red", "gray", "green", "black", "purple", "blue", "white"],
    ["green", "red", "pink", "gray", "blue", "yellow", "purple", "black", "white", "orange"],
    ["blue", "purple", "yellow", "green", "red", "pink", "white", "orange", "gray", "black"],
    ["gray", "black", "red", "pink", "green", "orange", "yellow", "white", "purple", "blue"],
    ["black", "green", "white", "orange", "pink", "blue", "red", "gray", "yellow", "purple"],
    ["purple", "pink", "green", "yellow", "orange", "white", "blue", "red", "black", "gray"],
    ["red", "orange", "gray", "black", "white", "purple", "green", "blue", "pink", "yellow"],
    ["orange", "white", "blue", "purple", "black", "red", "gray", "yellow", "green", "pink"],
    ["white", "gray", "purple", "blue", "yellow", "black", "orange", "pink", "red", "green"],
    ["yellow", "blue", "black", "white", "purple", "gray", "pink", "green", "orange", "red"],
  ].map((helmets, index, cards) => ({
    offset: `${(index / (cards.length - 1)) * 100}% 50%`,
    alt: helmets.map((color, i) => `${color} ${i + 10}, diamond ${Math.floor((i + 1) / 3)}`).join(". "),
  }));

  let position = $state(0);
  const atStart = $derived(position === 0);
  const current = $derived(deck[position - 1]);
  let elapsedSeconds = $state(0);
  const minutes = $derived(Math.floor(elapsedSeconds / 60));
  let timer: number | undefined;

  function move(step: -1 | 1) {
    position = (position + step) % (deck.length + 1);
    clearInterval(timer);
    elapsedSeconds = 0;
    if (atStart) return;
    const start = performance.now();
    timer = window.setInterval(() => {
      elapsedSeconds = Math.floor((performance.now() - start) / 1000);
    }, 1000);
  }

  onDestroy(() => clearInterval(timer));
</script>

<svelte:head>
  <title>Heat: Pedal to the Metal Legends | Guidepost</title>
</svelte:head>

<main aria-label="Heat: Pedal to the Metal Legends">
  {#if atStart}
    <p class="outlined">Tap on screen to shuffle<br />or draw top card</p>
  {/if}
  <img src={asset("heat/legends/cards.webp")} alt={current?.alt ?? ""} hidden={atStart} style:object-position={current?.offset} />
  <div class="visually-hidden" role="status">
    {#if !atStart}Card {position} of {deck.length}{/if}
  </div>
  <div
    class="timer"
    role="timer"
    aria-label="Time on this card"
    style:inline-size={`${(position / deck.length) * 100}%`}
    aria-hidden={atStart}
  >
    {minutes ? `${minutes}m ` : ""}{elapsedSeconds % 60}s
  </div>
  <div class={["controls", atStart && "start"]}>
    <button type="button" onclick={() => (atStart ? shuffle(deck) : move(-1))}>
      <span class="outlined">{atStart ? "Shuffle" : "Prev"}</span>
    </button>
    <button type="button" onclick={() => move(1)}>
      <span class="outlined">{position === deck.length ? "End" : "Draw"}</span>
    </button>
  </div>
</main>

<style>
  main {
    --heat-ink: #1f2937;

    display: grid;
    /* Keep the play surface and its overlays below the fixed Guidepost menu. */
    position: fixed;
    grid-template-rows: minmax(0, 1fr);
    inline-size: 100svmax;
    block-size: 100svmin;
    inset-block-start: 0;
    inset-inline-start: 0;
    overflow: hidden;
    background: #f1f5f9;
    color: var(--heat-ink);
    font:
      700 8.25vmin / 1 ui-sans-serif,
      system-ui,
      sans-serif;
    text-align: center;
  }

  @media (orientation: portrait) {
    main {
      transform: translateY(100svh) rotate(-90deg);
      transform-origin: top left;
    }
  }

  img {
    place-self: center;
    /* Show one frame of the horizontal sheet, including when the board rotates. */
    aspect-ratio: 1522 / 945;
    inline-size: min(1522px, 100svmax, 100svmin * 1522 / 945);
    object-fit: cover;
  }

  .timer {
    position: absolute;
    inset-block-start: 0;
    inset-inline-start: 0;
    overflow: hidden;
    background: #818cf8;
    color: var(--contrast-foreground);
    font-size: 2.75vmin;
    line-height: 1.4;
    white-space: nowrap;
  }

  .controls {
    display: grid;
    position: absolute;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    inset: 0;
  }

  button {
    touch-action: manipulation;

    &:focus-visible {
      outline: 0.125rem solid var(--heat-ink);
      outline-offset: -0.25rem;
    }

    & .outlined {
      opacity: 0.1;
    }

    &:is(:active, :focus-visible) .outlined {
      opacity: 0.9;
      transition-duration: 0s;
    }
  }

  .start .outlined {
    opacity: 0.5;
  }

  .outlined {
    text-shadow:
      -2px -2px white,
      0 -2px white,
      0 2px white,
      2px -2px white,
      -2px 2px white,
      2px 0 white,
      -2px 0 white,
      2px 2px white;
  }

  @media (prefers-reduced-motion: no-preference) {
    .timer {
      transition: inline-size 500ms cubic-bezier(0.4, 0, 0.2, 1);
    }

    button .outlined {
      transition: opacity 300ms cubic-bezier(0.4, 0, 0.2, 1);
    }
  }
</style>
