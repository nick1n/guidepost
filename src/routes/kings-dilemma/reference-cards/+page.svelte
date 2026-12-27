<script lang="ts">
  import { asset } from "$app/paths";
  import { getSiteMenu } from "#lib/app/menu/site-menu.svelte.ts";
  import MenuRow from "#lib/components/ui/MenuRow.svelte";
  import PageMenu from "#lib/app/menu/PageMenu.svelte";
  import { flushSync, type Snippet } from "svelte";

  const printOptions = [
    { players: 5, label: "Print cards for 5 players", pages: 6 },
    { players: 4, label: "Print cards for 4 or fewer", pages: 5 },
  ] as const;
  type PlayerCount = (typeof printOptions)[number]["players"];
  type PrintMode = PlayerCount | "all";
  const menu = getSiteMenu();
  let printMode = $state<PrintMode>();
  let printRequested = false;

  function printCards(count: PlayerCount) {
    printMode = count;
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
    if (!printMode) flushSync(() => (printMode = "all"));
  }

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
    sign: "Sign name of House",
    mark: "Mark each use",
    achievements: "House Achievements",
    "effect-one": "Effect one time, when gained",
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
    className: string;
    body: Snippet<[boolean]>;
    expanded: boolean;
  }

  // Entries follow the screen order. The print sheets arrange these same cards for cutting.
  const cards = $state({
    setup: { title: "Game Setup", subtitle: "Every game (p. 7)", className: "setup-card", body: setup, expanded: false },
    legacy: { title: "Legacy effects (p. 10)", className: "legacy-card", body: legacy, expanded: false },
    legend: { title: "Legend of Symbols", className: "legend", body: legend, expanded: true },
    phases: { title: "Game round", subtitle: "Phases", className: "phases-card", body: phases, expanded: true },
    vote: { title: "Vote of the Council (p. 16)", className: "vote-card", body: vote, expanded: true },
    resolution: { title: "Dilemma Resolution (p. 23)", className: "resolution-card", body: resolution, expanded: false },
    end: { title: "End of the Game (p. 30)", className: "end-card", body: end, expanded: false },
    score: { title: "Campaign Score (p. 33)", className: "score-card", body: score, expanded: false },
  });
</script>

<svelte:window {onbeforeprint} onafterprint={() => (printMode = undefined)} />

<svelte:head>
  <title>The King's Dilemma reference cards | Guidepost</title>
</svelte:head>

<PageMenu launcher="overlay">
  {#snippet children({ main })}
    {#if main}
      <div class="menu-group" role="group" aria-label="Print options">
        {#each printOptions as option (option.players)}
          <MenuRow
            label={option.label}
            subtitle="{option.pages} pages. Print double-sided and flip on the long edge."
            icon="i-material-symbols:print-outline"
            onclick={() => printCards(option.players)}
          />
        {/each}
      </div>
    {/if}
  {/snippet}
</PageMenu>

{#snippet card(entry: Card, printed = false)}
  {#snippet heading()}
    {#if entry.subtitle}
      <span class="large">{entry.title}</span>
      {entry.subtitle}
    {:else}
      {entry.title}
    {/if}
  {/snippet}

  <section class={entry.className}>
    <h2>
      {#if printed}
        {@render heading()}
      {:else}
        <button type="button" class="full-width" aria-expanded={entry.expanded} onclick={() => (entry.expanded = !entry.expanded)}>
          {@render heading()}
        </button>
      {/if}
    </h2>
    {#if printed || entry.expanded}
      {@render entry.body(printed)}
    {/if}
  </section>
{/snippet}

{#snippet i(name: SymbolName, alt = symbols[name])}
  <img src={asset(`kings-dilemma/${name}.webp`)} {alt} />
{/snippet}

{#snippet legend(printed: boolean)}
  <div class="symbols">
    {#each printed ? playerSymbols : names as name (name)}
      <div class={["symbol", descriptions.includes(name) && "description"]}>
        {@render i(name, "")}
        {symbols[name]}
      </div>
    {/each}
  </div>
{/snippet}

{#snippet score(printed: boolean)}
  <div class="content">
    <div>
      Based on {@render i("agenda")} Rank and how the King's reign ended, each House gains
      {@render i("prestige")}/{@render i("crave")}.
    </div>
    <div class="tie"><em>Tied players receive the same amount.</em></div>
    <table class="full-width">
      <thead>
        <tr>
          <th rowspan="2">
            {@render i("agenda")}Rank
          </th>
          <th rowspan="2">
            {@render i("death", "")}King died
          </th>
          <th colspan="2">King abdicated</th>
        </tr>
        <tr>
          <th>{@render i("stability")} max</th>
          <th>{@render i("stability")} min</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>1st</td>
          <td>+5{@render i("prestige")}</td>
          <td>+3{@render i("prestige")}</td>
          <td>+3{@render i("crave")}</td>
        </tr>
        <tr>
          <td>2nd</td>
          <td>+4{@render i("prestige")}</td>
          <td>+2{@render i("prestige")}</td>
          <td>+2{@render i("crave")}</td>
        </tr>
        <tr>
          <td>
            3rd
            <div class="and">&amp;</div>
            4th
          </td>
          <td>
            +2{@render i("prestige")}{#if printed}<br />{/if}+1{@render i("crave")}
          </td>
          <td>+1{@render i("prestige")}</td>
          <td>+1{@render i("crave")}</td>
        </tr>

        <tr>
          <td>
            Last<sup>*</sup>
          </td>
          <td>+2{@render i("crave")}</td>
          <td>+2{@render i("crave")}</td>
          <td>+2{@render i("prestige")}</td>
        </tr>
      </tbody>
    </table>
    <div class="ranking-note">*At least one player is always ranked last.</div>
    <div class="meaning">
      <div class="badge">{@render i("prestige", "")}</div>
      <div>Prestige: the legacy of your House as a promoter of the Kingdom of Ankist.</div>
    </div>
    <div class="meaning">
      <div class="badge">{@render i("crave", "")}</div>
      <div>Crave: the legacy of your House in a struggle for power with other Houses.</div>
    </div>
  </div>
{/snippet}

{#snippet vote(printed: boolean)}
  <div class="content">
    <div>Starting with the Leader, choose 1 of the following, <em>it cannot be changed later:</em></div>
    <div class="choice">● Bid at least 1 {@render i("power")} on <strong>Aye</strong> or <strong>Nay</strong></div>
    <div class="indent"><em>May increase existing bid.</em></div>
    <div class="indent">
      <em>If new high bid, seize {@render i("leader", "")} Leader.</em>
    </div>
    <div class="choice">
      ● Pass to become {@render i("moderator", "")} <strong>Moderator</strong> <span>+1{@render i("coin")}</span>
    </div>
    <div class="indent"><em>Max one player each vote.</em></div>
    <div class="choice">● Pass to <strong>Gather Power</strong> +1 {@render i("coin")}</div>
    <div class="hanging">Bargains are binding if {@render i("coin")} is exchanged.</div>
    <div class="hanging before">Continue clockwise to player before Leader.</div>
    <hr />
    <div class="hanging after">
      Highest total {@render i("power")} bid <strong>wins vote</strong> and takes {#if printed}<br />{/if}
      {@render i("leader", "")} Leader. <em>Moderator breaks ties</em>.
    </div>
    <div class="hanging">All players who Gather Power equally share {@render i("power")} from the Balance.</div>
    <div class="hanging">Losing side reclaims all their {@render i("power")} bid.</div>
    <div class="hanging">Winning side places all their {@render i("power")} bid onto the Balance for future votes.</div>
  </div>
{/snippet}

{#snippet end()}
  <div class="content">
    <div>
      When King {@render i("stability", "")} <strong>abdicates</strong> or {@render i("death", "")}
      <strong>dies</strong>.
    </div>
    <div>
      <strong>Calculate {@render i("agenda")} Scores</strong> (p. 30)
    </div>
    <div class="step">Secret Agenda Cards:</div>
    <div class="indent">Resource Goal + {@render i("coin")} Ranking</div>
    <div class="step">Open Agenda Tokens (±3 {@render i("agenda")}, ±1 {@render i("agenda")})</div>
    <div class="step">Power Majority (+2 {@render i("agenda")}, +1 {@render i("agenda")})</div>
    <div class="step">
      <em>All ties score the same {@render i("agenda")} amount.</em>
    </div>
    <div><strong>Mark Realm Chronicles</strong> (p. 33)</div>
    <div class="step">Record each Ranking and Score.</div>
    <div class="step">Gain {@render i("prestige", "")} Prestige, {@render i("crave", "")} Crave.</div>
    <div class="step">1st rank House names next King.</div>
    <div><strong>Check House Achievements</strong> {@render i("achievements", "")} (p. 34)</div>
    <div><strong>Update House Alignments</strong> (p. 34)</div>
    <div><strong>Save Game</strong> (p. 34)</div>
    <div class="step">Shuffle {@render i("trigger", "")} Trigger + Dilemma deck</div>
    <div class="step">Trash resolved cards</div>
    <div class="step">Secret Agenda + Vote cards</div>
    <div class="step">Save all Story + {@render i("event", "")} Event cards</div>
  </div>
{/snippet}

{#snippet phases()}
  <div class="phases">
    <div><strong>Draw Dilemma Card</strong> (p. 15)</div>
    <div>Place <strong>Outcome Tokens</strong> (p. 16)</div>
    <div><strong>Vote</strong> of the Council (p. 16)</div>
    <div><strong>Vote Resolution</strong> (p. 20)</div>
    <div><strong>Dilemma Resolution</strong> (p. 23)</div>
    <div>Check for <strong>Game End</strong> (p. 29)</div>
  </div>
  <div class="round">If king abdicates or dies:</div>
  <div class="next">go to End of Game.</div>
  <div class="round last">If not: next Round.</div>
{/snippet}

{#snippet resolution()}
  <div class="content">
    <div>Turn Dilemma card over for Aye or Nay. Read the <strong>Outcome</strong>.</div>
    <div>Apply Realm <strong>changes</strong> (left to right):</div>
    <div class="indent">
      Resources
      <span class="resources">
        {@render i("influence")}
        {@render i("wealth")}
        {@render i("morale")}
        {@render i("welfare")}
        {@render i("knowledge")}
      </span>
    </div>
    <div class="indent">Stability {@render i("stability", "")}</div>
    <div class="indent">Momentum</div>
    <div>If a <span class="sticker">{@render i("sticker", "")}</span> Chronicle <strong>Sticker</strong>:</div>
    <div class="indent">Leader applies and <strong>signs</strong>.</div>
    <div>If an {@render i("envelope", "")} <strong>Envelope</strong>:</div>
    <div class="indent"><strong>Open</strong> the Envelope.</div>
    <div class="indent"><strong>Read</strong> first Story Card.</div>
    <div class="indent">Leader signs <strong>card</strong>.</div>
    <div class="indent">Place card in <strong>Storyline</strong>.</div>
    <div class="indent"><strong>Shuffle</strong> others into deck.</div>
    <div>Place resolved Dilemma card on</div>
    <div><strong>Time Counter</strong>.</div>
  </div>
{/snippet}

{#snippet setup()}
  <div class="content">
    <div>Set up the <strong>Realm Board:</strong> (p. 7)</div>
    <div class="step">For each <strong>Resource marker:</strong></div>
    <div class="indent">Flip to randomize its side.</div>
    <div class="indent">Place it on the middle position.</div>
    <div class="hanging">Place the {@render i("stability", "")} <strong>Stability marker</strong> on the middle position.</div>
    <div>Place 3 {@render i("power")} <strong>Power</strong> on the Balance.</div>
    <div>For each player: (p. 8)</div>
    <div class="step">Set up <strong>House screen</strong>.</div>
    <div class="step">Place <strong>vote cards</strong> in front.</div>
    <div class="step">
      Take 8 {@render i("power")} <strong>Power</strong>, 10 {@render i("coin")} <strong>Coin</strong>.
    </div>
    <div class="indent">Place behind screen.</div>
    <div>Player with highest {@render i("prestige")} Prestige:</div>
    <div class="step">Take {@render i("leader", "")} <strong>Leader token</strong>. (p. 9)</div>
    <div class="indent"><em>Higher House number breaks ties.</em></div>
    <div>Player with lowest {@render i("prestige")} Prestige:</div>
    <div class="step">Take {@render i("moderator", "")} <strong>Moderator token</strong>. (p. 9)</div>
    <div class="indent"><em>Lower House number breaks ties.</em></div>
    <div>{@render i("agenda")} <strong>Secret Agendas:</strong> (p. 8)</div>
    <div class="step">Shuffle <strong>Secret Agenda</strong> cards.</div>
    <div class="step">Remove 1 random card unseen.</div>
    <div class="step hanging">Each player, from lowest {@render i("prestige")} Prestige to highest.</div>
    <div class="step hanging">Choose a <strong>Secret Agenda</strong> from remaining cards.</div>
    <div class="step hanging">Pass remaining cards to next player in increasing {@render i("prestige")} Prestige order.</div>
    <div class="step">Remove remaining cards from game.</div>
    <div>If this is <strong>not the first game:</strong></div>
    <div class="step">Shuffle the existing <strong>Dilemma deck</strong>.</div>
    <div class="indent">Cover it with the cover tile. (p. 9)</div>
    <div class="step">Apply <strong>Legacy effects</strong>. (p. 10)</div>
  </div>
{/snippet}

{#snippet legacy()}
  <div class="content">
    <div class="hanging"><strong>Set up Event cards:</strong> use instructions on each card. (p. 10)</div>
    <div class="hanging"><strong>Story Legacy:</strong> For each Storyline:</div>
    <div class="step hanging">Order Story cards with highest number on top. (p. 10)</div>
    <div class="step hanging">Top-most card is in effect.</div>
    <div><strong>House Achievements:</strong> Each House:</div>
    <div class="step hanging">Review Achievements. (p. 13) Any that are complete (all squares marked) are now in effect.</div>
    <div class="hanging">For each displayed Chronicle Sticker:</div>
    <div class="hanging"><strong>Chronicle Ageing:</strong> (p. 10) Mark 1 empty square (if any) on the sticker.</div>
    <div class="hanging"><strong>Resource Legacy:</strong> (p. 11) Change Resource position up (positive) or down (negative).</div>
    <div class="hanging"><strong>Power Legacy:</strong> (p. 11) For each House:</div>
    <div class="step hanging">
      For every displayed Chronicle Sticker signed by that House, increase (if positive) or decrease (if negative) starting Power.
    </div>
    <div><strong>Open Agendas:</strong> (p. 12)</div>
    <div class="step">For each Resource:</div>
    <div class="step hanging">
      Assign the Positive and Negative (respectively) Open Agenda to the House who signed the most recent positive or negative Chronicle
      Sticker for the resource.
    </div>
    <div class="step hanging">
      Each House should have maximum two Positive and two Negative Open Agendas. If more, discard extras (player chooses).
    </div>
  </div>
{/snippet}

{#snippet sheet(topLeft: Card, topRight: Card, bottomLeft: Card, bottomRight: Card)}
  <div class="sheet">
    {@render card(topLeft, true)}
    {@render card(topRight, true)}
    {@render card(bottomLeft, true)}
    {@render card(bottomRight, true)}
  </div>
{/snippet}

<main aria-label="The King's Dilemma reference cards">
  {#if printMode}
    {#each [cards.legend, cards.score, cards.vote, cards.end] as entry (entry)}
      {@render sheet(entry, entry, entry, entry)}
    {/each}
    {#if printMode !== 4}
      {@render sheet(cards.legend, cards.vote, cards.phases, cards.resolution)}
      <!-- Swap columns on the back for portrait printing with a long-edge flip. -->
      {@render sheet(cards.end, cards.score, cards.legacy, cards.setup)}
    {/if}
    {#if printMode !== 5}
      {@render sheet(cards.phases, cards.setup, cards.resolution, cards.legacy)}
    {/if}
  {/if}
  <div class="screen-only">
    {#each Object.values(cards) as entry (entry)}
      {@render card(entry)}
    {/each}
  </div>
</main>

<style>
  main {
    /* Keep the original proportions once the cards reach their maximum width. */
    --card-max: 1000px;
    --scale: min(100vmin, var(--card-max));
    --unit: calc(0.022 * var(--scale));
    --gold: #ae995b;
    --heading: calc(3 * var(--unit));
    --large: calc(4.5 * var(--unit));
    --body: calc(2.25 * var(--unit));
    --icon: calc(3 * var(--unit));
    background: var(--contrast-foreground);
    color: var(--contrast);
    font:
      var(--body) / 1.5 ui-serif,
      Georgia,
      Cambria,
      "Times New Roman",
      Times,
      serif;
    text-wrap-style: auto;
  }

  section {
    border: calc(0.02 * var(--scale)) solid var(--gold);
  }

  h2 {
    font-size: var(--heading);
    text-align: center;
  }

  button {
    display: block;
  }

  .large,
  .legend h2 {
    display: block;
    font-size: var(--large);
    line-height: 1.5;
  }

  .phases-card h2,
  .setup-card h2 {
    line-height: 1;
  }

  .content,
  .legend,
  .setup-card h2 {
    padding: 0 var(--unit) var(--unit);
  }

  .screen-only .legend {
    border-width: var(--unit);
  }

  .symbols,
  .phases {
    display: grid;
    gap: var(--unit);
  }

  .symbols {
    grid-template-columns: repeat(2, minmax(0, 1fr));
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

  .phases {
    padding-inline: var(--unit);
  }

  .round {
    padding-inline-start: calc(2.5 * var(--unit));
  }
  .next {
    padding-inline-start: calc(4 * var(--unit));
  }
  .last {
    padding-block-end: var(--unit);
  }

  .indent {
    margin-inline-start: calc(3 * var(--unit));
  }
  .step {
    margin-inline-start: calc(1.5 * var(--unit));
  }
  .hanging {
    padding-inline-start: calc(1.5 * var(--unit));
    text-indent: calc(-1.5 * var(--unit));
  }
  .before {
    padding-block-end: calc(0.5 * var(--unit));
  }
  .after {
    padding-block-start: calc(0.5 * var(--unit));
  }
  hr {
    inline-size: 50%;
    margin-inline: auto;
    border-block-start: 2px solid;
  }

  .content img {
    display: inline;
    block-size: var(--icon);
    vertical-align: top;
  }

  .resources img {
    margin-inline: calc(0.25 * var(--unit));
  }

  .sticker img {
    block-size: var(--body);
    vertical-align: text-top;
  }

  .score-card {
    font-size: calc(1.875 * var(--unit));
  }

  .screen-only .tie {
    padding-inline-start: var(--unit);
  }

  table {
    margin-block: calc(1.5 * var(--unit));
    text-align: center;
  }

  th,
  td {
    padding: calc(0.25 * var(--unit));
  }

  :is(th, td):not(:last-child) {
    border-inline-end: 2px solid #4b5563;
  }

  th {
    padding-block: calc(0.5 * var(--unit));
    background: #d1d5db;
    font-weight: normal;
    vertical-align: bottom;
  }

  th img {
    mix-blend-mode: multiply;
  }
  th[rowspan] img {
    display: block;
    margin-inline: auto;
  }

  tbody {
    font-size: var(--body);
  }

  .and {
    margin-block: calc(-1 * var(--unit));
    font-size: var(--unit);
  }

  .badge {
    display: flex;
    align-items: center;
    inline-size: calc(6 * var(--unit));
    block-size: calc(4 * var(--unit));
  }
  .badge img {
    inline-size: 100%;
    block-size: auto;
  }

  @media screen {
    main {
      max-inline-size: var(--card-max);
      margin-inline: auto;
    }

    .sheet {
      display: none;
    }

    .screen-only > section:last-child .content {
      padding-block-end: calc(var(--size-floating-control) + var(--inset-floating-control) + env(safe-area-inset-bottom));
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
      --unit: 9pt;
      --heading: 1.25em;
      --large: 1.5em;
      --body: var(--unit);
      --icon: 1.15em;
      line-height: 1.2;
      text-wrap-style: pretty;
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

    .choice {
      margin-inline-start: var(--unit);
    }

    .choice span {
      white-space: nowrap;
    }

    .sheet + .sheet {
      break-before: page;
    }

    section,
    .content {
      display: flex;
      flex-direction: column;
    }

    section {
      border-width: calc(2 * var(--unit));
    }

    /* Keep the type large and distribute the space left after wrapping on each paper size. */
    .symbols,
    .phases {
      flex: auto;
      align-content: space-between;
      gap: 4pt;
    }

    .content {
      flex: auto;
      justify-content: space-between;
    }

    .content,
    .legend {
      padding: 0 calc(0.5 * var(--unit)) calc(0.5 * var(--unit));
    }

    .legend {
      font-size: 1.6vh;
      line-height: 1.25;
    }

    h2 {
      line-height: 1.5;
    }
    .large {
      font-size: 1.2em;
    }
    .symbol img {
      inline-size: 1.5em;
      block-size: 1.5em;
    }
    .score-card {
      --icon: 1em;
      font-size: 14.5pt;
    }
    .score-card h2 {
      font-size: 1.5em;
    }
    .score-card .content > div:first-child img {
      vertical-align: text-top;
    }
    table {
      margin-block: 6px 0;
      border-block-start: 6px solid #d1d5db;
    }
    thead,
    .ranking-note,
    .meaning {
      font-size: 0.875em;
    }
    th {
      padding: 2px;
    }
    th:not([colspan]) {
      padding-block-end: calc(0.5 * var(--unit));
    }
    th:not([rowspan], [colspan]) {
      padding-block-start: 0;
    }
    th img {
      block-size: 1.25em;
      mix-blend-mode: darken;
    }
    tbody {
      font-size: 1.125em;
      line-height: 1;
    }
    td {
      padding: 6px 2px;
    }
    td img {
      margin-inline-start: 0.25em;
    }
    :is(th, td):not(:last-child) {
      border-inline-end: 1px solid var(--gold);
    }
    .ranking-note {
      margin-block-end: 0.5em;
      text-align: center;
    }
    .badge {
      inline-size: calc(3 * var(--unit));
      block-size: calc(1.5 * var(--unit));
    }
    .meaning {
      gap: calc(0.5 * var(--unit));
      line-height: 1.1;
    }
    .meaning + .meaning {
      margin-block-start: 6px;
    }
    .vote-card,
    .end-card {
      font-size: 14pt;
    }
    .phases-card {
      font-size: 18pt;
    }
    .phases {
      text-wrap: balance;
    }
    .resolution-card {
      font-size: 1.98vh;
    }
    .setup-card {
      font-size: 1.16vh;
    }
    .legacy-card {
      font-size: 10.25pt;
    }
    .and {
      margin-block: 0;
      font-size: 0.6em;
    }
    .setup-card h2 {
      padding: 0;
    }
    hr {
      border-width: 1px 0 0;
      border-color: var(--gold);
    }
  }
</style>
