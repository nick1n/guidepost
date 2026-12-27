<script lang="ts">
  import type { Snippet } from "svelte";
  import MenuRow from "#lib/components/ui/MenuRow.svelte";
  import PageMenu from "./PageMenu.svelte";

  let { title, subtitle, children: settings }: { title: string; subtitle: string; children: Snippet } = $props();
</script>

<PageMenu {title} launcher="navbar">
  {#snippet children({ main, panel, open })}
    {#if main}
      <div class="menu-group">
        <MenuRow label={title} {subtitle} icon="i-material-symbols:settings-outline" chevron onclick={open} />
      </div>
    {:else if panel}
      {@render settings()}
    {/if}
  {/snippet}
</PageMenu>
