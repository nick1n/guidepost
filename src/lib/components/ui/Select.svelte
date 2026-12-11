<script lang="ts">
  import type { HTMLSelectAttributes } from "svelte/elements";

  // A single-choice native select, with standard attributes and optional value binding.
  interface Props extends Omit<HTMLSelectAttributes, "multiple" | "size"> {
    variant?: "default" | "dark";
  }

  let { value = $bindable(), children, variant = "default", ...attributes }: Props = $props();
</script>

<span class={["select", variant === "dark" && "input-surface"]}>
  <select {...attributes} bind:value>
    {@render children?.()}
  </select>
  <span class="chevron i-material-symbols:keyboard-arrow-down" aria-hidden="true"></span>
</span>

<style>
  .select {
    display: grid;
    align-items: center;
  }
  select {
    appearance: none;
    grid-area: 1 / 1;
    padding-inline-end: 2.75rem;
  }
  .input-surface {
    --select-background: var(--background);
  }
  .chevron {
    --size-icon: 1.5rem;
    grid-area: 1 / 1;
    justify-self: end;
    margin-inline-end: 0.75rem;
    color: var(--muted-foreground);
    pointer-events: none;
  }
</style>
