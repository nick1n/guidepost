<script lang="ts">
  import type { Snippet } from "svelte";

  let { title, children }: { title: string; children: Snippet } = $props();
  const heading = $props.id();
</script>

<section aria-labelledby={heading}>
  <h3 id={heading}>{title}</h3>
  {@render children()}
</section>

<style>
  section {
    display: grid;
    margin-block: 1rem;
    padding-block-start: 1rem;
    gap: 0.75rem;
    border-block-start: var(--border-width) solid var(--grey-7);
  }

  h3 {
    font-weight: var(--font-bold);
    font-size: var(--text-lg);
    font-family: var(--font-display);
  }
</style>
