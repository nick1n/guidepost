<script lang="ts">
  import { resolve } from "$app/paths";
  import ModelScaleIcon, { scaleTitle, steppedTickEnd } from "#lib/kdm/ui/ModelScaleIcon.svelte";
  import ModelScaleStudy from "./ModelScaleStudy.svelte";

  const directionSamples = [
    { label: "Mini", scales: ["mini"] },
    { label: "Tiny + Small", scales: ["tiny", "small"] },
    { label: "Mini + Medium", scales: ["mini", "medium"] },
    { label: "Large", scales: ["large"] },
    { label: "XL", scales: ["xl"] },
  ] as const;
  const sixTicks = ["Mini", "Tiny", "Small", "Medium", "Large", "XL"] as const;
  type Tick = (typeof sixTicks)[number];
  const pairs: Tick[][] = [
    ["Mini", "XL"],
    ["Small", "Medium"],
    ["Tiny", "Large"],
  ];
  const original = { inset: 2, mark: "--color-model-scale", guide: "--grey-6" };
  const spineStudies = [
    { ...original, label: "Current", shape: "steps", inset: 1 },
    { ...original, label: "Spine dots", shape: "dots", inset: 1 },
    { ...original, label: "Joined bars", shape: "joined", inset: 1 },
  ] as const;
  const spinePairs: Tick[][] = [
    ["Mini", "Medium"],
    ["Tiny", "Small"],
    ["Large", "XL"],
  ];
  const rulers = [
    { ...original, label: "Full width", shape: "steps", inset: 1 },
    { ...original, label: "Stepped ticks", shape: "steps" },
    { ...original, label: "Narrow rose", shape: "steps", inset: 3 },
    { label: "Narrow blush", shape: "steps", inset: 3, mark: "--red-0", guide: "--grey-5" },
    { label: "Narrow coral", shape: "steps", inset: 3, mark: "--red-2", guide: "--grey-7" },
    { ...original, label: "Slim rose", shape: "steps", inset: 4 },
    { ...original, label: "Flat base", shape: "base" },
    { ...original, label: "Open spine", shape: "open" },
    { ...original, label: "Two groups of three", shape: "groups" },
  ] as const;

  const combinations = [
    { label: "Tiny + small", scales: ["tiny", "small"] },
    { label: "Small + medium", scales: ["small", "medium"] },
    { label: "Tiny + large", scales: ["tiny", "large"] },
  ] as const;
  const studies = [
    { variant: "spine", label: "Ice blue", mark: "--blue-1", guide: "--blue-4" },
    { variant: "spine", label: "Sage green", mark: "--green-1", guide: "--green-4" },
    { variant: "spine", label: "Dusty rose", mark: "--red-1", guide: "--red-4" },
    { variant: "spine", label: "Slate and blue", mark: "--blue-2", guide: "--grey-4" },
    { variant: "slots", label: "Highlighted ticks", mark: "--blue-1", guide: "--grey-5" },
    { variant: "lucide", label: "Layered Lucide pawns", mark: "--blue-1", guide: "--blue-4" },
    { variant: "game-icons", label: "Layered Game Icons pawns", mark: "--blue-1", guide: "--blue-4" },
  ] as const;
  const tickStudies = [
    { variant: "slots", label: "Green ticks", mark: "--green-1", guide: "--green-4" },
    { variant: "slots", label: "Rose ticks", mark: "--red-1", guide: "--red-4" },
    { variant: "square-ticks", label: "Square / ice blue", mark: "--blue-1", guide: "--blue-4" },
    { variant: "square-ticks", label: "Square / sage green", mark: "--green-1", guide: "--grey-4" },
    { variant: "square-ticks", label: "Square / dusty rose", mark: "--red-1", guide: "--red-4" },
    { variant: "square-dots", label: "Square dots / pale blue", mark: "--blue-1", guide: "--grey-4" },
    { variant: "square-bands", label: "Full-width bands / ice blue", mark: "--blue-1", guide: "--blue-4" },
    { variant: "square-bands", label: "Full-width bands / sage green", mark: "--green-1", guide: "--grey-4" },
    { variant: "square-bands", label: "Full-width bands / dusty rose", mark: "--red-1", guide: "--red-4" },
  ] as const;
  const slateStudies = [
    { variant: "wide-slots", label: "Slate / ice blue", mark: "--blue-0", guide: "--grey-5" },
    { variant: "wide-slots", label: "Slate / pale green", mark: "--green-0", guide: "--grey-5" },
    { variant: "wide-slots", label: "Slate / pale rose", mark: "--red-0", guide: "--grey-5" },
    { variant: "wide-slots", label: "Slate / pearl", mark: "--grey-0", guide: "--grey-5" },
  ] as const;
</script>

<svelte:head>
  <title>Model scales | Guidepost</title>
</svelte:head>

<main>
  <a href={resolve("/")}>Back to Guidepost</a>
  <h1>Model scales</h1>

  <p>Each pair shows the icon at edition size (20 px) and enlarged (48 px).</p>
  <section aria-labelledby="spine-marks">
    <h2 id="spine-marks">Selected scales on the spine</h2>
    {@render rulerComparison(spineStudies, spinePairs)}
  </section>
  <section aria-labelledby="direction">
    <h2 id="direction">Ruler direction</h2>
    <table class="studies">
      <thead>
        <tr>
          <th scope="col">Scale</th>
          <th scope="col">XL at top</th>
          <th scope="col">XL at bottom</th>
        </tr>
      </thead>
      <tbody>
        {#each directionSamples as { label, scales } (label)}
          <tr>
            <th scope="row">{label}</th>
            {#each [false, true] as flipped (flipped)}
              <td>
                <span class="study-preview" title={scaleTitle(scales)}>
                  <ModelScaleIcon {scales} {flipped} />
                  <ModelScaleIcon {scales} {flipped} size={48} />
                </span>
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </section>
  <section aria-labelledby="six-ticks">
    <h2 id="six-ticks">Six-tick rulers</h2>
    <p>Read from the bottom up ({sixTicks.join(", ")}).</p>
    {@render rulerComparison(rulers, pairs)}
  </section>
  {#snippet rulerComparison(rows: typeof rulers | typeof spineStudies, samples: Tick[][])}
    <table class="studies">
      <thead>
        <tr>
          <th scope="col">Style</th>
          {#each samples as pair (pair)}<th scope="col">{pair.join(" + ")}</th>{/each}
        </tr>
      </thead>
      <tbody>
        {#each rows as { label, shape, inset, mark, guide } (label)}
          {@const grouped = shape === "groups"}
          {@const stepped = shape === "steps" || shape === "dots" || shape === "joined"}
          <tr>
            <th scope="row">{label}</th>
            {#each samples as pair (pair)}
              <td>
                <span class="study-preview" title={scaleTitle(pair)}>
                  {#each [20, 48] as size (size)}
                    <svg
                      width={size}
                      height={size}
                      viewBox="0 -0.5 20 20"
                      stroke={`var(${guide})`}
                      stroke-width="2"
                      stroke-linecap="round"
                      aria-hidden="true"
                    >
                      <path d={grouped ? "M2 1v18" : `M${inset} 2v15`} />
                      {#each sixTicks as tick, index (tick)}
                        {@const active = pair.includes(tick)}
                        {@const base = shape === "base" && index === 0}
                        {@const offset = index < 3 ? 1 : -1}
                        {@const y = 17 - index * 3 + (grouped ? offset : 0)}
                        {@const end = stepped ? steppedTickEnd(index, inset) : 9}
                        {#if active && shape === "dots"}
                          <circle cx={inset} cy={y} r="1" fill={`var(${mark})`} stroke="none" />
                        {/if}
                        {#if active && shape === "joined"}
                          <path d={`M0 ${y - 1}H${end}a1 1 0 0 1 0 2H0Z`} fill={`var(${mark})`} stroke="none" />
                        {:else}
                          <line
                            x1={base || shape === "open" ? inset : inset + 3}
                            x2={!stepped && (active || base) ? 20 - inset : end}
                            y1={y}
                            y2={y}
                            stroke={active ? `var(${mark})` : undefined}
                          />
                        {/if}
                      {/each}
                    </svg>
                  {/each}
                </span>
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  {/snippet}
  <section aria-labelledby="slate-studies">
    <h2 id="slate-studies">Wide slate rulers</h2>
    {@render comparison(slateStudies)}
  </section>
  <section aria-labelledby="tick-studies">
    <h2 id="tick-studies">Highlighted tick studies</h2>
    {@render comparison(tickStudies)}
  </section>
  <section aria-labelledby="single-ruler">
    <h2 id="single-ruler">Multi-scale icons</h2>
    {@render comparison(studies)}
  </section>
</main>

{#snippet comparison(rows: typeof studies | typeof tickStudies | typeof slateStudies)}
  <table class="studies">
    <thead>
      <tr>
        <th scope="col">Style</th>
        {#each combinations as combination (combination.label)}<th scope="col">{combination.label}</th>{/each}
      </tr>
    </thead>
    <tbody>
      {#each rows as { variant, label, mark, guide } (label)}
        <tr>
          <th scope="row">{label}</th>
          {#each combinations as combination (combination.label)}
            <td>
              <span
                class="study-preview"
                title={scaleTitle(combination.scales)}
                style:--scale-mark={`var(${mark})`}
                style:--scale-guide={`var(${guide})`}
              >
                <ModelScaleStudy scales={combination.scales} {variant} --size-icon="20px" />
                <ModelScaleStudy scales={combination.scales} {variant} --size-icon="48px" />
              </span>
            </td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
{/snippet}

<style>
  main {
    max-inline-size: 48rem;
    margin-inline: auto;
    padding: 2rem 1rem;
  }

  a {
    color: var(--muted-foreground);

    &:is(:hover, :focus-visible) {
      color: var(--accent);
    }
  }

  h1 {
    margin-block: 1.5rem 2rem;
    font-weight: var(--font-bold);
    font-size: var(--text-2xl);
    font-family: var(--font-display);
  }

  section {
    margin-block: 2rem;
  }

  h2 {
    margin-block-end: 1rem;
    color: var(--muted-foreground);
    font-size: var(--text-md);
  }

  table {
    inline-size: 100%;
    border-collapse: collapse;
    background: var(--card);
    table-layout: fixed;
  }

  p {
    margin-block-end: 1rem;
    color: var(--muted-foreground);
    font-size: var(--text-md);
  }

  .study-preview {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
  }

  th,
  td {
    padding: 0.75rem 0.25rem;
    text-align: center;
  }

  th {
    color: var(--muted-foreground);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }
</style>
