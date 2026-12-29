<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";

  let { label, children, ...attributes }: Omit<HTMLButtonAttributes, "children"> & { label: string; children: Snippet } = $props();
</script>

<button type="button" aria-label={label} {...attributes}>
  {@render children()}
</button>

<style>
  button {
    display: grid;
    place-items: center;
    inline-size: var(--size-floating-control);
    min-inline-size: var(--size-control);
    block-size: var(--size-floating-control);
    min-block-size: var(--size-control);
    border: var(--border-width) solid var(--control-border);
    border-radius: var(--radius-control);
    backdrop-filter: var(--filter-glass);
    background: color-mix(var(--card) 67%, transparent);
    color: var(--foreground);
    touch-action: manipulation;

    &[data-menu-trigger] {
      z-index: 6;
      position: relative;
      anchor-name: --menu-trigger;

      @media (hover: none) {
        /* The icon already animates. Avoid repainting the button as the drawer moves. */
        transition: none;
      }
    }

    &:where(:active, :focus-visible) {
      background: var(--control-hover-background);
    }

    &[aria-expanded="true"] {
      border-color: var(--control-selected-border);
      background: var(--control-selected-background);
    }
  }
  @media (hover: hover) {
    button:where(:enabled:hover) {
      border-color: var(--control-hover-border);
      background: var(--control-hover-background);

      &[aria-expanded="true"] {
        border-color: var(--control-selected-border);
        background: var(--control-selected-hover-background);
      }
    }
  }
</style>
