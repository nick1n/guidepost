<script lang="ts">
  import Accordion from "#lib/components/ui/Accordion.svelte";
  import Button from "#lib/components/ui/Button.svelte";
  import Field from "#lib/components/ui/Field.svelte";
  import KdCheckbox from "#lib/components/ui/KdCheckbox.svelte";
  import SettingsSection from "#lib/components/ui/SettingsSection.svelte";
  import { onMount, type Snippet } from "svelte";
  import { getHuntPreferences } from "../preferences.svelte.ts";
  import { byId, cards, included, names, pillars, type Card } from "./cards.ts";
  import { getTracksGame } from "./game.svelte.ts";

  const game = getTracksGame();
  const preferences = getHuntPreferences();
  const id = $props.id();
  let edit = $state.raw<typeof game.config>();
  let requested = $state.raw<typeof game.config>();
  onMount(() => {
    void game.ensure();
  });
  const draft = $derived(edit ?? game.config);
  const expanded = cards.filter((card) => card.pack === 2);
  const additional = cards.filter((card) => card.pack === 5);
  const eligibleExpanded = $derived(expanded.filter((card) => included(card, { ...draft, pack2: true })).length);
  const eligibleAdditional = $derived(additional.filter((card) => included(card, { ...draft, pack5: true })).length);
  const packs = $derived([
    { id: "pack1", label: "Pack 1: Hunter's Tales", help: "Evolving hunts using only core game content." },
    {
      id: "pack2",
      label: "Pack 2: Expanded Horizons",
      help: "Adds events from your selected expansions.",
      value: `${eligibleExpanded}/${expanded.length} eligible`,
    },
    { id: "pack3", label: "Pack 3: Shifting Plains", help: "Vivid dreams, nightmares, and hidden doors." },
    { id: "pack4", label: "Pack 4: Strange Lands", help: "Explore ruined settlements and hidden passages." },
    {
      id: "pack5",
      label: "Pack 5: Additional Events",
      help: "Vermin, hazards, and rare finds.",
      value: `${eligibleAdditional}/${additional.length} eligible`,
    },
  ] as const);

  type SelectionKey = "expansions" | "extras" | "promos";
  interface ContentOption {
    id: string;
    label: string;
    key: SelectionKey | "gregalopeCE";
    card?: Card;
  }

  const expansionOptions = $derived(
    game.expansions.flatMap<ContentOption>(({ id, label, owned }) => {
      const option: ContentOption = { id, label: owned ? `${label} (owned)` : label, key: "expansions" };
      if (id !== "expansion-lonely-tree") return [option];
      return [option, { id: "object-of-desire", label, key: "promos", card: byId.get("object-of-desire") }];
    }),
  );
  const pillarOptions = pillars.flatMap<ContentOption>(({ id, label, promoId }) => {
    const options: ContentOption[] = [];
    if (id !== "percival") options.push({ id, label, key: "extras" });
    if (promoId) options.push({ id: promoId, label, key: "promos", card: byId.get(promoId) });
    return options;
  });
  const promoOptions: ContentOption[] = [
    { id: "wall", label: "Before the Wall + Beyond the Wall", key: "extras", card: byId.get("burial-chamber-of-the-hero") },
    { id: "doll", label: "Doll", key: "extras", card: byId.get("the-doll") },
    { id: "zelda", label: "Early Survivor - Zelda", key: "extras", card: byId.get("golden-dagger") },
    { id: "lunar-twilight-knight", label: "Lunar Twilight Knight", key: "extras", card: byId.get("exquisite-aroma") },
    { id: "85A", label: "Devil Satan", key: "promos", card: byId.get("85A") },
    { id: "78/beta", label: "Great Game Hunter - Bravado Beta", key: "promos", card: byId.get("78/beta") },
    { id: "sword-in-the-stone", label: "White Speaker - Sword Hunter", key: "promos", card: byId.get("sword-in-the-stone") },
    { id: "gregalope", label: "Gregalope Community Edition", key: "gregalopeCE", card: byId.get("38/ce") },
  ];
  const applied = $derived(requested === edit && Boolean(requested) && JSON.stringify(requested) === JSON.stringify(game.config));

  function optionIds({ id, key, card }: ContentOption) {
    return key === "extras" ? (card?.requires ?? [id]) : [id];
  }

  function selected(option: ContentOption) {
    const { key } = option;
    if (key === "gregalopeCE") return preferences.expansions.gregalopeCE;
    return optionIds(option).every((id) => draft[key].includes(id));
  }

  function changeOptions(options: ContentOption[], checked: boolean) {
    const next = { ...draft };
    let changesDraft = false;
    for (const key of ["expansions", "extras", "promos"] as const) {
      const ids = options.filter((option) => option.key === key).flatMap(optionIds);
      if (!ids.length) continue;
      const remaining = next[key].filter((value) => !ids.includes(value));
      next[key] = checked ? [...remaining, ...ids] : remaining;
      changesDraft = true;
    }
    if (changesDraft) edit = next;
    if (options.some(({ key }) => key === "gregalopeCE") && preferences.expansions.gregalopeCE !== checked) {
      preferences.setExpansion("gregalopeCE", checked);
    }
  }

  function setAllPacks(checked: boolean) {
    const next = { ...draft };
    for (const pack of packs) next[pack.id] = checked;
    edit = next;
  }

  function cardDetails(card: Card) {
    const details: string[] = card.track ? [names[card.track]] : [];
    if (card.pack) details.push(`Pack ${card.pack}`);
    if (card.replaces) details.push(`replaces ${card.replaces}`);
    return details.join(", ");
  }

  function optionHelp(id: string) {
    if (id === "expansion-frogdog") return "Bog of Stench also needs Scout";
    const events = [
      ...new Set([
        ...additional.filter((card) => card.requires?.includes(id)).map((card) => card.title),
        ...expanded.filter((card) => card.expansion === id).map((card) => card.title),
      ]),
    ];
    return events.length > 2 ? `${events[0]} + ${events.length - 1} more` : events.join(" + ");
  }

  function apply() {
    requested = draft;
    game.apply(draft);
  }
</script>

{#if game.error}<p role="alert">{game.error}</p>{/if}
<div class="content-sections">
  {#snippet eventPacks()}
    <fieldset disabled={!game.ready || game.busy}>
      {#each packs as pack (pack.id)}
        <Field inline label={pack.label} id={`${id}-${pack.id}`} value={"value" in pack ? pack.value : undefined}>
          {#snippet help()}{pack.help}{/snippet}
          {#snippet children({ id, describedBy })}
            <KdCheckbox
              {id}
              aria-describedby={describedBy}
              checked={draft[pack.id]}
              onchange={(event) => (edit = { ...draft, [pack.id]: event.currentTarget.checked })}
            />
          {/snippet}
        </Field>
      {/each}
    </fieldset>
  {/snippet}
  {@render selectableSection("Event packs", packs.filter((pack) => draft[pack.id]).length, packs.length, setAllPacks, eventPacks)}

  {#snippet ownedExpansions()}
    <Button onclick={() => (edit = { ...draft, expansions: game.expansions.filter(({ owned }) => owned).map(({ id }) => id) })}>
      Use owned expansions
    </Button>
  {/snippet}
  {@render contentSection("Expansions", expansionOptions, ownedExpansions)}
  {@render contentSection("Pillars", pillarOptions)}
  {@render contentSection("Promo/CE Events", promoOptions)}
</div>

<SettingsSection title="Apply deck settings">
  <p>Omit enabled optional events from board setup.</p>
  <div class="buttons">
    <Button variant="primary" disabled={!edit || applied || !game.ready || game.busy} onclick={apply}>Apply</Button>
    <Button disabled={!edit || applied || game.busy} onclick={() => (edit = undefined)}>Cancel changes</Button>
  </div>
  <p class="feedback" role="status">{applied ? "Deck settings saved." : ""}</p>
</SettingsSection>

<SettingsSection title="Manage decks">
  <div class="deck-actions">
    <Button disabled={!game.ready || game.busy} onclick={() => game.exportSheets()}>Export tracker sheets</Button>
    <Button variant="destructive" disabled={!game.ready || game.busy} onclick={() => game.reset()}>Reset decks</Button>
  </div>
</SettingsSection>

{#snippet selectableSection(
  title: string,
  selected: number,
  total: number,
  select: (checked: boolean) => void,
  content: Snippet,
  disabled = false,
)}
  <div class="selectable-section">
    <div class="section-checkbox">
      <KdCheckbox
        aria-label={`Select all: ${title}`}
        checked={selected === total}
        indeterminate={selected > 0 && selected < total}
        disabled={disabled || !game.ready || game.busy}
        onchange={(event) => select(event.currentTarget.checked)}
      />
    </div>
    <Accordion {title} detail={`${selected} selected`}>
      {@render content()}
    </Accordion>
  </div>
{/snippet}

{#snippet contentSection(title: string, options: ContentOption[], footer?: Snippet)}
  {#snippet content()}
    <fieldset disabled={!game.ready || game.busy}>
      {#each options as option (option.id)}
        <Field inline label={option.label} id={`${id}-${option.id}`}>
          {#snippet help()}
            {#if option.card}
              <span class="event-help">{option.card.title}<br />{cardDetails(option.card)}</span>
            {:else}
              {optionHelp(option.id)}
            {/if}
          {/snippet}
          {#snippet children({ id, describedBy })}
            <KdCheckbox
              {id}
              aria-describedby={describedBy}
              checked={selected(option)}
              disabled={option.key === "gregalopeCE" && !preferences.ready}
              onchange={(event) => changeOptions([option], event.currentTarget.checked)}
            />
          {/snippet}
        </Field>
      {/each}
      {@render footer?.()}
    </fieldset>
  {/snippet}
  {@render selectableSection(
    title,
    options.filter(selected).length,
    options.length,
    (checked) => changeOptions(options, checked),
    content,
    options.some(({ key }) => key === "gregalopeCE") && !preferences.ready,
  )}
{/snippet}

<style>
  .content-sections {
    --accordion-color: var(--foreground);
    --accordion-hover-inset-start: var(--space-menu, 0px);
    --accordion-padding: 0.25rem 0 0.25rem 1.75rem;
    --accordion-detail-align: center;
    --accordion-title-font-family: var(--font-display);
    --accordion-title-font-size: var(--text-lg);
    --accordion-title-font-weight: var(--font-bold);
  }
  .content-sections:not(:first-child) {
    margin-block: 0.75rem;
    padding-block-start: 0.75rem;
    border-block-start: var(--border-width) solid var(--grey-7);
  }

  .selectable-section {
    position: relative;
  }
  .section-checkbox {
    display: grid;
    z-index: 1;
    position: absolute;
    align-items: center;
    min-block-size: var(--size-control);
    inset-block-start: 0;
    inset-inline-start: 0;
  }
  .event-help {
    display: block;
    padding-block-end: 0.5rem;
  }
  fieldset {
    display: grid;
  }
  fieldset > :global(* + :not(:has(input[type="checkbox"]) + :has(input[type="checkbox"]))) {
    margin-block-start: 0.625rem;
  }
  p {
    color: var(--muted-foreground);
    font-size: var(--text-sm);
    line-height: var(--line-height-snug);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .deck-actions {
    display: grid;
    gap: 0.5rem;
  }
  .feedback {
    min-block-size: 1.25rem;
  }
</style>
