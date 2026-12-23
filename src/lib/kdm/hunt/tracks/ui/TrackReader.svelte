<script lang="ts">
  import { cubicOut } from "svelte/easing";
  import type { TracksGame } from "../game.svelte.ts";
  import type { tracks } from "./TrackDecks.svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { getSiteMenu } from "#lib/app/menu/site-menu.svelte.ts";
  import KdIcon from "#lib/components/KdIcon.svelte";
  import Button from "#lib/components/ui/Button.svelte";
  import TrackCard from "./TrackCard.svelte";
  import type { SwipeDirection } from "#lib/swipe.ts";

  interface Props {
    game: TracksGame;
    selected: (typeof tracks)[number] | undefined;
    available: boolean;
    controlsAvailable: boolean;
    goHome: () => void;
  }

  let { game, selected, available, controlsAvailable, goHome }: Props = $props();
  const menu = getSiteMenu();
  const linked = $derived(!game.reference && !!game.state?.links.length);

  function discard(_node: Element) {
    return {
      duration: prefersReducedMotion.current ? 0 : 400,
      easing: cubicOut,
      css: (t: number, u: number) => `translate: ${u * 150}%; rotate: ${u * 15}deg; opacity: ${t}`,
    };
  }

  export function flip() {
    if (!game.card || !available) return;
    if (game.face !== "front") game.setFace("front");
    else game.setFace(game.card.reverse ? "reverse" : "back");
  }

  export function swipeReader(direction: SwipeDirection) {
    if (game.landing || menu.open || game.panel || document.querySelector("dialog[open]")) return;
    if (direction === "up") goHome();
    else flip();
  }
</script>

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

<style>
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
</style>
