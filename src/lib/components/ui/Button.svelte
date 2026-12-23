<script lang="ts">
  import type { HTMLAnchorAttributes, HTMLButtonAttributes } from "svelte/elements";

  type Variant = "secondary" | "primary" | "destructive";
  type Props = { variant?: Variant } & (
    (HTMLButtonAttributes & { href?: undefined }) | (HTMLAnchorAttributes & { href: string; disabled?: never })
  );

  const props: Props = $props();
</script>

{#if props.href !== undefined}
  {const { children, class: className, variant, ...attributes } = $derived(props)}
  <a {...attributes} class={[variant !== "secondary" && variant, className]}>
    {@render children?.()}
  </a>
{:else}
  {const { children, class: className, variant, type = "button", href: _href, ...attributes } = $derived(props)}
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
    border: var(--border-width) solid var(--control-border);
    border-radius: var(--radius-control);
    background: var(--button-background, var(--panel));
    color: var(--foreground);
    font-weight: var(--font-bold);
    transition: var(--transition-colors);
  }

  :is(button, a):where([aria-pressed="true"], [aria-expanded="true"]) {
    --button-hover-border: var(--control-selected-border);
    --button-hover-background: var(--control-selected-hover-background);

    border-color: var(--control-selected-border);
    background: var(--control-selected-background);
  }

  :is(button, a):where(.primary) {
    --button-hover-border: transparent;
    --button-hover-background: var(--control-primary-hover-background);

    border-color: transparent;
    background: var(--control-primary-background);
    color: var(--control-primary-foreground);
  }

  :is(button, a):where(.destructive) {
    --button-hover-border: var(--control-destructive-border);
    --button-hover-background: var(--control-destructive-hover-background);

    border-color: var(--control-destructive-border);
    background: var(--control-destructive-background);
  }

  :is(button, a):where(:disabled, [aria-disabled="true"]) {
    border-color: var(--control-disabled-border);
    background: var(--control-disabled-background);
    color: var(--control-disabled-foreground);
    cursor: default;
  }

  @media (hover: hover) {
    :is(button, a):where(:not(:disabled, [aria-disabled="true"]):hover) {
      border-color: var(--button-hover-border, var(--control-hover-border));
      background: var(--button-hover-background, var(--control-hover-background));
    }
  }
  @media (forced-colors: active) {
    :is(button, a):where(:not(:disabled, [aria-disabled="true"]):is([aria-pressed="true"], [aria-expanded="true"])) {
      border-color: Highlight;
    }
  }
</style>
