<script module lang="ts">
  import { capitalize, pluralize } from "#lib/helpers.ts";
  import { modelScales, type ModelScale } from "#lib/kdm-data.ts";

  const scaleList = new Intl.ListFormat("en");

  export function scaleTitle(scales: readonly string[]) {
    const names = scales.map((scale) => (scale.toLowerCase() === "xl" ? "Painter's (XL)" : capitalize(scale)));
    const label = pluralize(names.length, "Model scale");
    return `${label}: ${scaleList.format(names)}`;
  }

  export function steppedTickEnd(index: number, inset: number) {
    const mini = inset + 3 + 4;
    const xl = 20 - inset;
    return mini + ((xl - mini) * index) / (modelScales.length - 1);
  }
</script>

<script lang="ts">
  interface Props {
    scales: readonly ModelScale[];
    size?: number;
    flipped?: boolean;
  }

  let { scales, size = 20, flipped = false }: Props = $props();
</script>

<svg width={size} height={size} viewBox="0 -0.5 20 20" stroke="var(--grey-6)" stroke-width="2" stroke-linecap="round" aria-hidden="true">
  <path d="M1 2v15" />
  {#each modelScales as scale, index (scale)}
    {const active = $derived(scales.includes(scale))}
    {const y = $derived(flipped ? 2 + index * 3 : 17 - index * 3)}
    <line x1="4" x2={steppedTickEnd(index, 1)} y1={y} y2={y} stroke={active ? "var(--color-model-scale)" : undefined} />
  {/each}
</svg>
