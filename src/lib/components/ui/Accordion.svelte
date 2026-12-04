<script lang="ts">
  import type { Snippet } from "svelte";

  let {
    heading,
    children,
    open = $bindable(false),
    element = $bindable(),
    class: className,
    "aria-labelledby": labelledBy,
  }: {
    heading: Snippet;
    children: Snippet;
    open?: boolean;
    element?: HTMLDetailsElement;
    class?: string;
    "aria-labelledby"?: string;
  } = $props();
</script>

<details class={className} bind:open bind:this={element}>
  <summary aria-labelledby={labelledBy}>
    <span class="heading">{@render heading()}</span>
    <span class="chevron control-icon i-material-symbols:expand-more" aria-hidden="true"></span>
  </summary>
  {@render children()}
</details>

<style>
  summary {
    display: flex;
    align-items: center;
    min-block-size: var(--size-control);
    padding: var(--accordion-padding, 0.25rem);
    gap: 0.5rem;
    color: var(--accordion-color, var(--foreground));
    font-size: var(--accordion-font-size, var(--text-md));
    list-style: none;
    cursor: pointer;
    transition: var(--transition-colors);

    &::-webkit-details-marker {
      display: none;
    }

    &:focus-visible {
      outline: var(--border-width) solid var(--accent);
      outline-offset: var(--border-width);
    }
  }
  .heading {
    flex: 1;
    min-inline-size: 0;
  }
  .chevron {
    flex: none;
    color: var(--muted-foreground);
    transition: rotate var(--duration-fast) var(--ease-standard);
  }
  details[open] > summary > .chevron {
    rotate: 180deg;
  }
  @media (hover: hover) {
    summary {
      position: relative;
      isolation: isolate;

      &::before {
        z-index: -1;
        position: absolute;
        inset-block: 0;
        inset-inline: calc(-1 * var(--accordion-hover-inset, 0px));
        background: var(--accordion-hover-background, var(--blue-8));
        content: "";
        opacity: 0;
        pointer-events: none;
        transition: opacity var(--duration-fast) var(--ease-standard);
      }
    }

    summary:hover {
      color: var(--accent);

      &::before {
        opacity: 1;
      }
    }
  }
</style>
