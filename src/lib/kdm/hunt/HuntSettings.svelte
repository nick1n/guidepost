<script lang="ts">
  import Field from "#lib/components/ui/Field.svelte";
  import KdCheckbox from "#lib/components/ui/KdCheckbox.svelte";
  import { page } from "$app/state";
  import { createHashRoute } from "#lib/app/navigation/hash-route.svelte.ts";
  import { huntHash } from "./url.ts";
  import { getHuntPreferences } from "#lib/kdm/hunt/preferences.svelte.ts";
  import Select from "#lib/components/ui/Select.svelte";

  const preferences = getHuntPreferences();
  const route = createHashRoute(huntHash);
  const inHunt = $derived(page.route.id === "/kdm/hunt");
  const option = $derived(inHunt ? (route.value.art ?? preferences.option) : preferences.option);
  const id = $props.id();

  function onchange(event: Event & { currentTarget: HTMLSelectElement }) {
    const art = event.currentTarget.value;
    if (art !== "ccg" && art !== "fen" && art !== "kekasi") return;
    preferences.setOption(art);
    if (inHunt) route.replace({ ...route.value, art });
  }
</script>

<section aria-labelledby={`${id}-heading`}>
  <h3 id={`${id}-heading`}>Hunt events</h3>
  <Field label="Card images by" id={`${id}-option`}>
    {#snippet children({ id })}
      <Select {id} value={option} {onchange}>
        <option value="ccg">Custom Content Group</option>
        <option value="fen">Fen</option>
        <option value="kekasi">Kekasi</option>
      </Select>
    {/snippet}
  </Field>
  <fieldset class="settings-group">
    <legend>Expansion options</legend>
    <Field id={`${id}-devil-satan`} label="Devil Satan" inline>
      {#snippet children({ id })}
        <KdCheckbox {id} checked={preferences.devilSatan} onchange={(event) => preferences.setDevilSatan(event.currentTarget.checked)} />
      {/snippet}
    </Field>
    <Field id={`${id}-bravado-beta`} label="Great Game Hunter - Bravado" inline>
      {#snippet children({ id })}
        <KdCheckbox {id} checked={preferences.bravadoBeta} onchange={(event) => preferences.setBravadoBeta(event.currentTarget.checked)} />
      {/snippet}
    </Field>
    <Field id={`${id}-gregalope-ce`} label="Gregalope CE (CCG only)" inline>
      {#snippet children({ id })}
        <KdCheckbox {id} checked={preferences.gregalopeCE} onchange={(event) => preferences.setGregalopeCE(event.currentTarget.checked)} />
      {/snippet}
    </Field>
  </fieldset>
</section>

<style>
  section {
    display: grid;
    margin-block: 1.25rem;
    padding-block-start: 1rem;
    gap: 0.75rem;
    border-block-start: var(--border-width) solid var(--grey-7);
  }
  h3 {
    font-weight: var(--font-bold);
    font-size: var(--text-lg);
    font-family: var(--font-display);
  }
  fieldset {
    display: grid;
  }
</style>
