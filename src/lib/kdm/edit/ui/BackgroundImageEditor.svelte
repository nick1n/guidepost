<script lang="ts">
  import Button from "#lib/components/ui/Button.svelte";
  import FilePicker from "#lib/components/ui/FilePicker.svelte";
  import Select from "#lib/components/ui/Select.svelte";
  import Slider from "#lib/components/ui/Slider.svelte";
  import { bodyTextColors, type Card } from "../model/card";
  import type { createBackgroundEditor } from "./background-editor.svelte.ts";
  interface Props extends Pick<Card, "bodyColor" | "bodyTextColor"> {
    editor: ReturnType<typeof createBackgroundEditor>;
  }

  let { bodyColor = $bindable(), bodyTextColor = $bindable(), editor }: Props = $props();
</script>

<div class="pair">
  <label>
    <span class="label-text">Body color</span>
    <input type="color" bind:value={bodyColor} />
  </label>
  <label>
    <span class="label-text">Body text color</span>
    <Select variant="dark" bind:value={bodyTextColor}>
      {#each Object.entries(bodyTextColors) as [value, label] (value)}
        <option {value}>{label}</option>
      {/each}
    </Select>
  </label>
</div>
<div class="image-picker">
  <span id="background-image-label">Background image</span>
  <FilePicker
    accept="image/*"
    onselect={editor.upload}
    dropHint="Or drop an image onto the button"
    filename={editor.image?.name}
    busy={editor.uploading}
    busyText="Loading background image…"
    aria-labelledby="background-image-action background-image-label"
  >
    <span id="background-image-action">{editor.image ? "Change image" : "Choose image"}</span>
  </FilePicker>
</div>
{#if editor.image}
  {const image = $derived(editor.image)}
  <div class="pair">
    {#each editor.controls as { field, label, min, max } (field)}
      <Slider {label} {min} {max} value={image[field]} unit="%" onvaluechange={(value) => editor.setImageControl(field, value)} />
    {/each}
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

  .label-text,
  #background-image-label {
    font-weight: var(--font-bold);
  }

  #background-image-label {
    font-size: var(--text-md);
  }

  .pair :global(.reset-image) {
    align-self: end;
  }
</style>
