<script lang="ts">
  import Header from "#lib/app/Header.svelte";
  import credits from "./credits.json";
</script>

<svelte:head>
  <title>Credits | Guidepost</title>
  <meta name="description" content="The creators, artists, groups, and tools that helped make Guidepost possible." />
</svelte:head>

<main>
  <span id="new-tab-description" hidden>Opens in a new tab</span>

  <Header title="Credits" subtitle="Creators, artists, groups, and tools that helped shape this site" />

  <div class="groups">
    {#each credits as { id, title, list } (id)}
      <section aria-labelledby={id}>
        <h2 {id}>{title}</h2>
        <ul>
          {#each list as credit (credit)}
            <li>
              {#if typeof credit !== "string"}
                <a class="credit" href={credit.href} target="_blank" aria-describedby="new-tab-description">
                  {credit.name}<span class="external-icon i-material-symbols:arrow-outward" aria-hidden="true"></span>
                </a>
              {:else}
                <span class="credit">{credit}</span>
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>

  <footer>
    <span class="heart-icon i-material-symbols:favorite" aria-hidden="true"></span>
    thank you.
  </footer>
</main>

<style>
  main {
    justify-self: center;
  }

  .credit:is(:hover, :focus-visible) {
    color: var(--accent);
  }

  .heart-icon {
    --size-icon: 1rem;
  }

  h2 {
    font-weight: var(--font-bold);
    font-family: var(--font-display);
  }

  section {
    display: grid;
    padding-block: 1rem;
    border-block-start: var(--border-width) solid var(--color-divider);

    &:first-of-type {
      border: 0;
    }
  }

  h2 {
    align-self: self-end;
    padding-inline: 1rem;
    font-size: var(--text-lg);
    line-height: 2rem;
    text-align: right;
  }

  .credit {
    display: inline-block;
    padding-inline: 1rem;
    line-height: 2rem;
  }

  .external-icon {
    color: var(--muted-foreground);
  }

  footer {
    margin-block: 1rem;
    color: var(--muted-foreground);
    text-align: center;
  }

  .heart-icon {
    margin-inline-end: 0.25rem;
    color: var(--accent-red);
    vertical-align: -0.125em;
  }

  @media (width >= 42rem) {
    .groups {
      display: grid;
      grid-template-columns: 0 max-content max-content;
    }

    section {
      grid-template-columns: subgrid;
      grid-column: 1 / -1;
    }

    h2 {
      grid-column: 2;
    }

    ul {
      grid-column: 3;
    }

    :is(h2, ul) {
      inline-size: auto;
    }
  }
</style>
