<script lang="ts">
  import type { HTMLInputAttributes } from "svelte/elements";

  interface Props extends Omit<HTMLInputAttributes, "type"> {
    indeterminate?: boolean;
  }

  let { checked = $bindable(), indeterminate = false, ...attributes }: Props = $props();
</script>

<input
  {...attributes}
  type="checkbox"
  bind:checked
  {@attach (input) => {
    input.indeterminate = indeterminate;
  }}
/>

<style>
  input {
    appearance: none;
    inline-size: 1.25rem;
    block-size: 1.25rem;
    padding: var(--border-width);
    border: var(--border-width) solid var(--control-border);
    border-radius: 0;
    background:
      linear-gradient(var(--contrast-foreground) 0 0) center / 0% 0% no-repeat content-box,
      var(--background);
    cursor: pointer;
    transition:
      var(--transition-colors),
      background-size var(--duration-fast) var(--ease-standard);

    &:where(:checked, :indeterminate) {
      border-color: var(--contrast-foreground);
      background-size:
        100% 100%,
        auto;
    }

    &:where(:indeterminate) {
      background-size:
        100% 33%,
        auto;
    }

    &:where(:disabled) {
      border-color: var(--control-disabled-border);
      background-color: var(--control-disabled-background);
      cursor: default;
    }
  }

  @media (hover: hover) {
    input:where(:enabled:hover) {
      border-color: var(--control-hover-border);

      &:where(:checked, :indeterminate) {
        border-color: var(--grey-5);
        background-color: var(--control-hover-background);
      }
    }
  }

  @media (forced-colors: active) {
    input {
      appearance: auto;
      padding: 0;
      border: 0;
      background: none;
    }
  }
</style>
