<script lang="ts">
  import { parseMarkdown } from "#lib/markdown.ts";
  import InlineMarkdown from "./InlineMarkdown.svelte";

  let { text }: { text: string } = $props();
  const blocks = $derived(parseMarkdown(text));
</script>

{#each blocks as block (block)}
  {#if block.kind === "paragraph"}
    <p><InlineMarkdown text={block.text} /></p>
  {:else if block.label}
    <div class="labeled-rule">
      <span>{block.label}</span>
    </div>
  {:else}
    <hr />
  {/if}
{/each}

<style>
  p {
    white-space: pre-line;
  }

  :is(p, hr, .labeled-rule) + :is(p, hr, .labeled-rule) {
    margin-block-start: 0.75em;
  }

  hr {
    border-color: var(--color-divider);
  }

  .labeled-rule {
    display: grid;
    grid-template-columns: minmax(0.5em, 1fr) minmax(0, auto) minmax(0.5em, 1fr);
    align-items: center;
    gap: 0.5em;
    text-align: center;
    white-space: pre-wrap;
    overflow-wrap: anywhere;

    &::before,
    &::after {
      border-block-start: 1px solid var(--color-divider);
      content: "";
    }
  }
</style>
