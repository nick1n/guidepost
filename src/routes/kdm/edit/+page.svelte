<script lang="ts">
  import { onMount } from "svelte";
  import Header from "#lib/app/Header.svelte";
  import { createHashRoute } from "#lib/app/navigation/hash-route.svelte.ts";
  import { decodeCardShare, encodeCardShare } from "#lib/kdm/edit/share-link.ts";
  import CardEditor from "#lib/kdm/edit/ui/CardEditor.svelte";

  const title = "Reference Card Editor";
  const description = "Make and download gear-sized reference cards.";
  const route = createHashRoute({
    read: (hash) => (hash ? (decodeCardShare(hash) ?? null) : undefined),
    format: (card) => (card ? encodeCardShare(card) : ""),
  });
  const sharedCard = $derived(route.value ?? undefined);

  onMount(route.synchronize);
</script>

<svelte:head>
  <title>{title} | Guidepost</title>
  <meta name="description" content={description} />
</svelte:head>

<main class="scrollbar-stable">
  <Header {title} subtitle={description} --heading-font-size="clamp(2rem, 10vw, 5rem)" />
  {#key sharedCard}
    <CardEditor {sharedCard} invalidShare={route.value === null} />
  {/key}
</main>

<style>
  main {
    max-inline-size: 76rem;
    margin-inline: auto;
    padding-inline: 1rem;
    padding-block-end: 4rem;
  }
</style>
