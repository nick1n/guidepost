<script lang="ts">
  import { resolve } from "$app/paths";
</script>

<svelte:head>
  <title>Quick Start | Guidepost</title>
</svelte:head>

<main>
  <h1>coming soon</h1>

  <nav aria-labelledby="showdown-previews">
    <h2 id="showdown-previews">Showdown design previews</h2>
    <a href={resolve("/kdm/previews/showdown1")}>Showdown draft 1</a>
    <a href={resolve("/kdm/previews/showdown2")}>Showdown draft 2</a>
    <a href={resolve("/kdm/previews/showdown3")}>Showdown draft 3</a>
    <a href={resolve("/kdm/previews/showdown4")}>Showdown draft 4</a>
    <a href={resolve("/kdm/previews/showdown5")} data-sveltekit-reload>Showdown draft 5</a>
    <a href={resolve("/kdm/previews/showdown6")} data-sveltekit-reload>Showdown draft 6</a>
    <a href={resolve("/kdm/previews/showdown7")} data-sveltekit-reload>Showdown draft 7</a>
    <a href={resolve("/kdm/previews/showdown8")} data-sveltekit-reload>Showdown draft 8</a>
    <a href={resolve("/kdm/previews/showdown9")} data-sveltekit-reload>Showdown draft 9</a>
  </nav>
</main>

<style>
  main {
    padding: 1.5rem;
  }

  nav {
    display: grid;
    justify-items: start;
    margin-block-start: 1.5rem;
    gap: 0.75rem;
  }

  a {
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 0.2em;

    &:hover {
      color: var(--foreground);
    }
  }
</style>
