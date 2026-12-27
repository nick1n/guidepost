<script lang="ts">
  import { formatCount } from "#lib/helpers.ts";
  import { discard } from "#lib/kdm/hunt-cards/card-slide.ts";
  import { decks } from "../cards.ts";
  import type { TrackControls } from "./controls.svelte.ts";
  import KdIcon from "#lib/components/KdIcon.svelte";
  import Button from "#lib/components/ui/Button.svelte";
  import TrackCard from "./TrackCard.svelte";

  let { controls }: { controls: TrackControls } = $props();
  const game = $derived(controls.game);
  const selected = $derived(game.selected);
  const linked = $derived(!game.reference && !!game.state?.links.length);
</script>

<div class="stage">
  {#if game.ready && !game.card && selected && !game.reference}
    <div class="deck-summary">
      <span class="crest"><KdIcon i={decks[selected].icon} /></span>
      <strong>{decks[selected].name}</strong>
      <span class="description">{formatCount(game.counts[selected], "card")} left</span>
    </div>
  {/if}
  {#each game.ready && game.card ? [game.card] : [] as card (card.image)}
    <div class="drawn" out:discard={{ reverse: game.reversing }}>
      <TrackCard {card} face={game.face} faceDown={game.faceDown} {controls} />
    </div>
  {/each}
</div>
{#if linked}
  <Button class="return-event" disabled={!controls.enabled || game.pending} onclick={() => controls.available && game.back()}>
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
    grid-area: 1 / 1;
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
