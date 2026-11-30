<script lang="ts">
  import Select from "#lib/components/Select.svelte";
  import { bodyTextColors, type Card } from "../card-model";
  import type { createBackgroundEditor } from "./background-editor.svelte.ts";
  let {
    bodyColor = $bindable(),
    bodyTextColor = $bindable(),
    editor,
  }: Pick<Card, "bodyColor" | "bodyTextColor"> & { editor: ReturnType<typeof createBackgroundEditor> } = $props();
  let imageInput: HTMLInputElement;
</script>

<div class="pair">
  <label>
    Body color
    <input type="color" bind:value={bodyColor} />
  </label>
  <label>
    Body text color
    <Select variant="dark" bind:value={bodyTextColor}>
      {#each Object.entries(bodyTextColors) as [value, label] (value)}
        <option {value}>{label}</option>
      {/each}
    </Select>
  </label>
</div>
<div class="pair image-file">
  <div class="image-picker">
    <span id="background-image-label">Background image</span>
    <button
      type="button"
      aria-busy={editor.uploading}
      aria-labelledby="background-image-action background-image-label"
      onclick={() => imageInput?.click()}
    >
      <span id="background-image-action">{editor.image ? "Change image" : "Choose image"}</span>
    </button>
    <input type="file" accept="image/*" bind:this={imageInput} onchange={editor.upload} hidden />
    <span class="upload-status" role="status">{editor.uploading ? "Loading background image…" : ""}</span>
  </div>
  {#if editor.image}
    <span class="image-filename" title={editor.image.name}>{editor.image.name}</span>
  {/if}
</div>
{#if editor.image}
  {@const image = editor.image}
  {@const [horizontal, vertical, scale, opacity] = editor.controls}
  {#snippet slider({ field, label, min, max }: (typeof editor.controls)[number])}
    <label>
      {label} ({image[field]}%)
      <input
        type="range"
        {min}
        {max}
        value={image[field]}
        aria-label={label}
        oninput={(event) => editor.setImageControl(field, event.currentTarget.valueAsNumber)}
      />
    </label>
  {/snippet}
  <div class="pair">
    {@render slider(horizontal)}
    {@render slider(vertical)}
    {@render slider(scale)}
    {@render slider(opacity)}
    <button class="reset-image" type="button" onclick={editor.reset}>Reset image</button>
    <button class="remove-image" type="button" onclick={editor.remove}>Remove image</button>
  </div>
{/if}

<style>
  button {
    min-inline-size: var(--size-control);
    min-block-size: var(--size-control);
    padding: 0.5rem 1rem;
    border: var(--border-width) solid var(--grey-4);
    border-radius: var(--radius-control);
    background: var(--panel);
    color: var(--foreground);
    font-weight: var(--font-bold);
    transition: var(--transition-colors);

    &:hover {
      background: var(--card);
    }
  }

  .remove-image {
    border-color: var(--destructive);
    background: var(--red-8);

    &:is(:hover, :focus-visible) {
      background: var(--red-7);
    }
  }

  .pair {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
    gap: 0.75rem;
  }

  label {
    display: grid;
    align-content: start;
    font-size: var(--text-md);
    cursor: pointer;
  }

  input:not([type="checkbox"], [type="range"]) {
    inline-size: 100%;
    min-block-size: var(--size-control);
    padding: 0.5rem 0.625rem;
    border: var(--border-width) solid var(--grey-4);
    border-radius: var(--radius-control);
    background: var(--background);
    font: inherit;
    font-size: 1rem;
    user-select: text;
  }

  input[type="color"] {
    cursor: pointer;
  }

  input[type="range"] {
    inline-size: 100%;
    min-block-size: var(--size-control);
  }

  .image-picker {
    display: grid;
    align-content: start;
  }

  .upload-status {
    min-block-size: 1lh;
    color: var(--muted-foreground);
    font-size: var(--text-sm);
  }

  #background-image-label {
    font-size: var(--text-md);
  }

  .image-file {
    align-items: center;
  }

  .reset-image {
    align-self: end;
  }

  .image-filename {
    display: -webkit-box;
    overflow: hidden;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }
</style>
