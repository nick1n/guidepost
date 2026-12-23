<script lang="ts">
  import { asset } from "$app/paths";
  import type { AssetPath } from "$app/types";
  import { prefersReducedMotion } from "svelte/motion";
  import Button from "#lib/components/ui/Button.svelte";
  import { tracksBack, type Card } from "../cards.ts";

  interface Props {
    card: Card;
    face: "front" | "back" | "reverse";
    faceDown: boolean;
    onflip: () => void;
  }

  let { card, face, faceDown, onflip }: Props = $props();
  let attempt = $state(0);
  let frontStatus = $state<"loading" | "loaded" | "failed">("loading");
  let hiddenStatus = $state<"loading" | "loaded" | "failed">("loading");
  const hiddenPath = $derived(faceDown ? tracksBack : (card.reverse ?? tracksBack));
  const failed = $derived(frontStatus === "failed" || hiddenStatus === "failed");
  const loading = $derived(hiddenStatus === "loading" || frontStatus === "loading");
  const title = $derived(card.label);
  let arrived = $state(false);
  const showingFront = $derived(face === "front" && !loading && arrived);

  function retry() {
    frontStatus = "loading";
    hiddenStatus = "loading";
    arrived = false;
    attempt++;
  }

  function cardAsset(path: string) {
    return asset(path as AssetPath);
  }

  function deal(node: HTMLElement) {
    if (hiddenStatus !== "loaded" || arrived) return;
    if (prefersReducedMotion.current) {
      arrived = true;
      return;
    }
    const animation = node.animate(
      [
        { transform: "translateX(-150%) rotate(-15deg)", opacity: 0 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 500, easing: "cubic-bezier(0.18, 0.85, 0.36, 1.12)" },
    );
    animation.onfinish = () => (arrived = true);
    return () => animation.cancel();
  }
</script>

{#key attempt}
  <div class="presentation" {@attach deal}>
    <button
      class={["card", showingFront && "front-facing", (failed || hiddenStatus !== "loaded") && "concealed"]}
      type="button"
      aria-label={faceDown ? "Face-down card. Flip card" : `${title}, ${showingFront ? "front" : "back"}. Flip card`}
      aria-keyshortcuts="ArrowLeft ArrowRight"
      disabled={loading || failed || !arrived}
      onclick={onflip}
    >
      <img src={cardAsset(hiddenPath)} alt="" onload={() => (hiddenStatus = "loaded")} onerror={() => (hiddenStatus = "failed")} />
      <img
        class="front"
        src={cardAsset(card.image)}
        alt={showingFront ? title : ""}
        onload={() => (frontStatus = "loaded")}
        onerror={() => (frontStatus = "failed")}
      />
    </button>
    {#if failed}
      <div class="status" role="alert">
        <p>This hunt card could not be loaded.</p>
        <Button onclick={retry}>Retry images</Button>
      </div>
    {:else if loading}
      <p class="visually-hidden" role="status">Loading card…</p>
    {/if}
  </div>
{/key}

<style>
  .presentation {
    display: grid;
    grid-area: 1 / 1;
    place-items: center;
    inline-size: min(100cqw, 62.44cqh);
    perspective: 1000px;
  }

  .card {
    display: grid;
    grid-area: 1 / 1;
    aspect-ratio: 1122 / 1797;
    inline-size: 100%;
    transform-style: preserve-3d;
    border-radius: var(--radius-card);
    touch-action: pinch-zoom;
    transition: transform 500ms var(--ease-standard);

    &.front-facing {
      transform: rotateY(180deg);
    }

    &.concealed {
      display: none;
    }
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

  @media (prefers-reduced-motion: reduce) {
    .card {
      transition: none;
    }
  }
</style>
