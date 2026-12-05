<script lang="ts">
  import type { HTMLButtonAttributes } from "svelte/elements";
  import Button from "./Button.svelte";

  let {
    pressed,
    children,
    class: className,
    ...attributes
  }: Omit<HTMLButtonAttributes, "aria-pressed" | "type"> & { pressed: boolean } = $props();
</script>

<Button aria-pressed={pressed} {...attributes} class={["toggle-button", className]}>
  {@render children?.()}
</Button>

<style>
  :global(.toggle-button[aria-pressed]) {
    display: flex;
    align-items: center;
    justify-content: center;
    min-inline-size: 0;
    padding: 0.5rem;
    gap: 0.5rem;
    font-size: var(--text-sm);
  }
</style>
