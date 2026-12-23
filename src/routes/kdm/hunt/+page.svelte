<script lang="ts">
  import StandardHunt from "#lib/kdm/hunt/standard/StandardHunt.svelte";
  import Tracks from "#lib/kdm/hunt/tracks/ui/Tracks.svelte";
  import TrackActions from "#lib/kdm/hunt/tracks/ui/TrackActions.svelte";
  import { getTracksGame } from "#lib/kdm/hunt/tracks/game.svelte.ts";
  const game = getTracksGame();
</script>

<svelte:head><title>{game.tracks ? "Tracks of Death" : "Hunt Events"} | Guidepost</title></svelte:head>
{#if game.tracks}
  <Tracks {game} />
{:else}
  <StandardHunt />
{/if}
<TrackActions {game} />
