<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  interface Props extends HTMLButtonAttributes {
    children: Snippet;
    label: string;
    action: string;
  }
  let { children, label, action, ...attributes }: Props = $props();
</script>

<button class="selection" type="button" {...attributes}>
  {@render children()}
  <span class="selection-label">{label}<span>{action}</span></span>
</button>

<style>
  .selection {
    display: flex;
    align-items: center;
    justify-content: center;
    justify-self: start;
    min-inline-size: var(--size-control);
    min-block-size: var(--size-control);
    padding-inline: 0.375rem;
    gap: 0.75rem;
    border-radius: var(--radius-control);
    text-align: start;
    &:focus-visible {
      background: var(--card);
    }
  }
  @media (hover: hover) {
    .selection:enabled:not([aria-disabled="true"]):hover {
      background: var(--card);
    }
  }
  .selection-label {
    display: none;
    font-weight: var(--font-bold);
    line-height: var(--line-height-snug);
    & > span {
      display: block;
      color: var(--muted-foreground);
      font-weight: var(--font-normal);
      font-size: var(--text-sm);
    }
  }
  .selection:disabled {
    cursor: default;
    opacity: 0.5;
  }
  @media (min-width: 40rem) {
    .selection {
      padding-inline: 0.75rem;
    }
    .selection-label {
      display: block;
    }
  }
</style>
