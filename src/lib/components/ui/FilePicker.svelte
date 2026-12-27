<script lang="ts">
  import { joinIds } from "#lib/helpers.ts";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import Button from "./Button.svelte";

  interface Props extends Omit<HTMLButtonAttributes, "onclick" | "onselect"> {
    accept: string;
    onselect: (file: File) => void;
    dropHint?: string;
    filename?: string;
    busy?: boolean;
    busyText?: string;
  }

  let {
    accept,
    onselect,
    children,
    dropHint,
    filename,
    busy = false,
    busyText,
    class: className,
    "aria-describedby": describedBy,
    ...button
  }: Props = $props();

  let input: HTMLInputElement;
  let dragging = $state(false);
  const hintId = $props.id();

  export function choose() {
    if (!button.disabled) input?.click();
  }

  function onchange(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) onselect(file);
  }

  function ondragover(event: DragEvent) {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = button.disabled ? "none" : "copy";
    dragging = !button.disabled;
  }

  function ondragleave(event: DragEvent) {
    if (event.currentTarget instanceof Node && event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) {
      return;
    }
    dragging = false;
  }

  function ondrop(event: DragEvent) {
    dragging = false;
    const file = event.dataTransfer?.files[0];
    if (!file) return;
    event.preventDefault();
    if (!button.disabled) onselect(file);
  }
</script>

{#if children}
  <Button
    {...button}
    class={[className, dragging && "file-picker-dragging"]}
    aria-busy={busy || button["aria-busy"]}
    aria-describedby={joinIds(describedBy, dropHint ? hintId : undefined)}
    onclick={choose}
    ondragover={dropHint ? ondragover : undefined}
    ondragleave={dropHint ? ondragleave : undefined}
    ondrop={dropHint ? ondrop : undefined}
  >
    {@render children()}
  </Button>
{/if}
<input type="file" {accept} bind:this={input} {onchange} hidden />
{#if dropHint}<span class="file-hint" id={hintId}>{dropHint}</span>{/if}
{#if busyText}<span class="file-status" role="status">{busy ? busyText : ""}</span>{/if}
{#if filename}<span class="file-name" title={filename}>{filename}</span>{/if}

<style>
  :global(.file-picker-dragging) {
    outline: var(--border-width) dashed var(--accent);
    outline-offset: var(--border-width);
  }
  .file-hint,
  .file-status {
    color: var(--muted-foreground);
    font-size: var(--text-sm);
  }
  .file-status {
    min-block-size: 1lh;
  }
  .file-name {
    display: -webkit-box;
    overflow: hidden;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }
</style>
