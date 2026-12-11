<script lang="ts">
  import { onMount } from "svelte";
  import Header from "#lib/app/Header.svelte";
  import { createHashRoute } from "#lib/app/navigation/hash-route.svelte.ts";
  import { decodeCardShare } from "#lib/kdm/edit/share-link.ts";
  import CardEditor from "#lib/kdm/edit/ui/CardEditor.svelte";

  const title = "Reference Editor";
  const subtitle = "Make and download gear-sized reference cards.";
  const route = createHashRoute({
    read: (hash) => hash,
    format: (hash: string) => hash,
  });
  const source = $derived(route.incoming?.url);
  // A local draft keeps its autosave on reload. The same URL opens a shared copy in a new history entry.
  const share = $derived(source?.hash === route.incoming?.state.referenceDraftHash ? undefined : source?.hash);
  const sharedCard = $derived(share ? decodeCardShare(share) : undefined);
  const editorKey = $derived(sharedCard ? source : undefined);

  function onsharechange(hash: string, localDraft: boolean) {
    route.replace(hash, { referenceDraftHash: localDraft ? hash : undefined });
  }

  onMount(route.synchronize);
</script>

<svelte:head>
  <title>{title} | Guidepost</title>
  <meta name="description" content={subtitle} />
</svelte:head>

<main class="scrollbar-stable">
  <Header {title} {subtitle} />
  {#key editorKey}
    <CardEditor {sharedCard} invalidShare={Boolean(share && !sharedCard)} {onsharechange} />
  {/key}
</main>

<style>
  main {
    max-inline-size: 76rem;
    margin-inline: auto;
    padding-block-end: 4rem;
  }
</style>
