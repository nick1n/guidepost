<script lang="ts">
  import { untrack } from "svelte";
  import { cardAsset } from "#lib/kdm/hunt-cards/card-asset.ts";
  import type { HuntFace } from "#lib/kdm/hunt-cards/images.ts";
  import { deal } from "#lib/kdm/hunt-cards/card-slide.ts";
  import Button from "#lib/components/ui/Button.svelte";
  import { tracksBack, type Card } from "../cards.ts";
  import type { TrackControls } from "./controls.svelte.ts";
  import "#lib/kdm/hunt-cards/card-flip.css";

  interface Props {
    card: Card;
    face: HuntFace;
    faceDown: boolean;
    controls: TrackControls;
  }

  let { card, face, faceDown, controls }: Props = $props();
  // The image can finish loading after the undo update.
  const reverse = untrack(() => controls.game.reversing);
  let frontAttempt = $state(0);
  let hiddenAttempt = $state(0);
  let restoreFocus = false;
  let frontStatus = $state<"loading" | "loaded" | "failed">("loading");
  let hiddenStatus = $state<"loading" | "loaded" | "failed">("loading");
  const hiddenPath = $derived(faceDown ? tracksBack : (card.reverse ?? tracksBack));
  const failed = $derived(frontStatus === "failed" || hiddenStatus === "failed");
  const loading = $derived(hiddenStatus === "loading" || frontStatus === "loading");
  const title = $derived(card.label);
  let arrived = $state(false);
  const showingFront = $derived(face === "front" && !loading && arrived);
  let rotation = 0;

  function rotateCard(node: HTMLButtonElement) {
    if (showingFront !== (rotation % 360 !== 0)) {
      const direction = controls.flipDirection ?? (showingFront ? "right" : "left");
      controls.flipDirection = undefined;
      rotation += direction === "left" ? -180 : 180;
    }
    node.style.setProperty("--rotation", `${rotation}deg`);
  }

  function retry(event: MouseEvent) {
    restoreFocus = document.activeElement === event.currentTarget;
    if (frontStatus === "failed") {
      frontStatus = "loading";
      frontAttempt++;
    }
    if (hiddenStatus === "failed") {
      hiddenStatus = "loading";
      hiddenAttempt++;
    }
    arrived = false;
  }

  function focusAfterRetry(node: HTMLButtonElement) {
    if (loading || !arrived || !restoreFocus) return;
    restoreFocus = false;
    if (document.activeElement === document.body && document.hasFocus()) node.focus({ preventScroll: true });
  }
</script>

<div hidden>
  {#key hiddenAttempt}
    <img src={cardAsset(hiddenPath)} alt="" onload={() => (hiddenStatus = "loaded")} onerror={() => (hiddenStatus = "failed")} />
  {/key}
  {#key frontAttempt}
    <img src={cardAsset(card.image)} alt="" onload={() => (frontStatus = "loaded")} onerror={() => (frontStatus = "failed")} />
  {/key}
</div>
{#if hiddenStatus === "loaded" && !failed}
  <div class="presentation" in:deal={{ reverse }} onintroend={() => (arrived = true)}>
    <button
      class={["card hunt-card", showingFront && "front-facing"]}
      type="button"
      aria-label={faceDown ? "Face-down card. Flip card" : `${title}, ${showingFront ? "front" : "back"}. Flip card`}
      aria-keyshortcuts="ArrowLeft ArrowRight"
      disabled={loading || !arrived}
      bind:this={controls.cardButton}
      {@attach focusAfterRetry}
      onclick={() => controls.flip()}
      {@attach rotateCard}
    >
      <img src={cardAsset(hiddenPath)} alt="" />
      <img class="front" src={cardAsset(card.image)} alt={showingFront ? title : ""} />
    </button>
  </div>
{/if}
{#if failed}
  <div class="status" role="alert">
    <p>This hunt card could not be loaded.</p>
    <Button onclick={retry}>Retry images</Button>
  </div>
{:else if loading}
  <p class="visually-hidden" role="status">Loading card…</p>
{/if}

<style>
  .presentation {
    display: grid;
    grid-area: 1 / 1;
    place-items: center;
    inline-size: min(100cqw, 62.44cqh);
  }

  .card {
    display: grid;
    aspect-ratio: 1122 / 1797;
    inline-size: 100%;
    border-radius: var(--radius-card);
    touch-action: pinch-zoom;
  }

  img {
    grid-area: 1 / 1;
    inline-size: 100%;
    block-size: 100%;
    object-fit: contain;
    border-radius: inherit;
    backface-visibility: hidden;
  }

  .front {
    transform: rotateY(180deg);
  }

  .status {
    display: grid;
    grid-area: 1 / 1;
    justify-items: center;
    padding: 0.75rem;
    gap: 0.5rem;
    border-radius: var(--radius-control);
    background: var(--panel);
    text-align: center;
  }
</style>
