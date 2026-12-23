<script lang="ts" generics="Value extends string">
  interface Props {
    label?: string;
    variant?: "segments" | "underline";
    options: readonly { value: Value; label: string; minBlockSize?: string }[];
    value: Value;
    onselect: (value: Value) => void;
  }

  let { label, variant = "segments", options, value, onselect }: Props = $props();

  const name = $props.id();
</script>

<fieldset class="settings-group">
  {#if label}<legend>{label}</legend>{/if}
  <div class={variant}>
    {#each options as option (option.value)}
      <label style:min-block-size={option.minBlockSize}>
        <input
          class="visually-hidden"
          type="radio"
          {name}
          value={option.value}
          checked={option.value === value}
          onchange={() => onselect(option.value)}
        />
        {option.label}
      </label>
    {/each}
  </div>
</fieldset>

<style>
  .segments {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem;
  }
  .underline {
    display: flex;
    box-shadow: inset 0 -2px var(--control-border);
  }
  .underline label {
    border: 0;
    border-radius: 0;
    border-block-end: var(--border-width) solid transparent;
    outline-offset: calc(-1 * var(--border-width));
    background: transparent padding-box;
    color: var(--muted-foreground);
    font-size: var(--text-md);

    &:has(:checked) {
      border-block-end-color: var(--control-selected-border);
      color: var(--foreground);
    }
  }
  @supports (anchor-name: --active-segment) and (anchor-scope: --active-segment) {
    .underline {
      position: relative;
      anchor-scope: --active-segment;
    }
    .underline label:has(:checked) {
      anchor-name: --active-segment;
      border-block-end-color: transparent;
    }
    .underline::after {
      position: absolute;
      position-anchor: --active-segment;
      inset-block-end: anchor(bottom);
      inset-inline-end: anchor(right);
      inset-inline-start: anchor(left);
      border-block-end: var(--border-width) solid var(--control-selected-border);
      content: "";
      pointer-events: none;
      transition:
        inset-block-end var(--duration-fast) var(--ease-standard),
        inset-inline-start var(--duration-fast) var(--ease-standard),
        inset-inline-end var(--duration-fast) var(--ease-standard);
    }
  }
  label {
    display: grid;
    flex: 1 1 3.5rem;
    place-items: center;
    min-block-size: var(--size-control);
    padding: 0.5rem;
    border: var(--border-width) solid var(--control-border);
    border-radius: var(--radius-control);
    background: var(--panel);
    color: var(--foreground);
    font-weight: var(--font-bold);
    font-size: var(--text-sm);
    text-align: center;
    transition: var(--transition-colors);

    .segments &:where(:has(:checked)) {
      border-color: var(--control-selected-border);
      background: var(--control-selected-background);
    }

    &:where(:has(:focus-visible)) {
      outline: var(--border-width) solid var(--control-focus);
    }
  }
  @media (hover: hover) {
    .underline label:where(:hover:has(:enabled)) {
      background-color: var(--control-hover-background);
      color: var(--foreground);
    }
    .segments label:where(:hover:has(:enabled)) {
      border-color: var(--control-hover-border);
      background: var(--control-hover-background);

      &:where(:has(:checked)) {
        border-color: var(--control-selected-border);
        background: var(--control-selected-hover-background);
      }
    }
  }
  @media (forced-colors: active) {
    .underline::after {
      content: none;
    }
    :is(.segments, .underline) label:has(:checked) {
      border-color: Highlight;
    }
  }
</style>
