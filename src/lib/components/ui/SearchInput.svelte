<script lang="ts">
  import { joinIds } from "#lib/helpers.ts";
  import type { HTMLInputAttributes } from "svelte/elements";

  interface Props extends Omit<HTMLInputAttributes, "type" | "value" | "children"> {
    value: string;
    element?: HTMLInputElement;
  }

  let { value = $bindable(), element = $bindable(), ...attributes }: Props = $props();
  const hintId = $props.id();
  const shortcut = $derived(attributes["aria-keyshortcuts"]?.split(" ")[0]);
  const describedBy = $derived(joinIds(attributes["aria-describedby"], shortcut && hintId));

  function clearSearchText() {
    value = "";
    element?.focus();
  }
</script>

<div>
  <input {...attributes} type="search" aria-describedby={describedBy} bind:this={element} bind:value />
  {#if shortcut}
    <span id={hintId} class="shortcut" hidden={!!value}>
      <span class="visually-hidden">Press </span><kbd>{shortcut}</kbd><span class="visually-hidden"> to focus search</span>
    </span>
  {/if}
  {#if value}
    <button class="clear-text" type="button" aria-label="Clear search text" onclick={clearSearchText}>
      <span class="control-icon i-material-symbols:close" aria-hidden="true"></span>
    </button>
  {/if}
</div>

<style>
  div {
    display: grid;
    min-inline-size: 0;
  }
  input {
    grid-area: 1 / 1;
    padding-inline-end: 2.5rem;

    &::-webkit-search-cancel-button {
      display: none;
    }
  }
  .shortcut {
    grid-area: 1 / 1;
    align-self: center;
    justify-self: end;
    margin-inline-end: 0.5rem;
    color: var(--muted-foreground);
    font-size: var(--text-sm);
    pointer-events: none;
  }
  .clear-text {
    display: grid;
    grid-area: 1 / 1;
    place-items: center;
    justify-self: end;
    inline-size: 2.25rem;
    border-radius: 0 var(--radius-control) var(--radius-control) 0;
    color: var(--muted-foreground);
    transition: var(--transition-colors);

    @media (hover: hover) {
      &:enabled:hover {
        background: var(--control-border);
      }
    }
  }
</style>
