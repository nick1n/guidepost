<script lang="ts">
  import Field from "#lib/components/ui/Field.svelte";
  import Button from "#lib/components/ui/Button.svelte";
  import Select from "#lib/components/ui/Select.svelte";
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
    <Button
      aria-busy={editor.uploading}
      aria-labelledby="background-image-action background-image-label"
      onclick={() => imageInput?.click()}
    >
      <span id="background-image-action">{editor.image ? "Change image" : "Choose image"}</span>
    </Button>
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
    <Field {label} value={image[field] + "%"}>
      {#snippet children({ id })}
        <input
          {id}
          type="range"
          {min}
          {max}
          value={image[field]}
          aria-label={label}
          oninput={(event) => editor.setImageControl(field, event.currentTarget.valueAsNumber)}
        />
      {/snippet}
    </Field>
  {/snippet}
  <div class="pair">
    {@render slider(horizontal)}
    {@render slider(vertical)}
    {@render slider(scale)}
    {@render slider(opacity)}
    <Button class="reset-image" onclick={editor.reset}>Reset image</Button>
    <Button variant="destructive" onclick={editor.remove}>Remove image</Button>
  </div>
{/if}

<style>
  label {
    display: grid;
    align-content: start;
  }

  .pair {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
    gap: 0.75rem;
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

  .pair :global(.reset-image) {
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
