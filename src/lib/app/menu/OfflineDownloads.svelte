<script lang="ts">
  import { formatCount } from "#lib/helpers.ts";
  import type { OfflineDownloadsStatus } from "#lib/app/offline-downloads.ts";
  import type { UserDownloadAction } from "#lib/app/offline-progress.ts";
  import Button from "#lib/components/ui/Button.svelte";
  import Field from "#lib/components/ui/Field.svelte";
  import { offlineDownloadsView, removeDownloadsLabel } from "./offline-downloads-view.ts";

  interface Props {
    status: OfflineDownloadsStatus;
    online: boolean;
    onrequest: (action: UserDownloadAction) => void;
  }

  let { status, online, onrequest }: Props = $props();
  const view = $derived(offlineDownloadsView(status, online));
  const percent = $derived(view.progress?.percent);
  const controlId = $props.id();

  function onclick() {
    if (view.action) onrequest(view.action);
  }

  function removePartial() {
    document.getElementById(controlId)?.focus();
    onrequest("remove");
  }
</script>

<div class={["offline-settings", percent !== undefined && "downloading"]} style:--progress={`${percent ?? 0}%`}>
  <Field id={controlId}>
    {#snippet children({ id, describedBy })}
      <Button {id} class="download-action" aria-describedby={describedBy} aria-disabled={!view.action} {onclick}>
        {view.label}
      </Button>
      {#if view.removePartial}<Button onclick={removePartial}>{removeDownloadsLabel}</Button>{/if}
    {/snippet}
    {#snippet help()}
      <span role="status">{view.help}</span>
      {#if view.progress}
        <span
          role="progressbar"
          aria-label="Offline files saved"
          aria-valuenow={view.progress.completed}
          aria-valuemax={view.progress.total}
        >
          {view.progress.completed} of {formatCount(view.progress.total, "file")}
        </span>
      {/if}
    {/snippet}
  </Field>
</div>

<style>
  .offline-settings {
    --control-disabled-foreground: var(--muted-foreground);

    &.downloading :global(.download-action) {
      --button-background: linear-gradient(to right, var(--blue-7) var(--progress), var(--panel) var(--progress));
      --button-hover-background: var(--button-background);
      --button-hover-border: var(--control-selected-border);
    }
  }
</style>
