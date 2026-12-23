<script lang="ts">
  import Field from "#lib/components/ui/Field.svelte";
  import KdCheckbox from "#lib/components/ui/KdCheckbox.svelte";
  import { page } from "$app/state";
  import { createHashRoute, getHashNavigation } from "#lib/app/navigation/hash-route.svelte.ts";
  import { huntHash } from "./url.ts";
  import { readHash } from "#lib/app/navigation/hash.ts";
  import { getHuntPreferences } from "#lib/kdm/hunt/preferences.svelte.ts";
  import Select from "#lib/components/ui/Select.svelte";
  import SettingsSection from "#lib/components/ui/SettingsSection.svelte";
  import { huntArtwork, huntArtworkIds } from "./artwork.ts";
  import { huntExpansionIds, huntExpansions } from "./expansions.ts";

  const preferences = getHuntPreferences();
  const route = createHashRoute(huntHash);
  const navigation = getHashNavigation();
  const inHunt = $derived(page.route.id === "/kdm/hunt" && readHash(navigation.hash ?? page.url.hash)?.[0] !== "tracks");
  const option = $derived(inHunt ? (route.value.art ?? preferences.option) : preferences.option);
  const expansions = $derived(preferences.expansions);
  const id = $props.id();

  function onchange(event: Event & { currentTarget: HTMLSelectElement }) {
    const art = preferences.setOption(event.currentTarget.value);
    if (inHunt && art !== undefined) route.replace({ ...route.value, art });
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
    {#each huntExpansionIds as expansionId (expansionId)}
      {@const expansion = huntExpansions[expansionId]}
      <Field id={`${id}-${expansion.checkboxId}`} label={expansion.label} inline>
        {#snippet children({ id })}
          <KdCheckbox
            {id}
            checked={expansions[expansionId]}
            onchange={(event) => preferences.setExpansion(expansionId, event.currentTarget.checked)}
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
