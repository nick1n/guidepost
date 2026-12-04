<script lang="ts">
  import type { Snippet } from "svelte";

  const generatedId = $props.id();
  let {
    id = generatedId,
    label,
    value,
    inline = false,
    help,
    children,
  }: {
    id?: string;
    label?: string;
    value?: string;
    inline?: boolean;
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
    <label for={id} class={[inline && "inline"]}>
      {#if inline}
        {@render children({ id, describedBy })}
        <span>{label}</span>
      {:else}
        <span class="label-text">{label}</span>
        {@render children({ id, describedBy })}
      {/if}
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

  .inline {
    grid-template-columns: auto minmax(0, 1fr);
    align-content: center;
    align-items: center;
    min-block-size: var(--size-control);
    gap: 0.5rem;
    font-weight: var(--font-normal);
    font-size: var(--inline-field-font-size, var(--text-md));
    line-height: var(--line-height-snug);
  }

  .field {
    gap: 0.25rem;
  }

  label {
    align-content: start;
  }

  .label-text,
  .caption label {
    font-weight: var(--font-bold);
  }

  .caption {
    display: flex;
    align-items: end;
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
