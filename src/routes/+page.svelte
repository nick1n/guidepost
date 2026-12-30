<script module lang="ts">
  import coreVersions from "#lib/gen/core-editions.json";

  type Accents = "primary" | "red";

  type NavigationDestination = {
    label: string;
    href: string;
    brand: "makerworld" | "cults3d";
  };

  type NavigationItem = {
    title: string;
    note: string;
    icon: string;
    href?: string;
    destinations?: [NavigationDestination, ...NavigationDestination[]];
    accent?: Accents;
    requiresCore?: boolean;
  };

  type NavigationSection = {
    id: string;
    label: string;
    items: NavigationItem[];
  };

  const quickStartHref = resolve("/kdm/start");
  const coreId = "core";
  const latestCoreVersion = coreVersions.at(-1)?.id;

  const navigationSections: NavigationSection[] = [
    {
      id: "kdm",
      label: "Kingdom Death: Monster",
      items: [
        // {
        //   title: "Quick Start",
        //   note: "Core - play first story showdown",
        //   icon: "i-material-symbols:play-circle-outline",
        //   href: quickStartHref,
        //   accent: "primary",
        //   requiresCore: true,
        // },
        {
          title: "Collection",
          note: "Keep track of all your content",
          icon: "i-material-symbols:inventory-2-outline-sharp",
          accent: "primary",
          href: resolve("/kdm/collection"),
        },
        {
          title: "Hunt Events",
          note: "Roll on the hunt event table",
          icon: "i-material-symbols:route-outline-sharp",
          href: resolve("/kdm/hunt"),
        },
        {
          title: "Tracks of Death",
          note: "Draw from three hunt decks",
          icon: "i-material-symbols:playing-cards-outline-sharp",
          href: resolve("/kdm/tracks"),
        },
        {
          title: "Reference Card Editor",
          note: "Create 2x2 gear sized cards",
          icon: "i-material-symbols:drive-file-rename-outline-sharp",
          href: resolve("/kdm/edit"),
        },
        {
          title: "My Reference Cards",
          note: "Printable gear sized cards",
          icon: "i-material-symbols:cards-stack-outline-sharp",
          href: "https://drive.google.com/drive/folders/1s0UYjqfaR6urHFEDEpu58-42G8GFrXAR?usp=sharing",
        },
      ],
    },
    {
      id: "other",
      label: "Other games",
      items: [
        {
          title: "Star Wars: Imperial Assault",
          note: "Campaign log spreadsheet",
          icon: "i-material-symbols:sheets-outline",
          href: "https://boardgamegeek.com/filepage/262016/",
        },
        {
          title: "The Queen's Dilemma",
          note: "Treasury insert and Ideology upgrades",
          icon: "i-material-symbols:3d-outline-sharp",
          destinations: [
            {
              label: "MakerWorld",
              href: "https://makerworld.com/en/models/2958034",
              brand: "makerworld",
            },
            {
              label: "Cults3D",
              href: "https://cults3d.com/en/3d-model/game/queens-dilemma-treasury-insert-ideology-markers",
              brand: "cults3d",
            },
          ],
        },
        // {
        //   title: "Dune: Imperium",
        //   note: "Player token upgrades",
        //   icon: "i-material-symbols:3d-outline-sharp",
        //   destinations: [
        //     {
        //       label: "MakerWorld",
        //       href: "https://makerworld.com/en/models/2958034",
        //       brand: "makerworld",
        //     },
        //     {
        //       label: "Cults3D",
        //       href: "https://cults3d.com/en/3d-model/game/queens-dilemma-treasury-insert-ideology-markers",
        //       brand: "cults3d",
        //     },
        //   ],
        // },
        {
          title: "The King's Dilemma",
          note: "Printable reference cards",
          icon: "i-material-symbols:print-outline",
          href: resolve("/kings-dilemma/reference-cards"),
        },
        {
          title: "Heat: Pedal to the Metal",
          note: "Old Legends Module",
          icon: "i-material-symbols:readiness-score-outline",
          href: resolve("/heat/legends"),
        },
      ],
    },
    {
      id: "links",
      label: "Links",
      items: [
        {
          title: "Repo",
          note: "Please report any issues",
          icon: "i-lucide:github",
          href: "https://github.com/nick1n/guidepost",
        },
        {
          title: "Credits",
          note: "Thank yous",
          icon: "i-material-symbols:favorite-outline",
          href: resolve("/credits"),
          accent: "red",
        },
      ],
    },
  ];
</script>

<script lang="ts">
  import { asset, resolve } from "$app/paths";
  import { Effect } from "effect";
  import { getAbortSignal, onMount, tick } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import FloatingButton from "#lib/components/FloatingButton.svelte";
  import Modal from "#lib/components/ui/Modal.svelte";
  import type TrailBackground from "#lib/components/TrailBackground.svelte";
  import VersionPicker from "#lib/kdm/catalog/ui/VersionPicker.svelte";
  import { getSiteMenu } from "#lib/app/menu/site-menu.svelte.ts";
  import { createHashRoute } from "#lib/app/navigation/hash-route.svelte.ts";
  import { navigate } from "#lib/app/navigation/navigate.ts";
  import { getAppPreferences } from "#lib/app/preferences/preferences.svelte.ts";
  import { paceBackground, trackViewportMotion } from "#lib/app/viewport-motion.ts";
  import { swipe } from "#lib/swipe.ts";
  import { getCollection } from "#lib/kdm/collection/state/collection.svelte.ts";
  import { getActions } from "#lib/app/actions.ts";
  import { editionName } from "#lib/kdm/collection/messages.ts";
  import { collectionKey } from "#lib/types/collection.ts";
  const collection = getCollection();
  const actions = getActions();
  const menu = getSiteMenu();
  const effects = getAppPreferences().effects;
  const logoSrc = asset("logo/guidepost-min.svg");
  const encounterPreview = createHashRoute({
    read: (hash) => hash === "#/encounters",
    format: (enabled: boolean) => (enabled ? "#/encounters" : ""),
  });

  let landing: HTMLElement;
  let heading: HTMLElement;
  let ownershipDialog: Modal;
  let quickStartTrigger: HTMLAnchorElement | undefined;
  let selectedCoreVersion = $state<string | undefined>(latestCoreVersion);
  let relighting = $state(false);
  let relightCount = $state(0);
  let ready = $state(false);
  let Trail = $state<typeof TrailBackground>();
  let toolsHidden = $state(false);
  let dragDistance = $state(0);
  let visibility = $state<DocumentVisibilityState>();
  let backgroundPaused = $state(false);
  const interacting = $derived(menu.open || dragDistance !== 0);

  const swipeTools = swipe({
    directions: ["left", "right"],
    duration: Infinity,
    onDrag(distance) {
      dragDistance = toolsHidden ? Math.min(0, distance) : Math.max(0, distance);
    },
    onSwipe(direction) {
      toolsHidden = direction === "right";
    },
  });

  async function showTools(event: MouseEvent) {
    backgroundPaused = true;
    toolsHidden = false;
    if (event.detail === 0) {
      await tick();
      landing.querySelector<HTMLAnchorElement>("nav a")?.focus();
    }
  }

  // Each layer can mount independently when the visual quality changes.
  function paceLantern(layer: Element) {
    if (prefersReducedMotion.current) return;
    const animation = layer.getAnimations()[0];
    const timing = animation?.effect?.getTiming();
    if (typeof timing?.duration === "number") {
      paceBackground(animation, timing.duration, { delay: timing.delay });
    }
  }

  function waitForSlides() {
    // The tools slide with transform and the drawer closes with translate.
    const slides = document
      .getAnimations()
      .filter(
        (animation) =>
          animation instanceof CSSTransition &&
          (animation.transitionProperty === "transform" || animation.transitionProperty === "translate"),
      );
    return Promise.allSettled(slides.map((slide) => slide.finished));
  }

  $effect(() => {
    if (interacting || visibility === "hidden") {
      backgroundPaused = true;
    } else if (backgroundPaused) {
      // A new drag can interrupt the slide before it finishes.
      const signal = getAbortSignal();
      void waitForSlides().then(() => {
        if (!signal.aborted) backgroundPaused = false;
      });
    }
  });

  onMount(() => {
    encounterPreview.synchronize();
    const lanterns = landing.querySelectorAll<HTMLElement>(".lantern");
    function moveLayers(x: number, y: number) {
      if (backgroundPaused) return;
      // Move whole layers without invalidating inherited styles on the map and SVG paths.
      heading.style.translate = `${-x}px ${-y}px`;
      const offset = `${x}px ${y}px`;
      for (const lantern of lanterns) lantern.style.translate = offset;
    }
    let stopTracking: (() => void) | undefined;
    let active = true;
    // Decode the rendered SVG's source through the browser image cache before revealing it.
    const logo = new Image();
    logo.src = logoSrc;
    void Promise.allSettled([document.fonts.ready, logo.decode()]).then(async () => {
      // Give hydration and font layout a frame before starting the slide transitions.
      if (!prefersReducedMotion.current) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      }
      if (!active) return;
      ready = true;
      await tick();
      if (!active) return;

      await waitForSlides();
      if (!active) return;

      // Keep sensor updates off the sliding layers until their entrance finishes.
      stopTracking = trackViewportMotion(moveLayers);
      const background = await import("#lib/components/TrailBackground.svelte").catch(() => undefined);
      if (active && background) Trail = background.default;
    });
    return () => {
      active = false;
      stopTracking?.();
    };
  });

  function onclick() {
    relighting = true;
  }

  function onanimationend() {
    relighting = false;
    // Give the next relight a fresh random() key shared by all the light layers.
    relightCount++;
  }

  function onpointerdown(event: PointerEvent) {
    event.preventDefault();
  }

  function openQuickStart(event: MouseEvent) {
    if (coreVersions.some((edition) => collection.get(collectionKey(coreId, edition.id)).owned)) return;
    if (!(event.currentTarget instanceof HTMLAnchorElement)) return;

    quickStartTrigger = event.currentTarget;
    event.preventDefault();
    selectedCoreVersion = latestCoreVersion;
    ownershipDialog.show();
  }

  function selectCoreVersion(version: string) {
    selectedCoreVersion = version;
  }

  function confirmCoreOwnership() {
    if (!selectedCoreVersion) return;
    const edition = coreVersions.find((edition) => edition.id === selectedCoreVersion);
    const save = Effect.suspend(() => {
      if (!edition) return Effect.succeed(false);
      const key = collectionKey(coreId, edition.id);
      if (collection.get(key).owned) return Effect.succeed(false);
      return collection.setManyOwned([key], true);
    });
    actions.run(save, {
      success: edition ? `${editionName({ item: { name: "Kingdom Death: Monster" }, edition })} marked as owned.` : false,
    });
    actions.run(continueToQuickStart(), { success: false });
  }

  function continueToQuickStart() {
    return navigate(quickStartHref, "Quick start could not be opened. Please try again.");
  }

  function restoreQuickStartFocus() {
    quickStartTrigger?.focus();
  }
</script>

<svelte:head>
  <title>Guidepost</title>
</svelte:head>

<svelte:document bind:visibilityState={visibility} />

{#snippet toolContent(i: NavigationItem)}
  <span class="tool-title">
    {i.title}
    {#if i.href?.startsWith("http") || i.destinations}
      <span class="external-icon i-material-symbols:arrow-outward" aria-hidden="true"></span>
    {/if}
  </span>
  <span class="tool-note">{i.note}{i.href || i.destinations ? "" : " - Coming soon"}</span>
  <span class={["tool-icon", i.icon]} aria-hidden="true"></span>
{/snippet}

<main
  bind:this={landing}
  {@attach swipeTools}
  class={["landing", ready && "is-ready", relighting && "is-relighting", relightCount > 0 && "is-brighter"]}
  style:--relight-key={`--guidepost-relight-${relightCount}`}
>
  <span id="new-tab-description" hidden>Opens in a new tab</span>

  <header bind:this={heading}>
    <h1><button type="button" tabindex="-1" aria-disabled={relighting} {onpointerdown} {onclick}>Guidepost</button></h1>
    <p class="tagline">
      <button type="button" tabindex="-1" aria-disabled={relighting} {onpointerdown} {onclick}>
        tools left here for the next player
      </button>
    </p>
  </header>

  {#if toolsHidden}
    <div class="show-tools">
      <FloatingButton label="Show Guidepost tools" aria-controls="guidepost-tools" onclick={showTools}>
        <span class="control-icon i-material-symbols:chevron-left" aria-hidden="true"></span>
      </FloatingButton>
    </div>
  {/if}

  <nav
    id="guidepost-tools"
    aria-label="Guidepost tools"
    inert={toolsHidden}
    class={[dragDistance !== 0 && "is-dragging"]}
    style:--guidepost-drag={`${dragDistance}px`}
  >
    {#each navigationSections as { id, label, items } (id)}
      <section aria-labelledby={id}>
        <h2 {id}>{label}</h2>
        {#each items as i (i.title)}
          {#if i.destinations}
            <div class={["tool has-destinations", i.accent && `accent-${i.accent}`]}>
              <a
                class={["tool-main", i.destinations[0].brand]}
                href={i.destinations[0].href}
                target="_blank"
                aria-describedby="new-tab-description"
              >
                {@render toolContent(i)}
              </a>
              <span class="tool-destinations">
                {#each i.destinations as destination (destination.href)}
                  <a
                    class={["destination", destination.brand]}
                    href={destination.href}
                    target="_blank"
                    aria-describedby="new-tab-description"
                  >
                    {destination.label}
                  </a>
                {/each}
              </span>
            </div>
          {:else if i.href}
            <a
              class={["tool", i.accent && `accent-${i.accent}`]}
              href={i.href}
              target={i.href.startsWith("http") ? "_blank" : undefined}
              aria-describedby={i.href.startsWith("http") ? "new-tab-description" : undefined}
              onclick={i.requiresCore ? openQuickStart : undefined}
            >
              {@render toolContent(i)}
            </a>
          {:else}
            <div class={["tool", i.accent && `accent-${i.accent}`]}>
              {@render toolContent(i)}
            </div>
          {/if}
        {/each}
      </section>
    {/each}
  </nav>

  <Modal
    bind:this={ownershipDialog}
    title="Core game required"
    description="The quick start prologue showdown requires the **Kingdom Death: Monster** core box. Please choose the version you own to add it to your collection."
    icon="i-material-symbols:warning-outline"
    ondismiss={restoreQuickStartFocus}
    onconfirm={confirmCoreOwnership}
    confirmLabel="Add and continue"
    confirmDisabled={!selectedCoreVersion}
  >
    <VersionPicker
      versions={coreVersions}
      value={selectedCoreVersion ? [selectedCoreVersion] : []}
      onselect={selectCoreVersion}
      groupLabel="Kingdom Death: Monster core version"
      focusActive
    />
  </Modal>

  <div class="glow" style:--play-state={backgroundPaused ? "paused" : "running"}>
    <div class="lantern" aria-hidden="true">
      <div class="ambient light-output"></div>
      {#if !effects.simpleLantern}
        <div class="light-field light-output">
          <span class="glow-source pulse" {@attach paceLantern}></span>
        </div>
      {/if}
    </div>
    {#if Trail}
      <Trail previewEncounters={encounterPreview.value} samplingPaused={backgroundPaused || relighting} />
    {/if}
    <div class="lantern">
      <button
        class="guidepost"
        type="button"
        tabindex="-1"
        aria-label="Extinguish the guidepost lantern"
        aria-disabled={relighting}
        {onpointerdown}
        {onclick}
      >
        <svg viewBox="0 0 850 1100" aria-hidden="true" focusable="false">
          <defs>
            <radialGradient id="lantern-glass" gradientUnits="userSpaceOnUse" cx="425" cy="504" r="78">
              <stop offset="0%" stop-color="var(--color-lantern-core)" />
              <stop class="lantern-honey" offset="42%" />
              <stop class="lantern-ember" offset="100%" />
            </radialGradient>
            <radialGradient id="lantern-glass-hot" href="#lantern-glass">
              <stop offset="0%" stop-color="var(--foreground)" />
              <stop class="lantern-honey" offset="42%" />
              <stop class="lantern-ember" offset="100%" />
            </radialGradient>
            <path
              id="lantern-glass-shape"
              d="M360 469q0 22 8 36c5 9 3 8 11 11q24 9 40 27c8 9 12-3 25-13q41-46 22-69c-23 10-24-8-41-21l-35 20c-18 1-19 2-30 9 9-2 20-3 24-8l3 8c14 0 23-13 38-29 11 11 19 26 35 30l6-9c11 28-7 49-22 69l10-6c17-10 19-5 27-17 10-16 9-31 6-48q-15-1-24-9-3 10-7 7c-11-2-23-18-31-30-8 12-20 28-36 30l-2-7c-11 7-11 6-25 9z"
            />
          </defs>
          <image href={logoSrc} width="850" height="1100" {onanimationend} />
          <g class="light-output">
            <g class="lantern-glass" {@attach paceLantern}>
              <use href="#lantern-glass-shape" fill="url(#lantern-glass)" />
              {#if !effects.simpleLantern}
                <use class="lantern-core" href="#lantern-glass-shape" fill="url(#lantern-glass-hot)" {@attach paceLantern} />
              {/if}
            </g>
          </g>
        </svg>
      </button>
      <div class="light-field light-output" aria-hidden="true">
        <span class="glow-source flicker" {@attach paceLantern}></span>
        {#if !effects.simpleLantern}<span class="glow-source candle" {@attach paceLantern}></span>{/if}
      </div>
    </div>
  </div>
</main>

<style>
  .landing {
    --color-cults3d: #822ef5;
    --color-lantern-core: #fff3cc;
    --color-lantern-ember: #ce6b29;
    --color-lantern-honey: #ffc66d;
    --color-makerworld: #08bf08;
    --color-muted-hover: var(--foreground);
    --gap-tool: round(clamp(0.5rem, 0.8vh, 0.75rem), 1px);
    --position-glow-x: min(35%, 10rem);
    --position-glow-y: 12rem;
    --shift-hover: -0.5rem;
    --size-icon-tool: 1.875rem;
    --space-page: round(clamp(1rem, 4vw, 3rem), 1px);

    --duration-candle: 7s;
    --duration-flicker: 5s;
    --duration-pulse: 11s;
    --duration-relight: 3.6s;
    --brightness-relit: 1.45;
    --brightness-extinguished: 0.18;
    --radius-glow-ambient: max(42rem, 75vw);
    --radius-glow-halo: clamp(14rem, 34vw, 29rem);
    --size-glow-candle: clamp(16rem, 32vw, 26rem);
    --size-glow-flicker: clamp(18rem, 38vw, 32rem);
    --gradient-light-candle: radial-gradient(
      circle at center in oklch,
      #ffe48552 0%,
      #ff96123d 20%,
      #ff4e162e 40%,
      #c4280712 47%,
      transparent 54%
    );
    --gradient-light-flicker:
      radial-gradient(circle at center in oklch, #fff0b56b 0%, #ffc34d4d 16%, transparent 42%),
      radial-gradient(ellipse closest-side at center in oklch, #ff992e4a 0%, #f6542430 54%, #9a2a221a 85%, transparent 100%);
    --gradient-light-pulse: radial-gradient(closest-side in oklch, #ffe4a647 0%, #ffb2512e 43%, transparent 100%);
    --gradient-page-sheen-vignette:
      linear-gradient(150deg, transparent 20%, #ffd6ad0f 50%, transparent 80%),
      radial-gradient(ellipse at center, transparent 70%, #fff0bd04 100%);

    /* Contain navigation margins so they cannot push the viewport-height body down. */
    display: flow-root;

    /* The tools handle horizontal swipes. Leave scrolling and zooming to the browser. */
    overflow-x: clip;
    touch-action: pan-y pinch-zoom;

    /* The fixed backdrop also catches swipes below the list on tall screens. */
    &::before {
      position: fixed;
      inset: 0;
      background: var(--gradient-page-sheen-vignette);
      content: "";
    }
  }

  header {
    --color-shadow-edge: color-mix(var(--background) 90%, transparent);
    --shadow-title:
      -1px 0 0 var(--color-shadow-edge), 1px 0 0 var(--color-shadow-edge), 0 -1px 0 var(--color-shadow-edge),
      0 1px 0 var(--color-shadow-edge), 0 2px 4px color-mix(var(--background) 55%, transparent), 0 0 0.5rem var(--foreground);
    z-index: 1;

    position: relative;
    inline-size: fit-content;
    margin-inline-start: auto;
    padding-inline: var(--space-page);
    padding-block-start: var(--space-page);
    line-height: var(--line-height-none);
    text-align: right;
    text-shadow: var(--shadow-title);
    /* Composite the text so fractional parallax does not snap glyphs to pixel rows. */
    will-change: translate;
  }

  h1 {
    font-weight: var(--font-bold);
    font-size: var(--text-hero);
    font-family: var(--font-display);
    text-box: trim-both cap alphabetic;
    letter-spacing: var(--letter-spacing-tight);
  }

  button {
    text-shadow: inherit;
  }

  .tagline {
    contain: inline-size;
    z-index: 1;
    position: relative;
    margin-block-start: 2px;
    text-align: center;
  }

  .show-tools {
    z-index: 1;
    position: fixed;
    inset-block-start: 50%;
    inset-inline-end: max(0.5rem, env(safe-area-inset-right));
    translate: 0 -50%;
  }

  /* Keep pointer movements from invalidating the styles of every link in the panel. */
  @property --guidepost-drag {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
  }

  nav {
    display: grid;
    z-index: 1;
    position: relative;
    inline-size: fit-content;
    max-inline-size: 100%;
    margin-inline-start: auto;
    margin-block: 1rem;
    padding: 1rem;
    gap: 1rem;
    transform: translateX(min(100%, var(--guidepost-drag)));
    background: color-mix(var(--background) 60%, transparent);

    :global([data-glass="false"]) & {
      background: var(--background);
    }

    &[inert] {
      transform: translateX(max(0%, 100% + var(--guidepost-drag)));
    }
  }

  h2 {
    color: var(--muted-foreground);
    font-size: var(--text-sm);
    text-align: right;
  }

  .tool-note {
    grid-area: note;
    color: var(--color-tool-note, var(--muted-foreground));
  }

  :is(.tool, .tool-main) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      "title icon"
      "note icon";
    gap: var(--gap-tool);
  }

  .tool {
    --color-tool-accent: var(--accent);

    padding-block: var(--gap-tool);
    border-block-end: var(--border-width) solid var(--grey-7);
    line-height: var(--line-height-none);
    transition: color var(--duration-fast) var(--ease-standard);

    &:any-link:is(:hover, :focus-visible),
    &:has(:any-link:is(:hover, :focus-visible)) {
      --color-tool-note: var(--color-muted-hover);
      --shift-tool-icon: var(--shift-hover);

      color: var(--color-tool-accent);
    }

    &:has(.makerworld:is(:hover, :focus-visible)) {
      --color-tool-accent: var(--color-makerworld);
    }

    &:has(.cults3d:is(:hover, :focus-visible)) {
      --color-tool-accent: var(--color-cults3d);
    }

    &.has-destinations {
      --color-primary-destination: var(--muted-foreground);
      --scale-primary-destination: 0;

      display: block;
      padding-block-end: 0;

      &:has(.tool-main:is(:hover, :focus-visible)) {
        --color-primary-destination: var(--color-muted-hover);
        --scale-primary-destination: 1;
      }
    }

    &.accent-primary {
      --color-tool-accent: var(--accent-green);

      color: var(--color-tool-accent);
    }

    &.accent-red {
      --color-tool-accent: var(--accent-red);
    }

    &:any-link {
      position: relative;

      &::after {
        position: absolute;
        block-size: var(--border-width);
        inset-block-end: calc(-1 * var(--border-width));
        inset-inline: 0;
        transform: scaleX(0);
        transform-origin: right;
        background: var(--color-tool-accent);
        content: "";
        transition: transform var(--duration-fast) var(--ease-standard);
      }

      &:focus-visible {
        outline: none;
      }

      &:is(:hover, :focus-visible)::after {
        transform: scaleX(1);
      }
    }
  }

  .tool-title {
    --size-external: 1em;

    grid-area: title;
    font-weight: var(--font-semibold);
    font-size: var(--text-xl);
    font-family: var(--font-display);
  }

  .tool-icon {
    --size-icon: var(--size-icon-tool);
    grid-area: icon;
    align-self: center;
    translate: var(--shift-tool-icon, 0);
    transition: translate var(--duration-fast) var(--ease-standard);
  }

  .i-material-symbols\:playing-cards-outline-sharp {
    scale: 1 -1;
  }

  .tool-main:focus-visible {
    outline: none;
  }

  .tool-destinations {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .destination {
    --scale-destination: 0;

    display: inline-flex;
    position: relative;
    align-items: center;
    padding-block: var(--gap-tool);
    color: var(--muted-foreground);
    transition: color var(--duration-fast) var(--ease-standard);

    &::after {
      position: absolute;
      block-size: var(--border-width);
      inset-block-end: calc(-1 * var(--border-width));
      inset-inline: 0;
      transform: scaleX(var(--scale-destination));
      transform-origin: right;
      background: var(--color-tool-accent);
      content: "";
      transition: transform var(--duration-fast) var(--ease-standard);
    }

    &:first-child {
      --scale-destination: var(--scale-primary-destination);

      order: 1;
      color: var(--color-primary-destination);
    }

    &:is(:hover, :focus-visible) {
      --scale-destination: 1;

      color: var(--color-muted-hover);
    }

    &:focus-visible {
      outline: var(--border-width) solid var(--color-tool-accent);
    }
  }

  .glow {
    z-index: 0;
    position: fixed;
    block-size: calc(100vh + 4rem);
    inset-block-end: -2rem;
    inset-inline: -2rem;
    overflow: hidden;
    pointer-events: none;
  }

  :is(.guidepost, .light-field) {
    position: absolute;
    inset-block-end: var(--position-glow-y);
    inset-inline-start: var(--position-glow-x);
  }

  .guidepost {
    --position-guidepost-orb-x: 50%;
    --position-guidepost-orb-y: 44%;
    --size-guidepost: clamp(23rem, 55vw, 38rem);

    inline-size: var(--size-guidepost);
    transform-origin: var(--position-guidepost-orb-x) var(--position-guidepost-orb-y);
    translate: calc(0% - var(--position-guidepost-orb-x)) calc(100% - var(--position-guidepost-orb-y));
    rotate: -9deg;
    pointer-events: auto;
  }

  svg {
    display: block;
    inline-size: 100%;
  }

  .lantern,
  .ambient {
    position: absolute;
    inset: 0;
  }

  /* The broad falloff moves with the lantern but stays still between tilts. */
  .ambient {
    --center: var(--position-glow-x) calc(100% - var(--position-glow-y));

    background:
      radial-gradient(circle var(--radius-glow-halo) at var(--center) in oklch, #fb823b30, #d440301b 61%, transparent),
      radial-gradient(circle var(--radius-glow-ambient) at var(--center), #fba15316, transparent 51%),
      radial-gradient(circle var(--radius-glow-ambient) at var(--center) in oklch, #f16c3725, #b7453018 44%, #6c28250e 76%, transparent);
  }

  /* Keep the relit brightness filter around the moving light, separate from the backdrop. */
  .light-field {
    display: grid;
    place-items: center;
    translate: -50% 50%;
  }

  .is-brighter .light-output {
    filter: brightness(var(--brightness-relit));
  }

  .is-relighting .light-output {
    animation: relight var(--duration-relight) linear both;
  }

  .is-relighting :is(image, header) {
    animation: guidepost-dim var(--duration-relight) linear both;
  }

  @keyframes relight {
    0% {
      opacity: 1;
    }
    9%,
    50% {
      filter: brightness(1);
      opacity: 0;
    }
    58% {
      opacity: 0.18;
    }
    62% {
      opacity: 0.12;
    }
    70% {
      opacity: 0.42;
    }
    74% {
      opacity: 0.32;
    }
    82% {
      opacity: 0.68;
    }
    85% {
      opacity: 0.58;
    }
    92% {
      opacity: 0.86;
    }
    100% {
      filter: brightness(var(--brightness-relit));
      opacity: 1;
    }
  }

  @keyframes guidepost-dim {
    0%,
    100% {
      filter: brightness(1);
    }
    9%,
    50% {
      filter: brightness(var(--brightness-extinguished));
    }
    58% {
      filter: brightness(0.3);
    }
    62% {
      filter: brightness(0.26);
    }
    70% {
      filter: brightness(0.5);
    }
    74% {
      filter: brightness(0.44);
    }
    82% {
      filter: brightness(0.7);
    }
    85% {
      filter: brightness(0.64);
    }
    92% {
      filter: brightness(0.88);
    }
  }

  @keyframes guidepost-dim-reduced {
    0%,
    50% {
      filter: brightness(var(--brightness-extinguished));
    }
    100% {
      filter: brightness(1);
    }
  }

  @keyframes relight-reduced {
    0%,
    50% {
      opacity: 0;
    }
    100% {
      filter: brightness(var(--brightness-relit));
      opacity: 1;
    }
  }

  .glow-source {
    grid-area: 1 / 1;
    aspect-ratio: 1;

    &.pulse {
      inline-size: calc(var(--radius-glow-halo) * 1.2);
      background: var(--gradient-light-pulse);
      animation: glow-pulse var(--duration-pulse) ease-in-out infinite -7s;
      opacity: 0.82;
    }

    &.flicker {
      inline-size: var(--size-glow-flicker);
      background: var(--gradient-light-flicker);
    }

    &.candle {
      inline-size: var(--size-glow-candle);
      background: var(--gradient-light-candle);
      animation: candle-flicker var(--duration-candle) linear infinite -1.3s;
      opacity: 0.68;
    }
  }

  /* The glass and nearby light share a clock, including the brief gusts. */
  :is(.lantern-glass, .glow-source.flicker) {
    animation: flicker var(--duration-flicker) linear infinite -3s;
    opacity: 0.88;
  }

  .lantern-core {
    /* Crossfade two gradients so the flicker does not animate their color stops. */
    animation: lantern-heat var(--duration-candle) ease-in-out infinite -1.3s;
    opacity: 0;
  }

  .glow :is(.glow-source, .lantern-glass, .lantern-core) {
    animation-play-state: var(--play-state);
  }

  .lantern-honey {
    stop-color: var(--color-lantern-honey);
  }

  .lantern-ember {
    stop-color: var(--color-lantern-ember);
  }

  @media (scripting: enabled) {
    .landing:not(.is-ready) :is(header, nav, .lantern) {
      visibility: hidden;
    }
  }

  @media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
    :is(header, nav, .lantern) {
      transition:
        transform var(--duration-medium) var(--ease-standard),
        translate var(--duration-fast) ease-out;
    }

    @media (hover: none) {
      /* Avoid interpolating the full backdrop between tilt samples. */
      :is(header, .lantern) {
        transition-property: transform;
      }
    }

    nav.is-dragging {
      transition: none;
    }

    .landing::before {
      transition: opacity var(--duration-slow) var(--ease-standard);
    }

    .landing:not(.is-ready) {
      :is(header, .lantern) {
        transform: translateX(-100vw);
      }

      nav {
        transform: translateX(100vw);
      }
    }

    @starting-style {
      :is(header, .lantern) {
        transform: translateX(-100vw);
      }

      nav {
        transform: translateX(100vw);
      }

      .landing::before {
        opacity: 0;
      }
    }
  }

  @media (width >= 46rem) {
    .landing {
      --position-glow-x: clamp(10rem, 20%, 20rem);
      --position-glow-y: clamp(12rem, 36vh, 18rem);
    }

    header {
      position: fixed;
      inset-block-end: var(--space-page);
      padding-block-start: 0;
    }
  }

  @keyframes glow-pulse {
    0%,
    100% {
      scale: 0.9;
      opacity: 0.72;
    }

    50% {
      scale: 1.12;
      opacity: 0.9;
    }
  }

  @keyframes flicker {
    0%,
    18%,
    20.8%,
    62%,
    65.2%,
    100% {
      opacity: 0.88;
    }

    18.7%,
    63.8% {
      opacity: 0.64;
    }

    19.5%,
    62.8%,
    64.5% {
      opacity: 1;
    }
  }

  @keyframes lantern-heat {
    0%,
    34%,
    100% {
      opacity: 0;
    }

    17%,
    51%,
    84% {
      opacity: 1;
    }

    68% {
      opacity: 0.5;
    }
  }

  @keyframes candle-flicker {
    0%,
    100% {
      scale: 0.96;
      opacity: 0.6;
    }

    17% {
      scale: 1.04;
      opacity: 0.78;
    }

    34% {
      scale: 0.99;
      opacity: 0.67;
    }

    51% {
      scale: 1.07;
      opacity: 0.82;
    }

    68% {
      scale: 0.94;
      opacity: 0.56;
    }

    84% {
      scale: 1.02;
      opacity: 0.74;
    }
  }

  /* Early random() implementations scoped even named values to each element. */
  @supports (animation-duration: random(element-scoped, 4s, 6s)) {
    /* Some engines need the random values resolved before linear() can use them. */
    @supports not (animation-timing-function: linear(0, random(0, 1) random(20%, 40%), 1)) {
      @property --guidepost-spark {
        syntax: "<number>";
        inherits: true;
        initial-value: 0.18;
      }

      @property --guidepost-catch {
        syntax: "<percentage>";
        inherits: true;
        initial-value: 36%;
      }
    }

    @media (prefers-reduced-motion: no-preference) {
      .landing {
        --duration-candle: random(--guidepost-candle, 5.6s, 7.2s);
        --duration-flicker: random(--guidepost-flicker, 7.6s, 9.5s);
      }

      :is(.lantern-glass, .glow-source.flicker) {
        animation-timing-function: ease-in-out;
        animation-delay: random(--guidepost-phase, -7s, 0s);
        animation-name: flame-flicker;
      }

      .glow-source.candle {
        animation-timing-function: ease-in-out;
      }

      @keyframes flame-flicker {
        8%,
        51%,
        71% {
          opacity: 0.9;
        }
        10% {
          opacity: random(--guidepost-dip, 0.71, 0.82);
        }
        11.4% {
          opacity: random(--guidepost-rebound, 0.93, 1);
        }
        15%,
        57% {
          opacity: 0.86;
        }
        31% {
          opacity: random(--guidepost-rise, 0.91, 0.97);
        }
        52% {
          opacity: random(--guidepost-gust, 0.62, 0.76);
        }
        53.4% {
          opacity: 0.97;
        }
        54.5% {
          opacity: random(--guidepost-echo, 0.77, 0.86);
        }
        72.5% {
          opacity: random(--guidepost-flare, 0.94, 1);
        }
        75% {
          opacity: random(--guidepost-lull, 0.76, 0.84);
        }
        86% {
          opacity: 0.91;
        }
      }

      .is-relighting {
        --guidepost-spark: random(var(--relight-key), 0.1, 0.26);
        --guidepost-catch: random(var(--relight-key), 26%, 43%);
      }

      /* After the dark hold, a spark dies back, catches and briefly flares above the steady light. */
      .is-relighting :is(.light-output, image, header) {
        animation-timing-function: linear(
          0,
          var(--guidepost-spark) 7%,
          0.04 13%,
          0.08 19%,
          0.53 var(--guidepost-catch),
          0.36 calc(var(--guidepost-catch) + 6%),
          0.78 62%,
          0.71 67%,
          1.04 83%,
          0.98 93%,
          1
        );
      }

      .is-relighting .light-output {
        animation-name: ignite;
      }

      .is-relighting :is(image, header) {
        animation-name: guidepost-ignite;
      }

      @keyframes ignite {
        0% {
          animation-timing-function: ease-out;
          opacity: 1;
        }
        9%,
        50% {
          filter: brightness(1);
          opacity: 0;
        }
        100% {
          filter: brightness(var(--brightness-relit));
          opacity: 1;
        }
      }

      @keyframes guidepost-ignite {
        0% {
          animation-timing-function: ease-out;
          filter: brightness(1);
        }
        9%,
        50% {
          filter: brightness(var(--brightness-extinguished));
        }
      }
    }
  }

  @media (prefers-reduced-motion: reduce) {
    header {
      will-change: auto;
    }

    .is-relighting .light-output {
      animation-name: relight-reduced;
    }
    .is-relighting :is(image, header) {
      animation-name: guidepost-dim-reduced;
    }
    :is(header, .lantern) {
      /* Override the last pointer or tilt position when motion is turned off. */
      translate: none !important;
    }

    :is(.glow-source.pulse, .glow-source.flicker, .glow-source.candle, .lantern-glass, .lantern-core) {
      animation: none;
    }
  }
</style>
