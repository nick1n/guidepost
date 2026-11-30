<script lang="ts">
  type Action = { label: string; onclick: () => void };
  let { cancel, destructive, confirm }: { cancel: () => void; destructive?: Action; confirm: Action } = $props();
</script>

<div class="actions">
  <button class="secondary" type="button" onclick={cancel}>Cancel</button>
  {#if destructive}
    <button class="destructive" type="button" onclick={destructive.onclick}>{destructive.label}</button>
  {/if}
  <button type="button" onclick={confirm.onclick}>{confirm.label}</button>
</div>

<style>
  button {
    min-inline-size: var(--size-control);
    min-block-size: var(--size-control);
    padding: 0.5rem 1rem;
    border-radius: var(--radius-control);
    background: var(--accent);
    color: var(--background);
    font-weight: var(--font-bold);
    transition: var(--transition-colors);

    &:not(:disabled):hover {
      background: var(--blue-2);
    }
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.5rem;
  }

  .secondary {
    border: var(--border-width) solid var(--grey-4);
    background: var(--panel);
    color: var(--foreground);

    &:not(:disabled):hover {
      background: var(--card);
    }
  }

  .destructive {
    border: var(--border-width) solid var(--destructive);
    background: var(--red-8);
    color: var(--foreground);

    &:is(:hover, :focus-visible):not(:disabled) {
      background: var(--red-7);
    }
  }
</style>
