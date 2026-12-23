<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    title: string;
    titleId?: string;
    detail?: string;
    children: Snippet;
    open?: boolean;
    element?: HTMLDetailsElement;
    class?: string;
    "aria-labelledby"?: string;
  }

  let {
    title,
    titleId,
    detail,
    children,
    open = $bindable(false),
    element = $bindable(),
    class: className,
    "aria-labelledby": labelledBy,
  }: Props = $props();
</script>

<details class={className} bind:open bind:this={element}>
  <summary aria-labelledby={labelledBy}>
    <span class="heading">
      <span class="title" id={titleId}>{title}</span>
      {#if detail}
        <span class="detail">{detail}</span>
      {/if}
    </span>
    <span class="chevron control-icon i-material-symbols:expand-more" aria-hidden="true"></span>
  </summary>
  {@render children()}
</details>

<style>
  summary {
    display: flex;
    position: relative;
    align-items: center;
    min-block-size: var(--size-control);
    padding: var(--accordion-padding, 0.25rem);
    gap: 0.5rem;
    isolation: isolate;
    color: var(--accordion-color, var(--muted-foreground));
    font-size: var(--accordion-font-size, var(--text-md));
    list-style: none;
    cursor: pointer;

    &::-webkit-details-marker {
      display: none;
    }

    &::before {
      z-index: -1;
      position: absolute;
      inset-block: 0;
      inset-inline: calc(-1 * var(--accordion-hover-inset, 0px));
      inset-inline-start: calc(-1 * var(--accordion-hover-inset-start, var(--accordion-hover-inset, 0px)));
      background: var(--accordion-hover-background, var(--control-selected-background));
      content: "";
      opacity: 0;
      pointer-events: none;
      transition: opacity var(--duration-fast) var(--ease-standard);
    }
  }
  .heading {
    display: flex;
    flex: 1;
    align-items: center;
    min-inline-size: 0;
    gap: 0.5rem;
  }
  .title {
    flex: 1;
    min-inline-size: 0;
    font-weight: var(--accordion-title-font-weight, inherit);
    font-size: var(--accordion-title-font-size, inherit);
    font-family: var(--accordion-title-font-family, inherit);
  }
  .detail {
    max-inline-size: 55%;
    text-align: var(--accordion-detail-align, end);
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
    summary:hover {
      color: var(--foreground);

      &::before {
        opacity: 1;
      }
    }
  }
</style>
