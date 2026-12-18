<script lang="ts">
  import { parseMarkdown } from "#lib/markdown.ts";
  import InlineMarkdown from "./InlineMarkdown.svelte";
  import MarkdownTable from "./MarkdownTable.svelte";

  let { text }: { text: string } = $props();
  const blocks = $derived(parseMarkdown(text));
</script>

{#each blocks as block (block)}
  {#if block.kind === "paragraph"}
    <p><InlineMarkdown text={block.text} /></p>
  {:else if block.kind === "highlight"}
    <p class="markdown-highlight full-width"><InlineMarkdown text={block.text} /></p>
  {:else if block.kind === "table"}
    <MarkdownTable rows={block.rows} />
  {:else if block.kind === "bonuses"}
    <ul class="markdown-bonuses" role="list">
      {#each block.entries as entry (entry)}
        <li>
          <span class="markdown-bonus-amount">{entry.amount}</span>
          <span><InlineMarkdown text={entry.label} /></span>
        </li>
      {/each}
    </ul>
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

  :is(p, hr, .labeled-rule, .markdown-bonuses, :global(table)) + :is(p, hr, .labeled-rule, .markdown-bonuses, :global(table)) {
    margin-block-start: 0.75em;
  }

  .markdown-highlight {
    padding: 0.375rem 0.5rem;
    border: var(--border-width) solid var(--markdown-highlight-border, var(--innovation-action));
    border-radius: var(--radius-control);
    background: var(--markdown-highlight-background, var(--innovation-highlight));
    color: var(--contrast-foreground);
    font-weight: var(--font-bold);
    text-align: center;
    text-shadow: var(--markdown-highlight-shadow, none);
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
