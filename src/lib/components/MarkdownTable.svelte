<script lang="ts">
  import InlineMarkdown from "./InlineMarkdown.svelte";

  let { rows, labelledBy }: { rows: { label: string; text: string }[]; labelledBy?: string } = $props();
</script>

<table class="full-width" aria-labelledby={labelledBy}>
  <tbody>
    {#each rows as row (row)}
      <tr>
        <th scope="row"><InlineMarkdown text={row.label} /></th>
        <td><InlineMarkdown text={row.text} /></td>
      </tr>
    {/each}
  </tbody>
</table>

<style>
  table {
    border-collapse: collapse;
    text-align: start;
    text-wrap: wrap;
  }

  tr:nth-child(odd) {
    background: var(--markdown-table-stripe, transparent);
  }

  tr + tr {
    border-block-start: var(--border-width) solid var(--markdown-table-divider, var(--color-divider));
  }

  th,
  td {
    padding: 0.25rem 0.375rem;
    vertical-align: top;
  }

  th {
    inline-size: 2.5rem;
    color: var(--markdown-table-label, currentColor);
    font-weight: var(--font-bold);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
</style>
