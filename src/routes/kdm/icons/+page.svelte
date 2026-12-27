<script module lang="ts">
  import { capitalize, normalizeSearch } from "#lib/helpers.ts";
  import { KD_ICONS, type KdIconName } from "#lib/constants.ts";

  type Group = {
    id: string;
    label: string;
    icons: KdIconName[];
  };

  const groupLabels: Record<string, string> = {
    other: "Other",
  };
  const groupOverrides: Partial<Record<KdIconName, string>> = {
    armor: "armor",
    deck: "deck",
  };
  const otherIcons = new Set<KdIconName>(["lantern-small", "milestone-filled", "persistent-injury"]);
  const labelIcons = ["armor", "deck"] as const;
  const deckLabels = ["AI", "C", "D", "FA", "K", "P", "R", "T"] as const;
  const groupedIcons = new Map<string, KdIconName[]>();

  for (const icon of Object.keys(KD_ICONS).sort((a, b) => a.localeCompare(b)) as KdIconName[]) {
    const fallback = !otherIcons.has(icon) && icon.includes("-") ? icon.split("-", 1)[0] : "other";
    const group = groupOverrides[icon] ?? fallback;
    const entries = groupedIcons.get(group) ?? [];
    entries.push(icon);
    groupedIcons.set(group, entries);
  }

  const iconGroups: Group[] = Array.from(groupedIcons, ([id, icons]) => ({
    id,
    label: groupLabels[id] ?? capitalize(id),
    icons,
  })).sort((a, b) => a.label.localeCompare(b.label));
  const iconCount = Object.keys(KD_ICONS).length;
</script>

<script lang="ts">
  import Header from "#lib/app/Header.svelte";
  import KdIcon from "#lib/components/KdIcon.svelte";
  import CopyField from "#lib/components/ui/CopyField.svelte";

  let query = $state("");
  let iconLabel = $state("10");
  let iconNum = $derived(/^\d{1,2}$/.test(iconLabel) ? Number(iconLabel) : undefined);
  let visibleGroups = $derived.by(() => {
    const normalizedQuery = normalizeSearch(query);
    if (!normalizedQuery) return iconGroups;

    return iconGroups
      .map((group) => ({ ...group, icons: group.icons.filter((icon) => icon.includes(normalizedQuery)) }))
      .filter((group) => group.icons.length);
  });

  function oninput(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    iconLabel = input.value
      .replace(/[^a-z0-9]/gi, "")
      .slice(0, 2)
      .toUpperCase();
    input.value = iconLabel;
  }
</script>

{#snippet iconCopyField(icon: KdIconName, label = "")}
  {const name = $derived(label ? `${icon} ${label}` : icon)}
  {const shortcode = $derived(label ? `${icon}-${label.toLowerCase()}` : icon)}
  <span class="glyph-watermark" aria-hidden="true">{KD_ICONS[icon]}</span>
  <CopyField
    text={`:${shortcode}:`}
    label={`${name} shortcode`}
    copyLabel={`Copy ${name} shortcode`}
    successMessage="Icon shortcode copied."
  />
{/snippet}

<svelte:head>
  <title>Guidepost | KD Icons font test</title>
  <meta name="description" content="A reference for the named KD Icons font glyphs." />
</svelte:head>

<main class="scrollbar-stable">
  <Header title="KD Icons" subtitle={`${iconCount} named icons, grouped and listed.`} />

  <label class="filter">
    <span>Filter icons</span>
    <input bind:value={query} type="search" placeholder="Search by name" />
  </label>

  <section aria-labelledby="icon-labels">
    <h2 id="icon-labels">Icon labels</h2>
    <p>Add up to two letters or numbers on top of the armor and deck icons.</p>
    <label class="label-input">
      <span>Custom Icon</span>
      <input value={iconLabel} {oninput} type="text" maxlength="2" inputmode="text" pattern={"[A-Za-z0-9]{0,2}"} />
    </label>
    <ul class="label-previews">
      {#each labelIcons as icon, i (icon)}
        <li>
          <KdIcon
            i={icon}
            num={i === 0 ? iconNum : undefined}
            text={i === 1 || iconNum === undefined ? iconLabel : undefined}
            label={`${icon} ${iconLabel || "without a label"}`}
            class="label-preview"
          />
          {@render iconCopyField(icon, iconLabel)}
        </li>
      {/each}
    </ul>
  </section>

  {#each visibleGroups as { id, label, icons } (id)}
    <section class={id} aria-labelledby={id}>
      <h2 {id}>{label}</h2>
      {#if id === "deck"}
        <ul class="deck-labels">
          {#each deckLabels as text (text)}
            <li>
              <KdIcon i="deck" {text} label={`deck ${text}`} />
              {@render iconCopyField("deck", text)}
            </li>
          {/each}
        </ul>
      {/if}
      <ul>
        {#each icons as i (i)}
          <li>
            <KdIcon {i} label={i} />
            {@render iconCopyField(i)}
          </li>
        {/each}
      </ul>
    </section>
  {:else}
    <p class="empty">No icons match “{query}”.</p>
  {/each}
</main>

<style>
  main {
    max-inline-size: 76rem;
    margin-inline: auto;
    padding-block-end: 1rem;
  }

  section {
    margin-block: 2rem;
  }

  h2 {
    margin-block-end: 0.75rem;
    color: var(--muted-foreground);
    font-weight: var(--font-bold);
    font-size: var(--text-lg);
    font-family: var(--font-display);
  }

  .filter {
    display: grid;
    max-inline-size: 22rem;
    margin-block-start: 1rem;
    gap: 0.25rem;
    color: var(--muted-foreground);
    font-weight: var(--font-bold);
  }

  .label-input {
    display: grid;
    max-inline-size: 8rem;
    margin-block: 1rem;
    gap: 0.25rem;
    color: var(--muted-foreground);
    font-weight: var(--font-bold);
  }

  input {
    padding: 0.5rem;
    border: var(--border-width) solid var(--color-divider);
    border-radius: var(--radius-control);
    background: var(--panel);
    color: var(--foreground);
    font: inherit;
  }

  .empty {
    margin-block: 2rem;
  }

  p {
    color: var(--muted-foreground);
  }

  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 12rem), 1fr));
    gap: 0.5rem;
  }

  .label-previews {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 10.5rem), 1fr));
    max-inline-size: 24.5rem;
  }

  .deck-labels {
    margin-block-end: 0.5rem;
  }

  .label-previews :global(.label-preview) {
    margin-block: 0.625rem;
    font-size: 5rem;
  }

  li {
    display: grid;
    position: relative;
    grid-template-columns: minmax(0, 1fr);
    padding: 0.5rem;
    gap: 0.5rem;
    border: var(--border-width) solid var(--color-divider);
    border-radius: var(--radius-card);
    background: var(--panel);
  }

  li :global(.kd-icon) {
    justify-self: center;
    min-block-size: 3rem;
    color: var(--foreground);
    font-size: 3rem;
  }

  .monster li :global(.kd-icon) {
    min-block-size: 11rem;
    font-size: 11rem;
  }

  .glyph-watermark {
    position: absolute;
    inset-block-start: 0.5rem;
    inset-inline-start: 0.75rem;
    font-family: monospace;
    opacity: 0.25;
  }
</style>
