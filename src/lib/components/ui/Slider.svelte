<script lang="ts">
  import Field from "./Field.svelte";

  interface Props {
    label: string;
    value: number;
    min?: number;
    max?: number;
    step?: number;
    unit?: string;
    onvaluechange: (value: number) => void;
  }

  let { label, value, min = 0, max = 100, step = 1, unit = "", onvaluechange }: Props = $props();
</script>

<Field {label} value={`${value}${unit}`}>
  {#snippet children({ id })}
    <input {id} type="range" {min} {max} {step} {value} oninput={(event) => onvaluechange(event.currentTarget.valueAsNumber)} />
  {/snippet}
</Field>
