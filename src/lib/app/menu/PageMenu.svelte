<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { getSiteMenu, type PageMenu } from "./site-menu.svelte.ts";

  let options: PageMenu = $props();
  // The layout renders the drawer after the page, including during prerendering.
  onDestroy(getSiteMenu().registerPage(untrack(() => options)));
</script>
