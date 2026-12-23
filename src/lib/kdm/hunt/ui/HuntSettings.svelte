<script lang="ts">
  import Field from "#lib/components/ui/Field.svelte";
  import KdCheckbox from "#lib/components/ui/KdCheckbox.svelte";
  import { createHashRoute } from "#lib/app/navigation/hash-route.svelte.ts";
  import { huntHash } from "../url.ts";
  import { getHuntPreferences } from "#lib/kdm/hunt-cards/preferences.svelte.ts";
  import Select from "#lib/components/ui/Select.svelte";
  import SettingsSection from "#lib/components/ui/SettingsSection.svelte";
  import { huntArtwork, huntArtworkIds } from "#lib/kdm/hunt-cards/artwork.ts";
  import { cardDetails, huntOptions } from "#lib/kdm/tracks/cards.ts";

  const preferences = getHuntPreferences();
  const route = createHashRoute(huntHash);
  const option = $derived(route.value.art ?? preferences.option);
  const expansions = $derived(preferences.expansions);
  const id = $props.id();

  function onchange(event: Event & { currentTarget: HTMLSelectElement }) {
    const art = preferences.setOption(event.currentTarget.value);
    if (art !== undefined) route.replace({ ...route.value, art });
  }
</script>

<SettingsSection title="Hunt events">
  <Field label="Card images by" id={`${id}-option`}>
    {#snippet children({ id })}
      <Select {id} value={option} {onchange}>
        {#each huntArtworkIds as artworkId (artworkId)}
          <option value={artworkId}>{huntArtwork[artworkId].label}</option>
        {/each}
      </Select>
    {/snippet}
  </Field>
  <fieldset class="settings-group">
    <legend>Expansion options</legend>
    {#each huntOptions as expansion (expansion.preference)}
      <Field id={`${id}-${expansion.id}`} label={expansion.label} inline>
        {#snippet help()}{cardDetails(expansion.card, { showPack: false })}{/snippet}
        {#snippet children({ id, describedBy })}
          <KdCheckbox
            {id}
            aria-describedby={describedBy}
            disabled={!preferences.ready}
            checked={expansions[expansion.preference]}
            onchange={(event) => preferences.setExpansion(expansion.preference, event.currentTarget.checked)}
          />
        {/snippet}
      </Field>
    {/each}
  </fieldset>
</SettingsSection>

<style>
  fieldset {
    display: grid;
  }
</style>
