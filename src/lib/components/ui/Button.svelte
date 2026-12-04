<script lang="ts">
  import type { HTMLAnchorAttributes, HTMLButtonAttributes } from "svelte/elements";

  type Variant = "secondary" | "primary" | "destructive";
  type Props = { variant?: Variant } & (
    (HTMLButtonAttributes & { href?: undefined }) | (HTMLAnchorAttributes & { href: string; disabled?: never })
  );

  const props: Props = $props();
</script>

{#if props.href !== undefined}
  {@const { children, class: className, variant, ...attributes } = props}
  <a {...attributes} class={[variant !== "secondary" && variant, className]}>
    {@render children?.()}
  </a>
{:else}
  {@const { children, class: className, variant, type = "button", href: _href, ...attributes } = props}
  <button {...attributes} {type} class={[variant !== "secondary" && variant, className]}>
    {@render children?.()}
  </button>
{/if}

<style>
  a {
    display: inline-flex;
    align-items: center;
  }

  :is(button, a) {
    min-inline-size: var(--size-control);
    min-block-size: var(--size-control);
    padding: 0.5rem 1rem;
    border: var(--border-width) solid var(--grey-7);
    border-radius: var(--radius-control);
    background: var(--panel);
    color: var(--foreground);
    font-weight: var(--font-bold);
    transition: var(--transition-colors);

    &:where(:not(:disabled):hover) {
      border-color: var(--grey-4);
      background: var(--card);
    }

    &:where(:disabled) {
      cursor: default;
      opacity: 0.5;
    }
  }

  :is(button, a):where(.primary) {
    border: 0;
    background: var(--accent);
    color: var(--background);

    &:where(:not(:disabled):hover) {
      background: var(--blue-2);
    }

    &:where(:disabled) {
      background: var(--card);
      color: var(--muted-foreground);
      opacity: 1;
    }
  }

  :is(button, a):where(.destructive) {
    border-color: var(--destructive);
    background: var(--red-8);

    &:where(:is(:hover, :focus-visible):not(:disabled)) {
      background: var(--red-7);
    }
  }
</style>
