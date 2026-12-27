<script lang="ts">
  import { unique } from "#lib/helpers.ts";
  import { names } from "#lib/gen/hunt-names.json";
  import Accordion from "#lib/components/ui/Accordion.svelte";
  import Button from "#lib/components/ui/Button.svelte";
  import Field from "#lib/components/ui/Field.svelte";
  import KdCheckbox from "#lib/components/ui/KdCheckbox.svelte";
  import SettingsSection from "#lib/components/ui/SettingsSection.svelte";
  import type { Snippet } from "svelte";
  import { getHuntPreferences } from "#lib/kdm/hunt-cards/preferences.svelte.ts";
  import { byId, cardDetails, cards, huntOptions, included, type Card } from "../cards.ts";
  import { sameConfig } from "../decks.ts";
  import { getTracksGame } from "../game.svelte.ts";

  import type { TrackPacks, ContentOption as OptionData } from "#lib/types/gen/kdm-track-packs.js";
  import packData from "../data/packs.json";

  const settings = packData as TrackPacks;
  const game = getTracksGame();
  const preferences = getHuntPreferences();
  const id = $props.id();
  let edit = $state.raw<typeof game.config>();
  let requested = $state.raw<typeof game.config>();
  const draft = $derived(edit ?? game.config);
  const expanded = cards.filter((card) => card.pack === 2);
  const additional = cards.filter((card) => card.pack === 5);
  const packs = $derived(
    settings.packs.map(({ id, title, help }) => {
      let value: string | undefined;
      if (id === 2) value = eligibility(expanded, "pack2");
      if (id === 5) value = eligibility(additional, "pack5");
      return { id: `pack${id}` as const, label: `Pack ${id}: ${title}`, help, value };
    }),
  );

  type SelectionKey = "expansions" | "extras" | "promos";
  type ContentOption =
    | (typeof huntOptions)[number]
    | {
        id: string;
        label: string;
        items: string[];
        key: SelectionKey;
        card?: Card;
      };

  const expansionOptions = $derived(
    game.expansions.flatMap<ContentOption>(({ id, label, owned }) => {
      const option: ContentOption = { id, items: [id], label: owned ? `${label} (owned)` : label, key: "expansions" };
      if (id !== "expansion-lonely-tree") return [option];
      return [option, { id: "object-of-desire", items: [id], label, key: "promos", card: byId.get("object-of-desire") }];
    }),
  );
  function contentOption({ id, label, items, key, card }: OptionData): ContentOption {
    const cardId = key === "promos" ? id : card;
    return {
      id,
      items,
      label: label ?? items.map((item) => names[item as keyof typeof names]).join(" + "),
      key,
      card: cardId ? byId.get(cardId) : undefined,
    };
  }
  const pillarOptions = settings.pillars.map(contentOption);
  const promoOptions = [...settings.promos.map(contentOption), ...huntOptions];
  const hasChanges = $derived(edit !== undefined && !sameConfig(comparableConfig(edit), comparableConfig(game.config)));
  const applied = $derived(requested !== undefined && requested === edit && sameConfig(requested, game.config));

  function comparableConfig(config: typeof game.config) {
    return {
      ...config,
      expansions: config.expansions.toSorted(),
      extras: config.extras.toSorted(),
      promos: config.promos.toSorted(),
    };
  }

  function eligibility(packCards: Card[], pack: "pack2" | "pack5") {
    const config = { ...draft, [pack]: true };
    const eligible = packCards.filter((card) => included(card, config)).length;
    return `${eligible}/${packCards.length} eligible`;
  }

  function optionIds({ id, key, card }: ContentOption) {
    return key === "extras" ? (card?.requires ?? [id]) : [id];
  }

  function selected(option: ContentOption) {
    const { key } = option;
    if (key === "hunt") return preferences.expansions[option.preference];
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
    for (const option of options) {
      if (option.key === "hunt" && preferences.expansions[option.preference] !== checked) {
        preferences.setExpansion(option.preference, checked);
      }
    }
  }

  function markOwned() {
    const options = [...expansionOptions, ...pillarOptions, ...promoOptions];
    const owned = options.filter((option) => {
      if (selected(option)) return false;
      if (option.key === "hunt") return preferences.ownsExpansion(option.preference);
      return option.items.every((item) => game.owns(item));
    });
    changeOptions(owned, true);
  }

  function setAllPacks(checked: boolean) {
    const next = { ...draft };
    for (const pack of packs) next[pack.id] = checked;
    edit = next;
  }

  function optionHelp(id: string) {
    if (id === "expansion-frogdog") return "Bog of Stench also needs Scout";
    const events = unique([
      ...additional.filter((card) => card.requires?.includes(id)).map((card) => card.title),
      ...expanded.filter((card) => card.expansion === id).map((card) => card.title),
    ]);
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
        <Field inline label={pack.label} id={`${id}-${pack.id}`} value={pack.value}>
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

  {@render contentSection("Expansions", expansionOptions)}
  {@render contentSection("Pillars", pillarOptions)}
  {@render contentSection("Promo/CE Events", promoOptions)}
  <Button class="full-width" disabled={!game.ready || game.busy || !game.collectionReady || !preferences.ready} onclick={markOwned}>
    Mark owned items
  </Button>
</div>

<SettingsSection title="Apply deck settings">
  <p>Omit enabled optional events from board setup.</p>
  <div class="buttons">
    <Button variant="primary" disabled={!hasChanges || !game.ready || game.busy} onclick={apply}>Apply</Button>
    <Button disabled={!hasChanges || game.busy} onclick={() => (edit = undefined)}>Cancel changes</Button>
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

{#snippet contentSection(title: string, options: ContentOption[])}
  {#snippet content()}
    <fieldset disabled={!game.ready || game.busy}>
      {#each options as option (option.id)}
        <Field inline label={option.label} id={`${id}-${option.id}`}>
          {#snippet help()}
            {option.card ? cardDetails(option.card, draft) : optionHelp(option.id)}
          {/snippet}
          {#snippet children({ id, describedBy })}
            <KdCheckbox
              {id}
              aria-describedby={describedBy}
              checked={selected(option)}
              disabled={option.key === "hunt" && !preferences.ready}
              onchange={(event) => changeOptions([option], event.currentTarget.checked)}
            />
          {/snippet}
        </Field>
      {/each}
    </fieldset>
  {/snippet}
  {@render selectableSection(
    title,
    options.filter(selected).length,
    options.length,
    (checked) => changeOptions(options, checked),
    content,
    options.some(({ key }) => key === "hunt") && !preferences.ready,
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
    margin-block: 0.5rem;
    padding-block-start: 0.5rem;
    border-block-start: var(--border-width) solid var(--grey-7);
  }

  .selectable-section {
    position: relative;

    &:last-of-type {
      margin-block-end: 0.5rem;
    }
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
  fieldset {
    display: grid;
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
