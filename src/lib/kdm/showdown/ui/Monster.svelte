<script module lang="ts">
  const tokens = ["Movement", "Speed", "Accuracy", "Damage", "Evasion", "Toughness", "Luck"];
  const statNames = [
    { name: "Movement", key: "movement" },
    { name: "Toughness", key: "toughness" },
    { name: "Speed", key: "speed" },
    { name: "Damage", key: "damage" },
  ] as const;

  const board = { columns: 22, rows: 16, tile: 10 };
  const gridX = Array.from({ length: board.columns + 1 }, (_, i) => i * board.tile);
  const gridY = Array.from({ length: board.rows + 1 }, (_, i) => i * board.tile);
  const monsterTiles = [
    { column: 10, row: 7 },
    { column: 11, row: 7 },
    { column: 10, row: 8 },
    { column: 11, row: 8 },
  ];
  const setupDistance = 6;
  const setupTiles = tilesAtDistance(setupDistance);

  const bloodthirsty = "Mood - Bloodthirsty";
  const enraged = "Mood - Enraged";
  const actions = [
    { name: "Intimidate - :star: brain damage", mood: false },
    { name: "Mood - Alert", mood: true },
    { name: bloodthirsty, mood: true },
    { name: enraged, mood: true },
    { name: "Mood - Ground Fighting", mood: true },
    // "Persistent Injury - Beast's Temple",
    // "Persistent Injury - Broken Foot",
    // "Persistent Injury - Lost Ding Dong",
    // "Persistent Injury - Lost Hand",
    // "Persistent Injury - No Jaw",
    // "Persistent Injury - Organ Trail",
    // "Persistent Injury - Ruptured Tendon",
  ] as const;
  const damageTokenIndex = tokens.indexOf("Damage");

  function tilesAtDistance(distance: number) {
    return Array.from({ length: board.columns * board.rows }, (_, index) => ({
      column: index % board.columns,
      row: Math.floor(index / board.columns),
    })).filter(
      ({ column, row }) =>
        Math.min(...monsterTiles.map((monsterTile) => Math.abs(column - monsterTile.column) + Math.abs(row - monsterTile.row))) ===
        distance,
    );
  }
</script>

<script lang="ts">
  import Counter from "#lib/kdm/ui/Counter.svelte";
  import HoldRipple from "#lib/components/gestures/HoldRipple.svelte";
  import AttributeTokens from "./status/AttributeTokens.svelte";
  import AttackProfile from "./AttackProfile.svelte";
  import InlineMarkdown from "#lib/components/InlineMarkdown.svelte";
  import KdIcon from "#lib/components/KdIcon.svelte";
  import Section from "#lib/kdm/ui/sections/Section.svelte";
  import QuarryHeader from "./QuarryHeader.svelte";
  import ShowdownEmblem from "./ShowdownEmblem.svelte";
  import StatusIcon from "#lib/kdm/ui/status/StatusIcon.svelte";
  import { tokenNet, type TokenCount } from "#lib/kdm/showdown/sheet.ts";
  import { survivors } from "#lib/kdm/showdown/fixtures.ts";
  import { SectionControls, setSectionControls } from "#lib/kdm/ui/sections/sections.ts";

  type Stats = { life: number; movement: number; toughness: number; damage: number; speed: number };

  interface Props {
    variant: number;
    round: number;
    monsterTurn: boolean;
    knockedDown: boolean;
    awakening: number;
    onturn: Noop;
    ontogglesection: (title: string) => boolean;
    values: TokenCount[];
    stats: Stats;
  }

  let {
    variant,
    round,
    monsterTurn,
    knockedDown = $bindable(),
    awakening,
    onturn,
    ontogglesection,
    values = $bindable(),
    stats = $bindable(),
  }: Props = $props();

  let showMore = $state(false);
  const sections = setSectionControls(new SectionControls((title) => ontogglesection(title)));

  function toggleMore() {
    showMore = !showMore;
  }

  function toggleMoreGroup() {
    const open = ontogglesection("More");
    return `Extra sections ${open ? "shown" : "hidden"} in all dashboards.`;
  }

  export function areSectionsOpen() {
    return showMore && sections.allOpen;
  }

  export function setSectionsOpen(open: boolean) {
    showMore = open;
    sections.setOpen(open);
  }

  function isSectionHidden(title: string) {
    return (
      title === "Showdown Setup" || (title === "Resource Deck" && (variant !== 4 || !resourceCount)) || (title === "Tokens" && !tokenCount)
    );
  }

  export function hasSection(title: string) {
    return title === "More" || sections.hasSection(title);
  }

  export function isSectionOpen(title: string) {
    if (title === "More") return showMore;
    return sections.isOpen(title) && (showMore || !isSectionHidden(title));
  }

  export function setSectionOpen(title: string, open: boolean) {
    if (title === "More") {
      showMore = open;
      return;
    }
    if (open && isSectionHidden(title)) showMore = true;
    sections.setSectionOpen(title, open);
  }
  const id = $props.id();
  let tokenCount = $derived(values.reduce((sum, token) => sum + token.positive + token.negative, 0));
  let resources = $state([
    { name: "Lion Claw", quantity: 1, drawn: false },
    { name: "Lion Tail", quantity: 1, drawn: false },
    { name: "Lion Testes", quantity: 1, drawn: false },
    { name: "White Fur", quantity: 1, drawn: false },
    { name: "Lion Bone", quantity: 1, drawn: false },
    { name: "Lion Skin", quantity: 1, drawn: false },
  ]);
  let resourceCount = $derived(resources.filter((resource) => resource.drawn).length);
  let extras = $derived([
    ...(tokenCount ? ["Tokens"] : []),
    ...(resourceCount ? ["Resource Deck"] : []),
    "divider",
    "Setup",
    ...(!tokenCount ? ["Tokens"] : []),
    ...(!resourceCount ? ["Resource Deck"] : []),
  ]);
  function toggleKnockedDown() {
    knockedDown = !knockedDown;
  }

  let moodCounts = $state<Record<string, number>>({});
  let activeMoods = $derived(
    actions
      .filter((action) => action.mood && moodCounts[action.name])
      .map((action) => {
        const name = action.name.replace("Mood - ", "");
        return action.name === bloodthirsty ? `${name} ${moodCounts[action.name]}` : name;
      }),
  );

  function toggleMood(name: string) {
    const current = moodCounts[name] ?? 0;
    let next = current ? 0 : 1;
    if (name === bloodthirsty) next = current === 3 ? 0 : current + 1;

    if (name === enraged && Boolean(current) !== Boolean(next)) {
      const damageTokens = values[damageTokenIndex];
      damageTokens.positive = Math.max(0, damageTokens.positive + (next ? 1 : -1));
    }

    moodCounts[name] = next;
  }

  function moodLabel(name: string) {
    if (name !== bloodthirsty) return;
    const count = moodCounts[name] ?? 0;
    const state = count ? `${count} of 3` : "off";
    const action = count === 3 ? "turn off" : `increase to ${count + 1}`;
    return `${name}, ${state}. Activate to ${action}`;
  }

  function signedModifier(value: number) {
    if (!value) return "\u2212";
    return `${value > 0 ? "+" : ""}${value}`;
  }
</script>

{#snippet statistics()}
  <div class="vitals">
    <div class="life">
      <label for={`${id}-life`}>Life</label>
      <Counter id={`${id}-life`} class="field-life" large min={0} label="Monster Life" bind:value={stats.life} />
      <div class="ai-cards" aria-label="Monster's AI cards">
        <span class="ai-card"><KdIcon class="ai-card-icon" i="card-b" /><span>5</span></span>
        <span class="ai-card"><KdIcon class="ai-card-icon" i="card-a" /><span>3</span></span>
        <span class="ai-card"><KdIcon class="ai-card-icon" i="card-l" /><span>&minus;</span></span>
      </div>
    </div>
    <div class="attributes">
      {#each statNames as stat (stat.name)}
        <div>
          <Counter class={"field-" + stat.key} label={`Monster ${stat.name}`} bind:value={stats[stat.key]} />
          <span>{stat.name}</span>
        </div>
      {/each}
    </div>
  </div>
{/snippet}

{#if variant === 4}
  <QuarryHeader
    life={stats.life}
    movement={(stats.movement ?? 0) + tokenNet(values[0])}
    toughness={(stats.toughness ?? 0) + tokenNet(values[5])}
    {knockedDown}
    onwound={() => (stats.life = Math.max(0, stats.life - 1))}
    onrestore={() => stats.life++}
    ontoggle={toggleKnockedDown}
  />
{:else}
  <header>
    <div class="encounter">
      <p class="level">Prologue Level 1</p>
      <div class={["round", !monsterTurn && "survivor-turn"]} aria-live="polite">
        <div>{monsterTurn ? "Monster's Turn" : "Survivors' Turn"}</div>
        <div>Round {round}</div>
      </div>
    </div>
    <ShowdownEmblem {variant} {awakening} />
    <h2>White Lion</h2>
  </header>
{/if}

<Section
  title={variant === 2 ? "Attributes" : "Monster Attributes"}
  meta={[
    `Life ${stats.life}`,
    `Mov ${stats.movement}`,
    `Tgh ${stats.toughness}`,
    `Spd ${signedModifier(stats.speed)}`,
    `Dmg ${signedModifier(stats.damage)}`,
  ]}
  showAction={variant !== 4}
  onaction={() => stats.life--}
  actionLabel="Wound"
>
  {@render statistics()}
</Section>

{#if variant !== 4}
  <Section title="Status" meta={[knockedDown ? "Knocked Down" : ""]} onaction={onturn} showAction={monsterTurn} actionLabel="End Turn">
    <div class="state">
      <button class={["toggle", monsterTurn && "active"]} aria-pressed={monsterTurn} onclick={onturn}>
        <StatusIcon icon="turn" active={monsterTurn} context="legend" /> Monster's Turn
      </button>
      <button class={["toggle", knockedDown && "active"]} aria-pressed={knockedDown} onclick={toggleKnockedDown}>
        <StatusIcon icon="status:knocked-down" active={knockedDown} context="legend" /> Knocked Down
      </button>
    </div>
  </Section>
{/if}

<Section
  title="Basic Action"
  open={variant === 4}
  meta={["Spd 2", "Acc 2+", "Dmg 1"]}
  showAction={variant !== 4}
  onaction={() => true}
  actionLabel="Perform"
>
  <h3><strong>Pick</strong> Target</h3>
  <ol class="targets">
    <li>closest survivor, in field of view</li>
    <li>no target: <strong>sniff</strong></li>
  </ol>
  <div class="more" aria-hidden="true">
    <KdIcon class="basic-action-icon" i="flow-arrow" />
  </div>
  <AttackProfile
    title="Move & Attack Target"
    stats={[
      { label: "Speed", value: 2 },
      { label: "Accuracy", value: "2+" },
      { label: "Damage", value: 1 },
    ]}
  />
  <p class="trigger hidden"><strong>Special Trigger</strong> On a hit, resolve the attack's additional effects.</p>
</Section>

<Section title="Instinct: **Sniff**" showAction={variant !== 4} onaction={() => true} actionLabel="Perform">
  <p>
    The White Lion sniffs the air and ends its turn. Until the end of the next round, all survivors are now threats, despite any effects
    that say otherwise.
  </p>
  <p>When a level 3+ White Lion performs <strong>Sniff</strong>, it gains +1 accuracy token.</p>
</Section>

<Section title="Common Actions" meta={activeMoods}>
  <div class="actions">
    {#each actions as action (action.name)}
      {#if variant === 4 && !action.mood}
        <p class="action wide"><InlineMarkdown text={action.name} /></p>
      {:else}
        <button
          class={["action", !action.mood && "wide", action.mood && moodCounts[action.name] && "active"]}
          aria-label={moodLabel(action.name)}
          aria-pressed={action.mood && action.name !== bloodthirsty ? Boolean(moodCounts[action.name]) : undefined}
          onclick={action.mood ? () => toggleMood(action.name) : undefined}
        >
          <span><InlineMarkdown text={action.name} /></span>
          {#if action.mood}
            <span class="action-state">
              {#if action.name === bloodthirsty}
                {#if moodCounts[action.name]}
                  <span class="action-count" aria-hidden="true">{moodCounts[action.name]}</span>
                {:else}
                  <span class="action-control i-material-symbols:add-circle-outline" aria-hidden="true"></span>
                {/if}
              {:else}
                <span
                  class={["action-control", moodCounts[action.name] ? "i-material-symbols:toggle-on" : "i-material-symbols:toggle-off"]}
                  aria-hidden="true"
                ></span>
              {/if}
            </span>
          {:else}
            <span class="action-arrow i-material-symbols:arrow-forward" aria-hidden="true"></span>
          {/if}
        </button>
      {/if}
    {/each}
  </div>
</Section>

{#each extras as section (section)}
  {#if section === "divider"}
    <HoldRipple
      ontap={toggleMore}
      onhold={toggleMoreGroup}
      holdHint="Hold or press Shift+Enter to show or hide extra sections in all dashboards."
    >
      {#snippet children(events, paint)}
        <button
          class="more"
          type="button"
          aria-expanded={showMore}
          aria-controls={`${id}-Setup${tokenCount ? "" : ` ${id}-Tokens`} ${id}-Resource-Deck`}
          {...events}
        >
          <span class="more-label">
            {#if variant === 1}
              {showMore ? "Less" : "More"}
            {:else}
              {showMore ? "Show less" : "Show more"}
            {/if}
            <KdIcon class={["more-icon", showMore && "expanded"]} i="flow-arrow" />
          </span>
          {@render paint()}
        </button>
      {/snippet}
    </HoldRipple>
  {:else}
    <div id={`${id}-${section.replaceAll(" ", "-")}`} hidden={!showMore && (section === "Setup" || isSectionHidden(section))}>
      {#if section === "Tokens"}
        <Section title="Attribute Tokens" meta={`${tokenCount} Tokens`}>
          <AttributeTokens
            owner="Monster"
            names={tokens}
            labels={["Mov", "Spd", "Acc", "Dmg", "Eva", "Tgh", "Luck"]}
            bind:counts={values}
          />
        </Section>
      {:else if section === "Resource Deck"}
        <Section
          title="Resource Deck"
          showAction={variant !== 4}
          meta={`${resourceCount || "None"} Drawn`}
          onaction={() => true}
          actionLabel="Draw"
          actionName="Draw resource card"
          actionIcon="deck"
          actionIconText="R"
        >
          <div class="resource-actions">
            {#each resources as resource (resource.name)}
              <button
                class={["action", resource.drawn && "drawn"]}
                aria-pressed={resource.drawn}
                onclick={() => (resource.drawn = !resource.drawn)}
              >
                {resource.name}<span class="action-arrow i-material-symbols:arrow-forward" aria-hidden="true"></span>
              </button>
              <label class="visually-hidden" for={`${id}-${resource.name.toLowerCase().replaceAll(" ", "-")}-quantity`}>
                {resource.name} quantity
              </label>
              {#if variant === 3 || variant === 4}
                <div class="resource-stepper">
                  <button
                    aria-label={`Decrease ${resource.name} quantity`}
                    disabled={resource.quantity <= 0}
                    onclick={() => (resource.quantity = Math.max(0, resource.quantity - 1))}
                  >
                    <span class="step-icon i-material-symbols:remove" aria-hidden="true"></span>
                  </button>
                  <Counter
                    id={`${id}-${resource.name.toLowerCase().replaceAll(" ", "-")}-quantity`}
                    class="resource-quantity"
                    min={0}
                    bind:value={resource.quantity}
                    label={`Monster ${resource.name} quantity`}
                  />
                  <button aria-label={`Increase ${resource.name} quantity`} onclick={() => (resource.quantity += 1)}>
                    <span class="step-icon i-material-symbols:add" aria-hidden="true"></span>
                  </button>
                </div>
              {:else}
                <Counter
                  id={`${id}-${resource.name.toLowerCase().replaceAll(" ", "-")}-quantity`}
                  class="resource-quantity"
                  min={0}
                  bind:value={resource.quantity}
                  label={`Monster ${resource.name} quantity`}
                />
              {/if}
            {/each}
          </div>
        </Section>
      {:else}
        <Section title="Showdown Setup" meta="No Terrain">
          <svg
            class="board"
            viewBox="-1 -1 222 162"
            role="img"
            aria-label={`Illustrative 22 by 16 showdown board. Blue tiles are exactly ${setupDistance} spaces from the White Lion.`}
          >
            <rect width="220" height="160" fill="var(--card)" opacity=".25" />
            <image href="/kdm/img/showdown-board.webp" width="220" height="160" preserveAspectRatio="none" opacity=".2" />
            <g class="setup-tiles">
              {#each setupTiles as tile (`${tile.column}-${tile.row}`)}
                <rect x={tile.column * board.tile} y={tile.row * board.tile} width={board.tile} height={board.tile} />
              {/each}
            </g>
            <g class="grid-lines" shape-rendering="crispEdges" opacity=".8">
              {#each gridX as x (x)}<line x1={x} x2={x} y1="0" y2={board.rows * board.tile} />{/each}
              {#each gridY as y (y)}<line x1="0" x2={board.columns * board.tile} y1={y} y2={y} />{/each}
            </g>
            <circle class="monster-marker" cx="110" cy="80" r="10" />
          </svg>
          <div class="board-legend">
            <span><i class="monster-dot"></i> White Lion</span>
            <span><i class="range-dot"></i> Survivors {setupDistance} spaces away</span>
          </div>
        </Section>
      {/if}
    </div>
  {/if}
{/each}

<style>
  .more {
    display: flex;
    align-items: center;
    inline-size: 100%;
    min-block-size: var(--size-control);
    gap: 0.625rem;
    color: var(--identity-3);
    font-size: var(--text-sm);

    &::before,
    &::after {
      flex: 1;
      border-block-start: 1px solid var(--identity-7);
      content: "";
    }

    &:where(button):hover .more-label {
      color: var(--foreground);
    }
  }
  button.more {
    position: relative;
    -webkit-touch-callout: none;
  }
  .more-label {
    display: flex;
    align-items: center;
    padding: 0.375rem 0.625rem;
    gap: 0.375rem;
    font-size: 1rem;
  }
  .more-label :global(.more-icon.expanded) {
    rotate: 180deg;
  }
  .more :global(.basic-action-icon) {
    display: flex;
    align-items: center;
    padding: 0.375rem 0.625rem;
  }
  :global(.obsidian) .more-label {
    border-inline: 2px solid var(--identity);
    font-weight: var(--font-bold);
  }
  :global(.obsidian) .more :global(.basic-action-icon) {
    border-inline: 2px solid var(--identity);
    font-weight: var(--font-bold);
  }
  :global(.folio) .more {
    font-size: 1rem;
    font-family: var(--font-serif);

    &::before,
    &::after {
      border-block-start: 3px double var(--identity-7);
    }
  }
  :global(.folio) .more-label {
    padding-inline: 0;
  }
  :global(.folio) .more :global(.basic-action-icon) {
    padding-inline: 0;
  }
  :global(.signal) .more {
    &::before,
    &::after {
      border-block-start: 3px dotted var(--identity-6);
    }

    &:where(button):hover .more-label {
      background: var(--foreground);
      color: var(--background);
    }
  }
  :global(.signal) .more-label {
    border-radius: 2rem;
    background: var(--identity);
    color: var(--identity-ink);
    font-weight: var(--font-bold);
  }
  :global(.signal) .more :global(.basic-action-icon) {
    border-radius: 2rem;
    background: var(--identity);
    color: var(--identity-ink);
    font-weight: var(--font-bold);
  }
  header {
    padding: 0.75rem 0.625rem;
    border-radius: var(--radius-card);
    background: radial-gradient(ellipse at 50% 42%, color-mix(var(--identity) 28%, transparent), transparent 70%), var(--panel);
    text-align: center;
  }
  .encounter {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .round {
    color: var(--identity);
    font-size: var(--text-sm);
    text-align: right;

    &.survivor-turn {
      color: var(--accent-blue);
    }
  }
  .level {
    color: var(--muted-foreground);
    font-size: var(--text-sm);
  }
  h2 {
    margin-block: 0.5rem 0.375rem;
    font-size: 2.625rem;
    line-height: 1.2;
    font-family: var(--font-display);
    letter-spacing: var(--letter-spacing-tight);
  }

  .vitals {
    display: flex;
    max-inline-size: 16.25rem;
    margin-inline: auto;
    gap: 1rem;
  }
  .life {
    display: flex;
    flex: 1;
    flex-direction: column;
    justify-content: center;
  }
  .life > label {
    color: var(--muted-foreground);
    font-size: var(--text-xs);
  }
  .ai-cards,
  .ai-card {
    display: flex;
    align-items: center;
    color: var(--muted-foreground);
  }
  .ai-cards {
    flex-wrap: wrap;
    padding-block-start: 0.25rem;
    gap: 0.25rem;
    font-size: var(--text-sm);
  }
  .ai-card {
    gap: 0.25rem;
  }
  .ai-card :global(.ai-card-icon) {
    font-size: 1rem;
  }
  .attributes {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    flex: 2;
    align-content: center;
    gap: 0.625rem;
  }
  .attributes div {
    display: flex;
    flex-direction: column;
    padding-inline-start: 0.625rem;
    border-inline-start: 1px solid var(--color-divider);
  }
  .attributes span {
    color: var(--muted-foreground);
    font-size: var(--text-xs);
  }
  .state {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.375rem;
  }
  .toggle {
    display: flex;
    align-items: center;
    justify-content: center;
    min-block-size: var(--size-control);
    gap: 0.375rem;
    border: var(--border-width) solid var(--color-divider);
    border-radius: var(--radius-control);
    color: var(--muted-foreground);
    font-size: var(--text-md);
    &.active {
      border-color: var(--color-divider);
      background: var(--identity-10);
      color: var(--foreground);
    }
  }
  .board {
    display: block;
    aspect-ratio: 22 / 16;
    inline-size: 100%;
  }
  .grid-lines {
    stroke: var(--background);
    stroke-width: 1;
  }
  .grid-lines line {
    vector-effect: non-scaling-stroke;
  }
  .setup-tiles {
    fill: var(--accent-blue);
    opacity: 0.25;
  }
  .monster-marker {
    vector-effect: non-scaling-stroke;
    fill: var(--accent-red);
  }
  .board-legend {
    display: flex;
    justify-content: space-around;
    margin-block-start: 0.625rem;
    gap: 0.5rem;
    color: var(--muted-foreground);
    font-size: var(--text-xs);
  }
  .board-legend span {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
  .monster-dot,
  .range-dot {
    inline-size: 0.375rem;
    block-size: 0.375rem;
    background: var(--accent-red);
  }
  .range-dot {
    background: var(--accent-blue);
  }
  .actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.25rem;
  }
  .action {
    display: flex;
    align-items: center;
    justify-content: space-between;
    inline-size: 100%;
    min-block-size: var(--size-control);
    padding: 0.5rem;
    gap: 0.375rem;
    border-radius: var(--radius-control);
    background: var(--identity-9);
    font-size: var(--text-sm);
    text-align: start;

    &.active {
      background: var(--identity-8);
    }

    &.wide {
      grid-column: 1 / -1;
    }
  }
  .action-arrow {
    --size-icon: 1rem;
  }
  .action-count {
    inline-size: 1.5rem;
    block-size: 1.5rem;
    border-radius: 50%;
    background: var(--identity);
    color: var(--identity-ink);
    font-weight: var(--font-bold);
    font-size: 1rem;
    line-height: 1.5;
    text-align: center;
  }
  .action-state {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 0.25rem;
  }
  .action-control {
    --size-icon: 1.5rem;
  }
  .resource-actions {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 0.25rem 0.5rem;
  }
  .resource-actions .action.drawn {
    background: var(--identity-8);
  }
  .resource-stepper {
    display: flex;
    align-items: center;
  }
  .resource-stepper button {
    display: grid;
    place-items: center;
    inline-size: var(--size-control);
    block-size: var(--size-control);
    border: 1px solid var(--color-divider);
    background: var(--panel);
    color: var(--foreground);
  }
  .resource-stepper :global(.resource-quantity) {
    border-radius: 0;
    border-inline: 0;
  }
  .step-icon {
    --size-icon: 1rem;
  }
  .targets {
    padding-inline-start: 1rem;
    color: var(--muted-foreground);
    font-size: var(--text-md);
    line-height: 2;
  }
  .trigger {
    margin-block-start: 0.75rem;
    color: var(--muted-foreground);
    font-size: var(--text-sm);
    line-height: 1.6;
  }
  .trigger strong {
    display: block;
    color: var(--foreground);
    font-weight: var(--font-normal);
  }
  :global(.folio) header {
    padding-block-start: 0.75rem;
    border: 0;
  }
  :global(.folio) h2 {
    font-weight: var(--font-normal);
    font-size: 2.375rem;
    font-family: var(--font-serif);
  }
  :global(.signal) header {
    border-radius: var(--radius-control);
  }
  :global(.signal) h2 {
    font-size: 2.25rem;
  }
  :global(.signal) .action {
    background: var(--background);
  }
</style>
