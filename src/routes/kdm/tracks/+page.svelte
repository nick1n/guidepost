<script lang="ts">
  import Tracks from "#lib/kdm/hunt/tracks/ui/Tracks.svelte";
  import TrackActions from "#lib/kdm/hunt/tracks/ui/TrackActions.svelte";
  import { getTracksGame } from "#lib/kdm/hunt/tracks/game.svelte.ts";
  const game = getTracksGame();
</script>

<svelte:head><title>Tracks of Death | Guidepost</title></svelte:head>
<Tracks {game} />
<TrackActions {game} />
