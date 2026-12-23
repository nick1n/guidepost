<script lang="ts">
  import Tracks from "#lib/kdm/tracks/ui/Tracks.svelte";
  import TrackActions from "#lib/kdm/tracks/ui/TrackActions.svelte";
  import { getTracksGame } from "#lib/kdm/tracks/game.svelte.ts";
  const game = getTracksGame();
</script>

<svelte:head><title>Tracks of Death | Guidepost</title></svelte:head>
<Tracks {game} />
<TrackActions {game} />
