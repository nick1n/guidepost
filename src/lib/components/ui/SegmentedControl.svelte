<script lang="ts" generics="Value extends string">
  interface Props {
    label: string;
    options: readonly { value: Value; label: string; minBlockSize?: string }[];
    value: Value;
    onselect: (value: Value) => void;
  }

  let { label, options, value, onselect }: Props = $props();

  const name = $props.id();
</script>

<fieldset class="settings-group">
  <legend>{label}</legend>
  <div class="segments">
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

    &:where(:has(:checked)) {
      border-color: var(--control-selected-border);
      background: var(--control-selected-background);
    }

    &:where(:has(:focus-visible)) {
      outline: var(--border-width) solid var(--control-focus);
    }
  }
  @media (hover: hover) {
    label:where(:hover:has(:enabled)) {
      border-color: var(--control-hover-border);
      background: var(--control-hover-background);

      &:where(:has(:checked)) {
        border-color: var(--control-selected-border);
        background: var(--control-selected-hover-background);
      }
    }
  }
  @media (forced-colors: active) {
    label:has(:checked) {
      border-color: Highlight;
    }
  }
</style>
