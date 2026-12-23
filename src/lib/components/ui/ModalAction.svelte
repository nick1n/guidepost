<script lang="ts">
  import type { ComponentProps } from "svelte";
  import Button from "./Button.svelte";

  type Props = ComponentProps<typeof Button> & { label: string; reserved?: string };

  let { label, reserved = "", children, ...attributes }: Props = $props();
  const index = $derived([...label].findIndex((letter) => /[a-z]/i.test(letter) && !reserved.includes(letter.toUpperCase())));
  const key = $derived(label[index]?.toUpperCase());
</script>

<Button {...attributes} aria-keyshortcuts={key}>
  {#if key}
    <span>{label.slice(0, index)}<span class="letter">{label[index]}</span>{label.slice(index + 1)}</span>
  {:else}
    {label}
  {/if}
  {@render children?.()}
</Button>

<style>
  :global(footer[data-show-shortcuts] :is(button:enabled, a)) .letter {
    text-decoration: underline;
    text-underline-offset: 0.125rem;
  }
</style>
