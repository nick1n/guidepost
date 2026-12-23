<script lang="ts">
  import type { Edition } from "#lib/types/index.ts";

  interface Props {
    versions: Pick<Edition, "id" | "label" | "name">[];
    value?: string[];
    onselect: (editionId: string) => void;
    groupLabel?: string;
    focusActive?: boolean;
  }

  let { versions, value = [], onselect, groupLabel = "Versions owned", focusActive = false }: Props = $props();
  const firstSelected = $derived(focusActive ? versions.find((version) => value.includes(version.id))?.id : undefined);
</script>

<div role="group" aria-label={groupLabel}>
  <span>Version</span>
  {#each versions as version (version.id)}
    {const active = $derived(value.includes(version.id))}
    <button
      type="button"
      aria-pressed={active}
      onclick={() => onselect(version.id)}
      {@attach (button) => {
        // Svelte initializes its autofocus attribute only once; keep the native dialog target reactive.
        button.autofocus = version.id === firstSelected;
      }}
    >
      {version.label}
    </button>
  {/each}
</div>

<style>
  div {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem;
  }

  span {
    margin-inline-end: 0.25rem;
    color: var(--muted-foreground);
  }

  button {
    min-inline-size: var(--size-control);
    min-block-size: var(--size-control);
    padding: 0.25rem 0.5rem;
    border-radius: var(--radius-control);
    background: var(--panel);
    color: var(--foreground);
    font-variant-numeric: tabular-nums;
    &[aria-pressed="true"] {
      background: var(--control-selected-background);

      &:not(:focus-visible) {
        outline: var(--border-width) solid var(--control-selected-border);
        outline-offset: calc(-1 * var(--border-width));

        @media (forced-colors: active) {
          outline-color: Highlight;
        }
      }
    }
  }

  @media (hover: hover) {
    button:where(:enabled:hover) {
      background: var(--control-hover-background);

      &[aria-pressed="true"] {
        background: var(--control-selected-hover-background);
      }
    }
  }
</style>
