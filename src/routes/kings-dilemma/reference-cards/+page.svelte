<script module lang="ts">
  import type { Snippet } from "svelte";

  const symbols = {
    leader: "Leader",
    moderator: "Moderator",
    influence: "Influence",
    power: "Power",
    wealth: "Wealth",
    coin: "Coin",
    morale: "Morale",
    agenda: "Agenda (VP)",
    welfare: "Welfare",
    prestige: "Prestige",
    knowledge: "Knowledge",
    crave: "Crave",
    stability: "Stability",
    death: "King may die",
    trigger: "Trigger",
    envelope: "Envelope",
    event: "Event",
    sticker: "Add sticker",
    chronicle: "Chronicle sticker",
    sign: "Sign your House's name",
    mark: "Mark each use",
    achievements: "House Achievements",
    "effect-one": "Effect applied once when gained",
    "effect-each": "Effect at each game setup",
    "effect-when": "Effect when condition is met",
  };
  type SymbolName = keyof typeof symbols;
  const names = Object.keys(symbols) as SymbolName[];
  const descriptions: SymbolName[] = ["chronicle", "sign", "mark", "achievements", "effect-one", "effect-each", "effect-when"];
  const playerSymbols = names.filter((name) => name !== "leader" && name !== "moderator" && name !== "achievements");

  interface Card {
    title: string;
    subtitle?: string;
    page?: number;
    className: string;
    body: Snippet<[boolean]>;
    expanded: boolean;
  }

  type Sheet = [Card, Card, Card, Card];
</script>

<script lang="ts">
  import { asset } from "$app/paths";
  import { getSiteMenu } from "#lib/app/menu/site-menu.svelte.ts";
  import MenuRow from "#lib/components/ui/MenuRow.svelte";
  import PageMenu from "#lib/app/menu/PageMenu.svelte";
  import { flushSync } from "svelte";
  import { on } from "svelte/events";

  function extendToggle(section: HTMLElement) {
    const button = section.querySelector("button")!;
    return on(section, "click", (event) => {
      if (button.contains(event.target as Node) || window.getSelection()?.isCollapsed === false) return;
      button.click();
    });
  }

  // Entries follow the screen order. The print sheets arrange these same cards for cutting.
  const cards = $state({
    setup: { title: "Game Setup", subtitle: "Every game", page: 7, className: "setup-card", body: setup, expanded: false },
    legacy: { title: "Legacy Effects", page: 10, className: "legacy-card", body: legacy, expanded: false },
    legend: { title: "Legend of Symbols", className: "legend", body: legend, expanded: true },
    phases: { title: "Game Round", subtitle: "Phases", className: "phases-card", body: phases, expanded: true },
    vote: { title: "Vote of the Council", page: 16, className: "vote-card", body: vote, expanded: true },
    resolution: { title: "Dilemma Resolution", page: 23, className: "resolution-card", body: resolution, expanded: false },
    end: { title: "End of the Game", page: 30, className: "end-card", body: end, expanded: false },
    score: { title: "Campaign Score", page: 33, className: "score-card", body: score, expanded: false },
  });

  const playerSheets: Sheet[] = [cards.legend, cards.score, cards.vote, cards.end].map((c) => [c, c, c, c]);
  const sharedSheet: Sheet = [cards.phases, cards.setup, cards.resolution, cards.legacy];
  const fivePlayerSheets: Sheet[] = [
    ...playerSheets,
    [cards.legend, cards.vote, cards.phases, cards.resolution],
    // Swap columns on the back for portrait printing with a long-edge flip.
    [cards.end, cards.score, cards.legacy, cards.setup],
  ];
  const printOptions = [
    { label: "Print cards for 5 players", sheets: fivePlayerSheets },
    { label: "Print cards for 4 or fewer", sheets: [...playerSheets, sharedSheet] },
  ];
  const menu = getSiteMenu();
  let printSheets = $state.raw<Sheet[]>([]);
  let printRequested = false;

  function printCards(sheets: Sheet[]) {
    printSheets = sheets;
    printRequested = true;
    menu.onclose();
  }

  // Closing the drawer goes through browser history. Print only after it releases
  // the scroll lock and Svelte has rendered the selected sheets.
  $effect(() => {
    if (menu.open || !printRequested) return;
    const frame = requestAnimationFrame(() => {
      printRequested = false;
      window.print();
    });
    return () => cancelAnimationFrame(frame);
  });

  function onbeforeprint() {
    if (!printSheets.length) flushSync(() => (printSheets = [...fivePlayerSheets, sharedSheet]));
  }
</script>

<svelte:window {onbeforeprint} onafterprint={() => (printSheets = [])} />

<svelte:head>
  <title>The King's Dilemma reference cards | Guidepost</title>
</svelte:head>

<PageMenu launcher="overlay">
  {#snippet children({ main })}
    {#if main}
      <div class="menu-group" role="group" aria-label="Print options">
        {#each printOptions as option (option)}
          <MenuRow
            label={option.label}
            subtitle="{option.sheets.length} pages. Print double-sided and flip on the long edge."
            icon="i-material-symbols:print-outline"
            onclick={() => printCards(option.sheets)}
          />
        {/each}
      </div>
    {/if}
  {/snippet}
</PageMenu>

{#snippet card(entry: Card, printed = false)}
  {const expanded = $derived(printed || entry.expanded)}
  {#snippet heading()}
    {entry.title}
    {#if entry.page && !entry.subtitle}
      <small>(p. {entry.page})</small>
    {/if}
  {/snippet}

  <section class={entry.className} {@attach printed ? undefined : extendToggle}>
    <h2>
      {#if printed}
        {@render heading()}
      {:else}
        <button type="button" class="full-width" aria-expanded={entry.expanded} onclick={() => (entry.expanded = !entry.expanded)}>
          {@render heading()}
        </button>
      {/if}
    </h2>
    {#if expanded}
      {#if entry.subtitle}
        <p>
          {entry.subtitle}
          {#if entry.page}
            <small>(p. {entry.page})</small>
          {/if}
        </p>
      {/if}
      <div class={entry.className === "legend" ? "symbols" : "content"}>
        {@render entry.body(printed)}
      </div>
    {/if}
  </section>
{/snippet}

{#snippet icon(name: SymbolName, alt = symbols[name])}
  <img src={asset(`kings-dilemma/${name}.webp`)} {alt} class={name} />
{/snippet}

{#snippet deco(name: SymbolName)}
  {@render icon(name, "")}
{/snippet}

{#snippet legend(printed: boolean)}
  {#each printed ? playerSymbols : names as name (name)}
    <p class={["symbol", descriptions.includes(name) && "description"]}>
      {@render deco(name)}
      {symbols[name]}
    </p>
  {/each}
{/snippet}

{#snippet score()}
  <p class="score-intro">
    Based on {@render icon("agenda")} Rank and how the King's reign ended, each House gains
    <span>{@render icon("prestige")}/{@render icon("crave")}.</span>
  </p>
  <p class="tie"><em>Tied players receive the same amount.</em></p>
  <table class="full-width">
    <thead>
      <tr>
        <th rowspan="2">
          {@render icon("agenda")}Rank
        </th>
        <th rowspan="2">
          {@render deco("death")}King died
        </th>
        <th colspan="2">King abdicated</th>
      </tr>
      <tr>
        <th>{@render icon("stability")} max</th>
        <th>{@render icon("stability")} min</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>1st</td>
        <td>+5{@render icon("prestige")}</td>
        <td>+3{@render icon("prestige")}</td>
        <td>+3{@render icon("crave")}</td>
      </tr>
      <tr>
        <td>2nd</td>
        <td>+4{@render icon("prestige")}</td>
        <td>+2{@render icon("prestige")}</td>
        <td>+2{@render icon("crave")}</td>
      </tr>
      <tr>
        <td>
          3rd
          <div class="and">&amp;</div>
          4th
        </td>
        <td>
          +2{@render icon("prestige")}<br />+1{@render icon("crave")}
        </td>
        <td>+1{@render icon("prestige")}</td>
        <td>+1{@render icon("crave")}</td>
      </tr>

      <tr>
        <td>
          Last<sup>*</sup>
        </td>
        <td>+2{@render icon("crave")}</td>
        <td>+2{@render icon("crave")}</td>
        <td>+2{@render icon("prestige")}</td>
      </tr>
    </tbody>
  </table>
  <p class="ranking-note">*At least one player is always ranked last.</p>
  <div class="meaning">
    {@render deco("prestige")}
    <p><strong>Prestige:</strong> the legacy of your House as a promoter of the Kingdom of Ankist.</p>
  </div>
  <div class="meaning">
    {@render deco("crave")}
    <p><strong>Crave:</strong> the legacy of your House in a struggle for power with other Houses.</p>
  </div>
{/snippet}

{#snippet vote()}
  <p>Starting with the Leader, choose one option. <em>You cannot switch options later.</em></p>
  <ul>
    <li>
      Bid at least 1 {@render icon("power")} on <strong>Aye</strong> or <strong>Nay</strong>
      <p><em>You may raise your bid.</em></p>
      <p><em>New high bid? Take {@render deco("leader")} Leader.</em></p>
    </li>
    <li>
      Pass to become {@render deco("moderator")} <strong>Moderator</strong> +1 {@render icon("coin")}
      <p><em>Once per voting phase.</em></p>
    </li>
    <li>Pass to <strong>Gather Power</strong> +1 {@render icon("coin")}</li>
  </ul>
  <p class="hanging">Bargains are binding if {@render icon("coin")} is exchanged.</p>
  <p class="hanging">Continue clockwise to player before {@render icon("leader")}.</p>
  <hr />
  <p class="hanging">
    Side with most {@render icon("power")} wins. <em>{@render icon("moderator")} breaks ties.</em>
  </p>
  <p class="step">
    <em>If {@render icon("leader")} loses, top winning bidder takes {@render icon("leader")}.</em>
  </p>
  <p class="step">
    <em>If no one bids, {@render icon("moderator")} decides and takes {@render icon("leader")}.</em>
  </p>
  <p class="hanging">
    <strong>Gather Power</strong> players split {@render icon("power")} on the Balance equally. <em>Leave any remainder.</em>
  </p>
  <p><strong>Winners</strong> put their bids on the Balance.</p>
  <p><strong>Losers</strong> take back their bids.</p>
{/snippet}

{#snippet end()}
  <p>
    When the King {@render deco("stability")} <strong>abdicates</strong> or {@render deco("death")} <strong>dies</strong>.
  </p>
  <h3>Calculate {@render icon("agenda")} Scores <small>(p. 30)</small></h3>
  <p class="step">Secret Agenda Cards:</p>
  <p class="indent">Resource Goal + {@render icon("coin")} Ranking</p>
  <p class="step">Open Agenda Tokens (±3 {@render icon("agenda")}, ±1 {@render icon("agenda")})</p>
  <p class="step">Power Majority (+2 {@render icon("agenda")}, +1 {@render icon("agenda")})</p>
  <p class="step">
    <em>Tied players earn the same {@render icon("agenda")}.</em>
  </p>
  <h3>Mark Realm Chronicles <small>(p. 33)</small></h3>
  <p class="step">Record each Ranking and Score.</p>
  <p class="step">Gain {@render deco("prestige")} Prestige, {@render deco("crave")} Crave.</p>
  <p class="step">1st-ranked House names the next King.</p>
  <p><strong>Check House Achievements</strong> {@render deco("achievements")} <small>(p. 34)</small></p>
  <p><strong>Update House Alignments</strong> <small>(p. 34)</small></p>
  <h3>Save Game <small>(p. 34)</small></h3>
  <p class="step"><strong>Shuffle</strong> {@render deco("trigger")} Trigger + Dilemma deck.</p>
  <p class="step"><strong>Trash</strong> resolved Dilemma cards.</p>
  <p class="step"><strong>Return</strong> Secret Agenda + Vote cards.</p>
  <p class="step"><strong>Save</strong> Story + ongoing {@render deco("event")} Event cards.</p>
{/snippet}

{#snippet phases()}
  <p><strong>Draw Dilemma Card</strong> <small>(p. 15)</small></p>
  <p>Place <strong>Outcome&nbsp;Tokens</strong> <small>(p. 16)</small></p>
  <p><strong>Vote of the Council</strong> <small>(p. 16)</small></p>
  <p><strong>Vote Resolution</strong> <small>(p. 20)</small></p>
  <p><strong>Dilemma Resolution</strong> <small>(p. 23)</small></p>
  <p>Check for <strong>Game End</strong> <small>(p. 29)</small></p>
  <p class="round hanging"><strong>Abdication:</strong> Stability reaches either end.</p>
  <p class="round hanging"><strong>Death:</strong> 5th card or {@render icon("death", "Skull")} at Time Counter's end.</p>
  <p class="round">Otherwise, next round.</p>
{/snippet}

{#snippet resolution()}
  <p>Flip the Dilemma card.</p>
  <p>Read the winning <strong>Outcome</strong>.</p>
  <p>Apply <strong>Realm changes</strong> (left to right):</p>
  <ol class="step">
    <li class="resources">
      Resources
      {@render icon("influence")}
      {@render icon("wealth")}
      {@render icon("morale")}
      {@render icon("welfare")}
      {@render icon("knowledge")}
    </li>
    <li>Stability {@render deco("stability")}</li>
    <li>Momentum</li>
  </ol>
  <p>If a {@render deco("sticker")} <strong>Chronicle Sticker</strong>:</p>
  <p class="step">Leader applies and signs it.</p>
  <p>Open any {@render deco("envelope")} <strong>Envelope</strong>.</p>
  <p class="step"><em>Special? Follow its rules.</em></p>
  <p class="step">Standard: Read the <strong>Story card</strong>.</p>
  <p class="indent">Leader signs if needed.</p>
  <p class="indent">Place it in the <strong>Storyline</strong>.</p>
  <p class="indent">Shuffle other cards into the deck.</p>
  <p>Dilemma → <strong>Time Counter</strong></p>
  <p>Event or Trigger → <strong>Event area</strong></p>
{/snippet}

{#snippet setup()}
  <h3>Realm Board <small>(p. 7)</small></h3>
  <p>Flip each Resource&nbsp;marker like&nbsp;a&nbsp;coin.</p>
  <p>
    Place the {@render deco("stability")} Stability and each Resource marker on the middle space of its track.
  </p>
  <p>Place 3 {@render icon("power")} Power in the center&nbsp;of&nbsp;the&nbsp;Balance.</p>
  <h3>Each player <small>(p. 8)</small></h3>
  <p>Lay your Vote cards face up<br />in front of your House screen.</p>
  <p>Place 8 {@render icon("power")} Power and 10 {@render icon("coin")} Coins behind it.</p>
  <h3>Prestige {@render deco("prestige")} <small>(p. 9)</small></h3>
  <p><strong>Highest</strong> takes the {@render deco("leader")} Leader token.</p>
  <p><strong>Lowest</strong> takes the {@render deco("moderator")} Moderator token.</p>
  <p class="prestige-tie"><em>Ties: higher House number ranks higher.</em> <small>(p. 6)</small></p>
  <h3>Secret Agendas {@render icon("agenda")} <small>(p. 8)</small></h3>
  <p>Shuffle the cards and set 1 aside unseen.</p>
  <p>
    From lowest to highest {@render deco("prestige")} Prestige,<br />each player picks 1 and passes the rest.
  </p>
  <p>Return unused cards to the box unseen.</p>
  <h3>Dilemma deck <small>(p. 9)</small></h3>
  <p>Shuffle art side up. Put the Cover tile on top.</p>
  <h3>Legacy Effects <small>(p. 10)</small></h3>
  <p><em>Skip this step in the first game.</em></p>
{/snippet}

{#snippet legacy()}
  <p><strong>Events</strong> <small>(p. 10)</small> Follow each card's text.</p>
  <p class="storylines"><strong>Storylines</strong> <small>(p. 10)</small> Group Story cards by symbol.</p>
  <p class="step">Stack each with the highest number on top.</p>
  <p class="step">Only the top Story card's abilities are active.</p>
  <h3>Achievements and Story&nbsp;cards&nbsp;<small>(pp. 13-14)</small></h3>
  <p class="step">Apply only unlocked setup effects.</p>
  <p class="step"><em>Don't repeat one-time effects.</em></p>
  <h3>Displayed Chronicle&nbsp;stickers&nbsp;<small>(pp. 10-11)</small></h3>
  <p class="step">Mark 1 empty square per sticker.</p>
  <p class="step hanging">
    <strong>Positive:</strong> move the Resource up 1.<br />The signer gains 1 {@render deco("power")} Power.
  </p>
  <p class="step hanging">
    <strong>Negative:</strong> move the Resource down 1.<br />The signer loses 1 {@render deco("power")} Power.
  </p>
  <p class="step"><em>Don't flip markers or move Stability.</em></p>
  <h3>Open Agendas <small>(p. 12)</small></h3>
  <p class="step hanging">
    <strong>Match</strong> stickers by Resource and sign (+/&minus;).<br /><em>Ignore stickers signed by absent Houses.</em>
  </p>
  <p class="step hanging">
    <strong>Assign</strong> the token to the signer of the sticker with the <strong>fewest marks</strong>.<br /><em>
      Ties favor the rightmost sticker.
    </em>
  </p>
  <p class="step hanging"><strong>Keep</strong> up to 2 Positive and 2&nbsp;Negative tokens per&nbsp;House. Discard extras.</p>
{/snippet}

<main aria-labelledby="cards-title">
  <svg width="0" height="0" aria-hidden="true" class="absolute">
    <filter id="score-icon" color-interpolation-filters="sRGB">
      <!-- The gold and charcoal artwork has little blue. Mask out the white backing. -->
      <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 -1.6 1.6 0" />
    </filter>
  </svg>
  <h1 id="cards-title" class="visually-hidden">The King's Dilemma reference cards</h1>
  {#each printSheets as sheet (sheet)}
    <div class="sheet">
      {#each sheet as entry, index (index)}
        {@render card(entry, true)}
      {/each}
    </div>
  {/each}
  <div class="screen-only">
    {#each Object.values(cards) as entry (entry)}
      {@render card(entry)}
    {/each}
  </div>
</main>

<style>
  /* The print line counts rely on Georgia's metrics. Use its metric-compatible
     fallback on screen too so the fonts are ready when Android starts printing. */
  @font-face {
    src: url("/kings-dilemma/fonts/gelasio-latin-400-normal.woff2") format("woff2");
    font-family: Gelasio;
  }

  @font-face {
    font-weight: 700;
    src: url("/kings-dilemma/fonts/gelasio-latin-700-normal.woff2") format("woff2");
    font-family: Gelasio;
  }

  @font-face {
    font-style: italic;
    src: url("/kings-dilemma/fonts/gelasio-latin-400-italic.woff2") format("woff2");
    font-family: Gelasio;
  }

  main {
    --gold: #ae995b;
    --icon: 1.15em;
    background: var(--contrast-foreground);
    color: var(--contrast);
    line-height: 1.5;
    font-family: Georgia, Gelasio, serif;
    font-variant-numeric: lining-nums;
    text-wrap-style: pretty;
  }

  section {
    border: solid var(--gold);
  }

  h2 {
    font-size: var(--heading);
    line-height: 1.5;
    text-align: center;
  }

  h3 {
    font-weight: bold;
  }

  small {
    font-weight: normal;
    font-size: 0.85em;
    white-space: nowrap;
  }

  button {
    display: block;
  }

  .setup-card h2,
  .phases-card h2,
  .legend h2 {
    font-size: var(--large);
  }

  h2 + p {
    font-size: var(--heading);
    line-height: 1;
    text-align: center;
  }

  .setup-card h2 + p {
    margin-block-end: 0.25em;
  }

  section:not(.legend, .score-card),
  .sheet section,
  .content {
    display: flex;
    flex-direction: column;
  }

  .content {
    padding: 0 calc(0.5 * var(--unit)) calc(0.5 * var(--unit));
  }

  .symbols {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--unit);
  }

  .symbol,
  .meaning {
    display: flex;
    align-items: center;
    gap: var(--unit);
  }

  .description {
    grid-column: 1 / -1;
  }

  .symbol img {
    inline-size: calc(4 * var(--unit));
    block-size: calc(4 * var(--unit));
    object-fit: contain;
  }

  ul {
    list-style-position: inside;

    li::marker {
      content: "● ";
    }
  }

  ol {
    list-style: decimal inside;

    li::marker {
      font-variant-numeric: inherit;
    }
  }

  .score-intro span {
    white-space: nowrap;
  }

  .phases-card .content {
    padding: 0 0 var(--unit);
    line-height: 1.5;
    text-wrap: balance;

    > p:not(.round) {
      margin-block-start: var(--phase-gap);
      padding-inline: var(--unit) calc(0.5 * var(--unit));
    }

    .round {
      margin-inline-start: calc(2.5 * var(--unit));
      font-size: calc(1em / 1.5);
    }
  }

  .indent {
    margin-inline-start: calc(3 * var(--unit));
  }
  ul,
  ul p,
  .setup-card .content > p,
  .step {
    margin-inline-start: calc(1.5 * var(--unit));
  }
  .setup-card .content > p,
  .hanging {
    padding-inline-start: calc(1.5 * var(--unit));
    text-indent: calc(-1.5 * var(--unit));
  }

  hr {
    inline-size: 50%;
    margin: calc(0.5 * var(--unit)) auto;
    border-width: 1px 0 0;
    border-color: var(--gold);
  }

  .content img {
    display: inline;
    block-size: var(--icon);
    vertical-align: top;
  }

  .prestige,
  .crave {
    translate: 0 -0.04em;
  }

  .content img.sticker {
    block-size: 0.95em;
    vertical-align: calc((1cap - 0.95em) / 2);
  }

  .resources img {
    margin-inline: calc(0.25 * var(--unit));
  }

  .score-card {
    --icon: 1em;
    line-height: 1.2;
  }

  .score-intro,
  .tie {
    inline-size: min(100%, 17.3em);
    margin-inline: auto;
  }

  thead,
  .ranking-note,
  .meaning {
    font-size: 0.875em;
  }

  .ranking-note {
    margin-block-end: 0.5em;
    text-align: center;
  }

  .meaning {
    inline-size: min(100%, 19.1em);
    margin-inline: auto;
    gap: 0.35em;
    line-height: 1.1;
  }

  .meaning + .meaning {
    margin-block-start: calc(0.5 * var(--unit));
  }

  table {
    margin-block: calc(0.5 * var(--unit)) 0;
    border-block-start: calc(0.5 * var(--unit)) solid #d1d5db;
    text-align: center;
  }

  :is(th, td):not(:last-child) {
    border-inline-end: 1px solid var(--gold);
  }

  th {
    padding: calc(var(--unit) / 6);
    background: #d1d5db;
    font-weight: normal;
    vertical-align: bottom;
  }

  th:not([colspan]) {
    padding-block-end: calc(0.5 * var(--unit));
  }

  th:not([rowspan], [colspan]) {
    padding-block-start: 0;
  }

  th img {
    block-size: 1.25em;
    filter: url(#score-icon) drop-shadow(0 0 0.04em white) drop-shadow(0 0 0.04em white) drop-shadow(0 0 0.04em white);
  }

  th[rowspan] img {
    display: block;
    block-size: 1.3em;
    margin-inline: auto;
  }

  tbody {
    font-size: 1.125em;
    line-height: 1;
  }

  td {
    padding: calc(0.5 * var(--unit)) calc(var(--unit) / 6);
  }

  td img {
    margin-inline-start: 0.25em;
  }

  .and {
    font-size: 0.6em;
  }

  .meaning img {
    flex: none;
    inline-size: 1.9em;
    block-size: auto;
  }

  @media screen {
    main {
      container-type: inline-size;
      max-inline-size: 1000px;
      margin-inline: auto;
      margin-block-end: calc(var(--size-floating-control) + var(--inset-floating-control) + env(safe-area-inset-bottom));
    }

    .sheet {
      display: none;
    }

    .screen-only {
      /* Scale all cards to the width left after the desktop scrollbar. */
      --scale: min(100cqi, 100vh);
      --unit: calc(0.022 * var(--scale));
      --heading: calc(0.066 * var(--scale));
      --large: calc(0.099 * var(--scale));
      font-size: calc(2.25 * var(--unit));
    }

    section {
      border-width: calc(0.02 * var(--scale));
      cursor: pointer;
    }

    .legend {
      border-width: var(--unit);

      .symbols {
        padding: 0 var(--unit) var(--unit);
      }
    }

    @media (width < 48rem) {
      .screen-only section + section {
        border-block-width: 0 calc(0.02 * var(--scale));
      }
    }

    section:not(.legend, .score-card) {
      --unit: calc(0.032 * var(--scale));
      line-height: 1.35;
    }

    section:not(.score-card) .content img:not(.sticker) {
      vertical-align: calc((1cap - var(--icon)) / 2);
    }

    .setup-card {
      font-size: max(14px, 1.28 * var(--unit));
    }

    @container (max-width: 340px) {
      .prestige-tie {
        letter-spacing: -0.015em;
      }
    }

    .legacy-card {
      font-size: max(14px, 4 * var(--unit) / 3);
    }

    .phases-card .content {
      --phase-gap: 0.66em;
      font-size: calc(2 * var(--unit));
    }

    .resolution-card {
      font-size: calc(1.67 * var(--unit));
    }

    .vote-card {
      font-size: calc(1.54 * var(--unit));
    }

    .end-card {
      font-size: calc(1.5 * var(--unit));
    }

    .score-card {
      --unit: calc(0.031 * var(--scale));
      font-size: calc(1.61 * var(--unit));

      .content {
        padding-inline: var(--unit);
        gap: 0.19em;
      }
    }
  }

  @page reference-cards {
    size: portrait;
    margin: 0;
  }

  @media print {
    :global(html):has(main) {
      background: var(--contrast-foreground) !important;
      color-scheme: light;
    }
    .sheet ~ .screen-only,
    main ~ :global(*) {
      display: none;
    }

    main {
      print-color-adjust: exact;
      page: reference-cards;
      /* Scale type and spacing together when printer margins reduce the
         available width or height below the A4 and Letter layouts. */
      --print-pt: min(1pt, 100vw / 600, 100vh / 792);
      --unit: calc(9 * var(--print-pt));
      --heading: 1.25em;
      --large: 1.5em;
    }

    .setup-card,
    .legend {
      --heading: calc(16 * var(--print-pt));
      --large: calc(1.5 * var(--heading));
    }

    .sheet {
      display: grid;
      grid-template-rows: repeat(2, minmax(0, 1fr));
      grid-template-columns: repeat(2, minmax(0, 1fr));
      block-size: 100vh;
      gap: 2px;
      background: #fff;
      break-inside: avoid;
    }

    .sheet + .sheet {
      break-before: page;
    }

    section {
      border-width: calc(2 * var(--unit));
    }

    section:not(.score-card, .phases-card) .content {
      container-type: size;
      flex: 1;

      /* Recheck --lines after copy changes. Wrapped lines count toward the printable height. */
      > :not(hr) {
        line-height: calc((100cqh - var(--divider, 0px)) / var(--lines));
      }
    }

    section:not(.score-card) .content img:not(.sticker) {
      position: relative;
      top: calc((1lh - var(--icon)) / 2);
    }

    .content small {
      line-height: 1;
    }

    .storylines {
      letter-spacing: -0.015em;
    }

    ul,
    .prestige-tie {
      margin-inline-end: -0.3em;
    }

    .symbols {
      flex: auto;
      align-content: space-between;
      gap: calc(3.5 * var(--print-pt)) calc(4 * var(--print-pt));
    }

    .legend {
      padding: 0 calc(0.5 * var(--unit)) calc(0.5 * var(--unit));
      font-size: min(1.62vh, 2.27vw);
      line-height: 1.25;

      .symbol img {
        inline-size: 1.5em;
        block-size: 1.5em;
      }
    }
    .score-card {
      --heading: 1.5em;
      font-size: calc(14.5 * var(--print-pt));

      .content {
        flex: auto;
        justify-content: space-between;
      }
    }
    .vote-card {
      --lines: 17;
      --divider: calc(var(--unit) + 2px);
      font-size: min(14 * var(--print-pt), 2.27vw);
    }
    .end-card {
      --lines: 18;
      font-size: calc(13.5 * var(--print-pt));
    }
    .phases-card {
      container-type: inline-size;
      font-size: calc(17.5 * var(--print-pt));

      .content {
        --phase-gap: auto;
        flex: 1;
        font-size: min(18.5 * var(--print-pt), 6.72cqi);
      }
    }
    .resolution-card {
      --lines: 16;
      font-size: min(15.5 * var(--print-pt), 2.46vw);
    }
    .setup-card,
    .legacy-card {
      --lines: 22;
    }
    .setup-card {
      font-size: calc(11.5 * var(--print-pt));
    }
    .legacy-card {
      font-size: calc(12 * var(--print-pt));
    }
  }
</style>
