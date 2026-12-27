<script lang="ts">
  import PageSettings from "#lib/app/menu/PageSettings.svelte";
  import Hunt from "#lib/kdm/hunt/ui/Hunt.svelte";
  import HuntSettings from "#lib/kdm/hunt/ui/HuntSettings.svelte";
</script>

<svelte:head><title>Hunt Events | Guidepost</title></svelte:head>
<PageSettings title="Hunt event settings" subtitle="Choose card art and expansions">
  <HuntSettings />
</PageSettings>
<Hunt />
