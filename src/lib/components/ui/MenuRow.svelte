<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";

  let {
    label,
    subtitle,
    icon,
    status,
    chevron = false,
    leading,
    labelEnd,
    detail,
    ...attributes
  }: Omit<HTMLButtonAttributes, "children" | "class" | "type"> & {
    label: string;
    subtitle?: string;
    icon?: string;
    status?: string;
    chevron?: boolean;
    leading?: Snippet;
    labelEnd?: Snippet;
    detail?: Snippet;
  } = $props();
</script>

<button type="button" class="row" {...attributes}>
  {#if leading}
    {@render leading()}
  {:else if icon}
    <span class={["icon", icon]} aria-hidden="true"></span>
  {/if}
  <span class="copy">
    <strong>
      {label}{#if labelEnd}{" "}{@render labelEnd()}{/if}
    </strong>
    {#if detail}
      <span class="detail">{@render detail()}</span>
    {:else if subtitle}
      <span class="detail" style:visibility={status ? "hidden" : undefined}>{subtitle}</span>
      {#if status}<span class="feedback" aria-hidden="true">{status}</span>{/if}
    {/if}
  </span>
  {#if chevron}
    <span class="chevron i-material-symbols:chevron-right" aria-hidden="true"></span>
  {/if}
</button>

<style>
  button {
    display: flex;
    align-items: center;
    inline-size: 100%;
    min-block-size: 4rem;
    padding: 0.875rem;
    gap: 0.75rem;
    text-align: start;
    transition: var(--transition-colors);

    &:not(:first-child) {
      border-block-start: var(--border-width) solid var(--grey-7);
    }

    &:disabled {
      cursor: default;
      opacity: 0.5;
    }
  }

  .icon,
  .chevron {
    flex: none;
  }

  .icon {
    --size-icon: 1.5rem;
    color: var(--accent);
  }

  .chevron {
    --size-icon: 1.25rem;
    color: var(--muted-foreground);
  }

  .copy {
    display: grid;
    position: relative;
    grid-template-columns: minmax(0, 1fr);
    flex: 1;
    min-inline-size: 0;
  }

  strong {
    font-weight: var(--font-bold);
    font-size: var(--text-md);
  }

  .detail,
  .feedback {
    color: var(--muted-foreground);
    font-size: var(--text-sm);
    line-height: var(--line-height-snug);
  }

  .feedback {
    position: absolute;
    inset-block-end: 0;
    inset-inline: 0;
  }

  @media (hover: hover) {
    button:hover:not(:disabled) {
      background: var(--blue-9);
    }
  }
</style>
