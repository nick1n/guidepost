<script lang="ts">
  import PageSettings from "#lib/app/menu/PageSettings.svelte";
  import Tracks from "#lib/kdm/tracks/ui/Tracks.svelte";
  import TracksSettings from "#lib/kdm/tracks/ui/TracksSettings.svelte";
  import TrackActions from "#lib/kdm/tracks/ui/TrackActions.svelte";
  import { getTracksGame } from "#lib/kdm/tracks/game.svelte.ts";
  const game = getTracksGame();
</script>

<svelte:head><title>Tracks of Death | Guidepost</title></svelte:head>
<PageSettings title="Tracks of Death settings" subtitle="Choose packs and manage decks">
  <TracksSettings />
</PageSettings>
<Tracks {game} />
<TrackActions {game} />
