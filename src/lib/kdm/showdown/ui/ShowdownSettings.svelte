<script module lang="ts">
  import type { Density, Snap } from "#lib/kdm/showdown/display.svelte.ts";

  const densities: { value: Density; label: string; minBlockSize: string }[] = [
    { value: "compact", label: "Compact", minBlockSize: "2rem" },
    { value: "default", label: "Default", minBlockSize: "2.75rem" },
    { value: "comfortable", label: "Comfortable", minBlockSize: "3.5rem" },
  ];
  const snaps: { value: Snap; label: string }[] = [
    { value: "left", label: "Left" },
    { value: "center", label: "Center" },
    { value: "right", label: "Right" },
    { value: "free", label: "Free" },
  ];
  const lightnessFields = [
    ["Border lightness", "borderLightness"],
    ["Foreground lightness", "foregroundLightness"],
    ["Background lightness", "backgroundLightness"],
  ] as const;
  const themes = [
    { label: "Obsidian", href: "/kdm/showdown1" },
    { label: "Folio", href: "/kdm/showdown2" },
    { label: "Signal", href: "/kdm/showdown3" },
    { label: "Vigil", href: "/kdm/showdown4" },
  ] as const;
  const statuses = [
    ["status:threat", "Threat", "Marked as a threat"],
    ["status:act", "Acted", "Has acted this round"],
    ["status:knocked-down", "Down", "Knocked down"],
    ["priority", "Priority", "Priority target"],
    ["status:blind-spot", "In blind spot", "In the monster's blind spot"],
    ["status:deaf", "Deaf", "Deaf"],
    ["status:blind", "Blind", "Blind"],
  ] as const;
</script>

<script lang="ts">
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import { getShowdownDisplay } from "#lib/kdm/showdown/display.svelte.ts";
  import SegmentedControl from "#lib/components/ui/SegmentedControl.svelte";
  import Slider from "#lib/components/ui/Slider.svelte";
  import Accordion from "#lib/components/ui/Accordion.svelte";
  import ToggleButton from "#lib/components/ui/ToggleButton.svelte";
  import StatusIcon from "#lib/kdm/ui/status/StatusIcon.svelte";

  let { onnavigate }: { onnavigate: (event: MouseEvent, href: string) => void } = $props();
  const display = getShowdownDisplay();
  const id = $props.id();
</script>

<section aria-labelledby={`${id}-heading`}>
  <h3 id={`${id}-heading`}>Showdown</h3>
  <p>Control size also applies to hunt controls and modals. Display preferences apply to all showdown themes for this session.</p>
  {#if display.summary}
    <div class="summary">{@render display.summary()}</div>
  {/if}
  <fieldset class="settings-group">
    <legend>Survivor colors</legend>
    <ToggleButton
      pressed={display.settings.brightenZachary}
      onclick={() => (display.settings.brightenZachary = !display.settings.brightenZachary)}
    >
      Brighten Zachary
    </ToggleButton>
  </fieldset>
  <SegmentedControl label="Dashboard snap" options={snaps} value={display.settings.snap} onselect={(value) => display.setSnap(value)} />
  <SegmentedControl
    label="Interface density"
    options={densities}
    value={display.settings.density}
    onselect={(value) => (display.settings.density = value)}
  />
  <fieldset class="settings-group">
    <legend>Attribute and token colors</legend>
    <div class="lightness-fields">
      {#each lightnessFields as [label, setting] (setting)}
        <Slider {label} value={display.settings[setting]} unit="%" onvaluechange={(value) => (display.settings[setting] = value)} />
      {/each}
    </div>
  </fieldset>
  <fieldset class="settings-group">
    <legend>Theme</legend>
    <nav class="themes" aria-label="Showdown themes">
      {#each themes as theme (theme.href)}
        <a
          href={resolve(theme.href)}
          aria-current={page.route.id === theme.href ? "page" : undefined}
          onclick={(event) => onnavigate(event, resolve(theme.href))}
        >
          {theme.label}
        </a>
      {/each}
    </nav>
  </fieldset>
  <Accordion>
    {#snippet heading()}Quick view key{/snippet}
    <dl>
      <div>
        <dt>M / T</dt>
        <dd>Monster movement and toughness</dd>
      </div>
      <div>
        <dt>Ready</dt>
        <dd>Alive and ready to act</dd>
      </div>
      {#each statuses as [icon, label, description] (icon)}
        <div>
          <dt><StatusIcon {icon} active context="legend" />{label}</dt>
          <dd>{description}</dd>
        </div>
      {/each}
      <div>
        <dt><span class="key-icon i-material-symbols:filter-none" aria-hidden="true"></span>Tokens</dt>
        <dd>Total tokens, including bleeding</dd>
      </div>
      <div>
        <dt><span class="key-icon i-material-symbols:bolt" aria-hidden="true"></span>Actions</dt>
        <dd>Available survival actions</dd>
      </div>
    </dl>
  </Accordion>
</section>

<style>
  section {
    display: grid;
    gap: 1.25rem;
  }
  h3 {
    font-weight: var(--font-bold);
    font-size: var(--text-lg);
    font-family: var(--font-display);
  }
  p {
    color: var(--muted-foreground);
    font-size: var(--text-sm);
    line-height: var(--line-height-snug);
  }
  .summary {
    padding: 0.75rem;
    border-radius: var(--radius-control);
    background: var(--background);
  }
  a {
    display: flex;
    align-items: center;
    justify-content: center;
    min-block-size: 2.75rem;
    padding: 0.5rem;
    gap: 0.5rem;
    border: var(--border-width) solid var(--grey-7);
    border-radius: var(--radius-control);
    background: var(--card);
    font-size: var(--text-sm);
    transition: var(--transition-colors);

    &[aria-current="page"] {
      border-color: var(--accent);
      background: var(--blue-7);
    }
  }
  .themes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: center;
    gap: 0.25rem;
  }
  .lightness-fields {
    display: grid;
    gap: 0.5rem;
  }
  dl {
    display: grid;
    padding-block: 0.5rem;
    gap: 0.75rem;
    font-size: var(--text-sm);
  }
  dl > div {
    display: grid;
    grid-template-columns: 7rem 1fr;
    gap: 0.5rem;
  }
  dt {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
  dd {
    color: var(--muted-foreground);
  }
  .key-icon {
    --size-icon: 1rem;
  }
  @media (hover: hover) {
    a:hover {
      border-color: var(--accent);
      background: var(--blue-8);
    }
  }
</style>
