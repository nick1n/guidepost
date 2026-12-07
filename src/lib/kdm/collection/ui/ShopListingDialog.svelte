<script lang="ts">
  import { version } from "$app/env";
  import { asset } from "$app/paths";
  import { Effect, Fiber } from "effect";
  import { FetchHttpClient } from "effect/http";
  import { onDestroy } from "svelte";
  import { getActions } from "#lib/app/actions.ts";
  import { getDatePreferences } from "#lib/app/preferences/date-preferences.svelte.ts";
  import Button from "#lib/components/ui/Button.svelte";
  import Modal from "#lib/components/ui/Modal.svelte";
  import Select from "#lib/components/ui/Select.svelte";
  import type { ShopListingsSnapshot } from "#lib/types/shop-listings.ts";
  import { historicalShopDescriptions, readShopDescriptions } from "../shop-listings.ts";

  const actions = getActions();
  const dates = getDatePreferences();
  let modal: Modal;
  let body: HTMLDivElement;
  let request: Fiber.Fiber<unknown, unknown> | undefined;
  let listing = $state<{ handle: string; url?: string }>();
  let versionIndex = $state(0);
  let content = $state.raw<{ status: "idle" | "loading" | "failed" } | { status: "ready"; snapshot: ShopListingsSnapshot }>({
    status: "idle",
  });
  const savedListing = $derived(content.status === "ready" && listing ? content.snapshot.listings[listing.handle] : undefined);
  const versions = $derived.by(() => {
    if (content.status !== "ready" || !listing) return [];
    const { snapshot } = content;
    const historical = historicalShopDescriptions(snapshot, listing.handle);
    if (!savedListing?.html) return historical;
    const history = savedListing.history ?? (savedListing.previous ? [savedListing.previous] : []);
    return [
      { ...savedListing, capturedOn: savedListing.capturedOn ?? snapshot.capturedOn, label: "Latest" },
      ...history.map((copy, index) => ({ ...copy, label: history.length === 1 ? "Previous" : `Version ${history.length - index}` })),
      ...historical,
    ];
  });
  const selectedListing = $derived(versions[versionIndex]);

  onDestroy(() => {
    if (request) actions.run(Fiber.interrupt(request));
  });

  export function show(handle: string, url?: string) {
    const previous = listing;
    listing = { handle, url };
    if (!modal.show()) {
      listing = previous;
      return;
    }
    versionIndex = 0;
    body.scrollTop = 0;
    body.focus({ preventScroll: true });
    preload();
  }

  export function preload() {
    if (content.status === "ready" || content.status === "loading") return;
    content = { status: "loading" };
    const assetUrl = new URL(asset("kdm/catalog/shop-listing-descriptions.json"), window.location.href);
    assetUrl.searchParams.set("v", version);
    request = actions.run(
      readShopDescriptions(assetUrl.href).pipe(
        Effect.provide(FetchHttpClient.layer),
        Effect.match({
          onSuccess: (snapshot) => (content = { status: "ready", snapshot }),
          onFailure: () => (content = { status: "failed" }),
        }),
      ),
    );
  }

  function onchange(event: Event & { currentTarget: HTMLSelectElement }) {
    versionIndex = Number(event.currentTarget.value);
    body.scrollTop = 0;
  }

  function onclick() {
    modal.close();
  }
</script>

<Modal bind:this={modal} title={selectedListing?.title ?? "Shop listing"} --modal-footer-padding="0.5rem">
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (The scroll region supports keyboard scrolling.) -->
  <div class="listing" role="region" aria-label="Shop description" tabindex="0" bind:this={body}>
    {#if content.status === "loading"}
      <p class="status" role="status">Loading shop description…</p>
    {:else if content.status === "failed"}
      <p class="status" role="alert">
        The saved description couldn’t load.{listing?.url ? " You can still open the listing in the shop." : ""}
      </p>
    {:else if selectedListing?.html}
      <!-- This HTML comes only from the catalog's allowlisted, build-time export. -->
      <div class="description" data-swipe-ignore>{@html selectedListing.html}</div>
    {:else if content.status === "ready" && !savedListing}
      <p class="status">This listing isn’t in the saved shop snapshot.</p>
    {:else if content.status === "ready"}
      <p class="status">The shop snapshot didn’t include a description for this listing.</p>
    {/if}
  </div>
  {#snippet footer()}
    <div class="listing-footer">
      {#if content.status === "ready"}
        {@const date = savedListing?.capturedOn ?? content.snapshot.capturedOn}
        {#if versions.length > 1 || (versions.length && !savedListing?.html)}
          <label class="description-version">
            <span class="visually-hidden">Description version</span>
            <Select value={String(versionIndex)} {onchange}>
              {#each versions as version, index (version)}
                <option value={String(index)}>
                  {version.label} ({dates.formatDate(version.capturedOn)})
                </option>
              {/each}
            </Select>
          </label>
        {:else}
          <span class="capture-date">Shop snapshot from <time datetime={date}>{dates.formatDate(date)}</time></span>
        {/if}
      {/if}
      {#if listing?.url}
        <Button href={listing.url} target="_blank" rel="noreferrer">
          Open in shop <span class="external-icon i-material-symbols:arrow-outward" aria-hidden="true"></span>
        </Button>
      {/if}
      <Button {onclick}>Close</Button>
    </div>
  {/snippet}
</Modal>

<style>
  .listing {
    inline-size: min(38rem, calc(100vw - 2rem - 2 * var(--border-width)));
    max-inline-size: 100%;
    min-block-size: 0;
    margin-block-start: 0.75rem;
    padding: 1rem clamp(1rem, 4vw, 1.75rem);
    overflow-y: auto;
    overscroll-behavior-y: contain;
    border-block: var(--border-width) solid var(--color-divider);
    background: color-mix(var(--background) 40%, transparent);
    overflow-wrap: anywhere;

    &:focus-visible {
      outline: var(--border-width) solid var(--control-focus);
      outline-offset: calc(-1 * var(--border-width));
    }
  }
  .description,
  .description :global(*) {
    user-select: text;
  }
  .description {
    line-height: 1.6;

    :global {
      :is(p, div, ul, ol, h3, blockquote) + :is(p, div, ul, ol, h3, blockquote) {
        margin-block-start: 0.75rem;
      }
      h3 {
        color: var(--foreground);
        font-weight: var(--font-bold);
        font-size: var(--text-lg);
        line-height: var(--line-height-snug);
        font-family: var(--font-display);
      }
      :is(ul, ol) {
        padding-inline-start: 1.5rem;
      }
      ul {
        list-style-type: disc;
      }
      ol {
        list-style-type: decimal;
      }
      li + li {
        margin-block-start: 0.25rem;
      }
      li::marker {
        color: var(--accent-blue);
      }
      a {
        color: var(--accent-blue);
        text-decoration: underline;
        text-underline-offset: 0.2em;
      }
      :is(.simulator-notice, blockquote) {
        padding: 0.75rem 1rem;
        border-inline-start: var(--border-width) solid var(--accent-blue);
        background: var(--panel);
      }
      hr {
        margin-block: 1rem;
        border: 0;
        border-block-start: var(--border-width) solid var(--color-divider);
      }
    }
  }
  .status,
  .capture-date {
    color: var(--muted-foreground);
  }
  .listing-footer {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.5rem;
  }
  .capture-date,
  .description-version {
    margin-inline-end: auto;
    font-size: var(--text-sm);
  }
  .description-version {
    max-inline-size: calc(100vw - 3rem - 2 * var(--border-width));

    :global(select) {
      min-inline-size: 0;
      text-overflow: ellipsis;
    }
  }
  .external-icon {
    margin-inline-start: 0.375rem;
  }
</style>
