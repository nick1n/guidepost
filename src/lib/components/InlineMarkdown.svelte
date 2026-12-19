<script lang="ts">
  import { parseInlineSpans, type InlineSegment } from "#lib/inline-markdown.ts";
  import KdIcon from "./KdIcon.svelte";

  let { text }: { text: string } = $props();
  const spans = $derived(parseInlineSpans(text));
</script>

{#snippet renderSegments(segments: InlineSegment[])}
  {#each segments as segment (segment)}
    {#if segment.kind === "strong"}
      <strong>{segment.value}</strong>
    {:else if segment.kind === "em"}
      <em>{segment.value}</em>
    {:else if segment.kind === "icon"}
      <KdIcon i={segment.value} label={segment.ariaLabel} {...segment.label} />
    {:else}
      {segment.value}
    {/if}
  {/each}
{/snippet}

{#each spans as span (span)}
  {#if span.highlighted}
    <mark>{@render renderSegments(span.segments)}</mark>
  {:else}
    {@render renderSegments(span.segments)}
  {/if}
{/each}
