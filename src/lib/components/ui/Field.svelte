<script lang="ts">
  import type { Snippet } from "svelte";

  const generatedId = $props.id();
  let {
    id = generatedId,
    label,
    value,
    help,
    children,
  }: {
    id?: string;
    label?: string;
    value?: string;
    help?: Snippet;
    children: Snippet<[{ id: string; describedBy: string | undefined }]>;
  } = $props();

  const helpId = $derived(`${id}-help`);
  const describedBy = $derived(help ? helpId : undefined);
</script>

<div class="field">
  {#if label && value !== undefined}
    <div class="caption">
      <label for={id}>{label}</label>
      <output for={id}>{value}</output>
    </div>
    {@render children({ id, describedBy })}
  {:else if label}
    <label for={id}>
      {label}
      {@render children({ id, describedBy })}
    </label>
  {:else}
    {@render children({ id, describedBy })}
  {/if}
  {#if help}
    <div class="help" id={helpId}>{@render help()}</div>
  {/if}
</div>

<style>
  .field,
  label {
    display: grid;
    min-inline-size: 0;
  }

  .field {
    gap: 0.25rem;
  }

  label {
    align-content: start;
    font-weight: var(--font-bold);
  }

  .caption {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
  }

  output,
  .help {
    color: var(--muted-foreground);
    font-weight: var(--font-normal);
  }

  output {
    font-variant-numeric: tabular-nums;
  }

  .help {
    font-size: var(--text-sm);
    line-height: var(--line-height-snug);
  }
</style>
