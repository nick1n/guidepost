<script module lang="ts">
  const sorts = [
    { order: "gameplay", label: "Gameplay first", icon: "i-lucide:gamepad-2" },
    { order: "newest", label: "Newest first", icon: "i-lucide:calendar-arrow-down" },
    { order: "upcoming", label: "Upcoming", icon: "i-lucide:calendar-clock" },
    { order: "oldest", label: "Oldest first", icon: "i-lucide:calendar-arrow-up" },
    { order: "az", label: "A to Z", icon: "i-lucide:arrow-down-a-z" },
    { order: "za", label: "Z to A", icon: "i-lucide:arrow-down-z-a" },
  ] as const;
  const swipeFeedbackDuration = 900;
  const updateDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
  function tagWeight(count: number, maximum: number) {
    const proportion = Math.log(Math.max(3, count) / 3) / Math.log(Math.max(4, maximum) / 3);
    return Math.expm1(2 * proportion) / Math.expm1(2);
  }
</script>

<script lang="ts">
  import Button from "#lib/components/ui/Button.svelte";
  import Modal from "#lib/components/ui/Modal.svelte";
  import ModalAction from "#lib/components/ui/ModalAction.svelte";
  import SearchInput from "#lib/components/ui/SearchInput.svelte";
  import ToggleButton from "#lib/components/ui/ToggleButton.svelte";
  import { beforeNavigate } from "$app/navigation";
  import { flushSync, onDestroy, onMount, untrack } from "svelte";
  import { Effect, Fiber } from "effect";
  import CollectionCard from "#lib/kdm/collection/ui/CollectionCard.svelte";
  import ShopListingDialog from "#lib/kdm/collection/ui/ShopListingDialog.svelte";
  import type { ShopListingSelection } from "#lib/kdm/collection/shop-listings.ts";
  import { swipe, type SwipeDirection } from "#lib/swipe.ts";
  import { reviewTagLabel } from "#lib/catalog-view.ts";
  import { formatCount } from "#lib/helpers.ts";
  import { CollectionBrowsing } from "#lib/kdm/collection/collection-browsing.svelte.ts";
  import { categories, type CollectionView } from "#lib/kdm/collection/url.ts";
  import { CollectionCards } from "#lib/kdm/collection/collection-cards.svelte.ts";
  import type { ExchangeError } from "#lib/app/currency/model.ts";
  import { getCurrencyPreferences } from "#lib/app/currency/preferences.svelte.ts";
  import { getActions } from "#lib/app/actions.ts";
  import { ownershipMessage } from "#lib/kdm/collection/messages.ts";
  import BackToTop from "#lib/components/BackToTop.svelte";
  import { getCollection } from "#lib/kdm/collection/state/collection.svelte.ts";

  let { route }: { route: { readonly value: CollectionView; replace: (view: CollectionView) => void } } = $props();
  const collection = getCollection();
  const retryLabel = $derived.by(() => {
    if (collection.requiresReload) return "Reload page";
    return collection.loadError ? "Retry loading" : "Refresh collection";
  });
  const actions = getActions();
  let shopListingDialog: ShopListingDialog;
  function openShopListing(selection: ShopListingSelection) {
    shopListingDialog.show(selection);
  }
  function preloadShopListings() {
    shopListingDialog.preload();
  }
  const money = getCurrencyPreferences();
  const totalReady = $derived(money.ready && collection.loadStatus !== "pending");
  const total = $derived(totalReady ? money.formatTotals(collection.totals, "whole") : "");
  let valueDialog: Modal;
  const exactTotal = $derived(totalReady ? money.formatTotals(collection.totals) : "");
  const breakdown = $derived(
    categories.flatMap(({ id, label }) => {
      const subtotal = collection.categoryTotals.get(id);
      return subtotal ? [{ label, amount: money.formatTotals(subtotal) }] : [];
    }),
  );
  const totalTitle = $derived.by(() => {
    if (!totalReady) return;
    const lines = breakdown.map(({ label, amount }) => `${label} ${amount}`);
    if (lines.length > 1) lines.push(`Total ${exactTotal}`);
    return lines.join("\n") || "No priced items";
  });
  let rateRequest: Fiber.Fiber<void, ExchangeError> | undefined;
  function refreshRates() {
    if (document.visibilityState === "hidden" || money.pending) return;
    rateRequest = actions.run(money.refresh(), { success: false });
  }
  onMount(() => {
    refreshRates();
    return () => {
      if (rateRequest) actions.run(Fiber.interrupt(rateRequest));
    };
  });
  const catalog = collection.catalog;
  const entries = catalog.entries;
  const shopUpdated = $derived(collection.shopUpdated);
  const browsing = new CollectionBrowsing(
    catalog,
    (item, edition) => {
      const { covered } = collection.coverage.edition(item, edition);
      return { owned: covered, wished: !!collection.getEdition(item, edition).wished && !covered };
    },
    {
      current: () => route.value,
      replace: (view) => route.replace(view),
    },
    untrack(() => route.value),
  );
  const categoryName = $derived(categories.find(({ id }) => id === browsing.category)?.label.toLowerCase() ?? "content");
  let dragDistance = $state(0);
  let swipeReady = $state(false);
  let categoriesVisible = $state(true);
  let categoryBar: HTMLElement | undefined;
  let swipeFeedback = $state(false);
  let swipeFeedbackTimer: Timeout;
  const showSwipeTabs = $derived((dragDistance !== 0 || swipeFeedback) && !categoriesVisible);
  let searchInput = $state<HTMLInputElement>();

  function showMoreItems() {
    const top = window.scrollY;
    flushSync(browsing.showMoreItems);
    window.scrollTo({ top, behavior: "instant" });
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey) return;
    const target = event.target;
    const modified = event.ctrlKey || event.metaKey;
    if (
      event.key === "Backspace" &&
      !modified &&
      !event.shiftKey &&
      target === searchInput &&
      !browsing.query &&
      browsing.selectedTags.length
    ) {
      event.preventDefault();
      browsing.removeLastTag();
      return;
    }
    if (event.key === "Enter" && !modified && !event.shiftKey && target === searchInput) {
      if (!browsing.acceptTagQuery()) return;
      event.preventDefault();
      return;
    }
    if (event.key === "Escape" && !modified && !event.shiftKey && target === searchInput) {
      event.preventDefault();
      searchInput?.blur();
      return;
    }
    const searchShortcut = event.key.toLowerCase() === "k" && modified && !event.shiftKey;
    if (!searchShortcut) {
      if (event.key !== "/" || modified) return;
      if (target instanceof HTMLElement && (target.closest("input, textarea, select") || target.isContentEditable)) return;
    }
    event.preventDefault();
    searchInput?.focus();
  }

  beforeNavigate(() => browsing.cancelPendingUrl());
  // Native hash edits and Back/Forward happen outside collection controls, so restore browsing when the route changes.
  $effect.pre(() => {
    const view = route.value;
    untrack(() => browsing.restore(view));
  });
  let tagsOpen = $state(false);
  const sortIndex = $derived(sorts.findIndex(({ order }) => order === browsing.sortOrder));
  const sort = $derived(sorts[sortIndex]);
  const nextSort = $derived(sorts[(sortIndex + 1) % sorts.length]);
  const sortLabel = $derived(`Sort order: ${sort.label}. Switch to ${nextSort.label}.`);
  let allTagsOpen = $state(false);
  const canShowAllTags = $derived(browsing.category === "content" && browsing.allTags.length > 0);
  const showAllTags = $derived(canShowAllTags && allTagsOpen);
  const writable = $derived(collection.canWrite);
  const cards = new CollectionCards(entries);
  onDestroy(() => {
    browsing.cancelPendingUrl();
    clearTimeout(swipeFeedbackTimer);
    cards.dispose();
  });
  function markLatestOwned() {
    if (!writable) return;
    const targets = browsing.latestUnowned;
    actions.run(collection.setEditionsOwned(targets, true), { success: ownershipMessage(targets, true) });
  }
  function refreshCollection() {
    if (collection.requiresReload) {
      window.location.reload();
      return;
    }
    actions.run(collection.refresh(), { success: false });
  }
  function swipeCategory(direction: SwipeDirection) {
    const index = categories.findIndex((option) => option.id === browsing.category);
    const offset = direction === "left" ? 1 : -1;
    const next = categories[(index + offset + categories.length) % categories.length];
    browsing.changeCategory(next.id);
    if (!categoriesVisible) {
      clearTimeout(swipeFeedbackTimer);
      swipeFeedback = true;
      swipeFeedbackTimer = setTimeout(() => (swipeFeedback = false), swipeFeedbackDuration);
    }
  }
  function dragCatalog(distance: number, ready = false) {
    if (distance !== 0 && dragDistance === 0) {
      clearTimeout(swipeFeedbackTimer);
      swipeFeedback = false;
      // Measure at gesture start so feedback does not wait for the observer's next frame.
      if (categoryBar) {
        const bounds = categoryBar.getBoundingClientRect();
        categoriesVisible = bounds.bottom > 0 && bounds.top < window.innerHeight;
      }
    }
    dragDistance = distance;
    swipeReady = ready;
  }
  function observeCategories(element: HTMLElement) {
    categoryBar = element;
    const observer = new IntersectionObserver(([entry]) => {
      categoriesVisible = entry.isIntersecting;
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      categoryBar = undefined;
    };
  }
</script>

<svelte:window {onkeydown} onfocus={refreshRates} ononline={refreshRates} />
<svelte:document onvisibilitychange={refreshRates} />

<div
  {@attach swipe({ directions: ["left", "right"], threshold: 40, onSwipe: swipeCategory, onDrag: dragCatalog, scope: "page" })}
  class="catalog"
>
  {#if collection.loadStatus === "pending"}
    <p class="collection-status loading" role="status">Loading your saved collection...</p>
  {:else if collection.loadError || collection.saveError}
    <div class="collection-status error">
      <p role="alert">{(collection.loadError ?? collection.saveError)?.message}</p>
      <button type="button" onclick={refreshCollection}>
        {retryLabel}
      </button>
    </div>
  {:else if collection.needsRefresh}
    <div class="collection-status">
      <p role="status">Your collection changed in another tab. Refresh your collection before editing again.</p>
      <button onclick={refreshCollection}>Refresh collection</button>
    </div>
  {/if}

  <section class="stats" aria-label="Collection totals">
    <button
      class="stat-owned"
      type="button"
      aria-label="Owned {collection.ownedCount}"
      aria-pressed={browsing.status === "owned"}
      onclick={() => browsing.toggleStatus("owned")}
    >
      <span class="stat-label">
        <span class="action-label">Owned</span><span
          class="stat-icon control-icon i-material-symbols:inventory-2-outline-sharp"
          aria-hidden="true"
        ></span>
      </span>
      <strong>{collection.ownedCount}</strong>
    </button>
    <button
      class="stat-value"
      type="button"
      aria-busy={!totalReady}
      disabled={!totalReady}
      aria-haspopup="dialog"
      aria-label="Collection value {total}, show breakdown"
      title={totalTitle}
      onclick={() => valueDialog.show()}
    >
      <strong class={["total", total.length > 7 && "long"]}>
        {#if totalReady}
          {total}
        {:else}
          <span class="visually-hidden">loading total</span>
        {/if}
      </strong>
    </button>
    <button
      class="stat-wishlist"
      aria-label="Wishlist {collection.wishlistCount}"
      type="button"
      aria-pressed={browsing.status === "wishlist"}
      onclick={() => browsing.toggleStatus("wishlist")}
    >
      <span class="stat-label">
        <span class="stat-icon control-icon i-material-symbols:favorite-outline" aria-hidden="true"></span><span class="action-label">
          Wishlist
        </span>
      </span>
      <strong>{collection.wishlistCount}</strong>
    </button>
  </section>

  <nav class="categories" aria-label="Catalog categories" {@attach observeCategories}>
    {@render categoryButtons()}
  </nav>
  <nav class={["swipe-tabs", showSwipeTabs && "is-visible"]} aria-label="Catalog categories while swiping" inert={!showSwipeTabs}>
    {@render categoryButtons()}
  </nav>

  <div class="catalog-filters">
    <div class={["search-controls", browsing.selectedTags.length > 0 && browsing.selectedTags.length <= 2 && "is-inline"]}>
      <div class="search-heading">
        <div class="search-summary">
          <label class="search" for="catalog-search">Search</label>
          <p class="results">{formatCount(browsing.filtered.length, "item")}</p>
        </div>
        <div class="search-commands">
          {#if browsing.hasSearch && browsing.filtered.length <= 100}
            <Button class="mark-latest" onclick={markLatestOwned} disabled={!writable || !browsing.latestUnowned.length}>
              Mark all as owned
            </Button>
          {/if}
          <Button
            onclick={browsing.clearSearch}
            disabled={!browsing.isItemView && !browsing.query && !browsing.selectedTags.length && browsing.status === "all"}
          >
            Clear search
          </Button>
        </div>
      </div>
      <div class="search-row">
        <SearchInput
          id="catalog-search"
          bind:element={searchInput}
          bind:value={() => browsing.query, browsing.setQuery}
          aria-keyshortcuts="/ Control+k Meta+k"
          placeholder="Name, alias, or tag"
        />
        {#if browsing.selectedTags.length}
          <section class="tag-filters" aria-label="Selected tags">
            {#each browsing.selectedTags as tag (tag)}
              <button
                class="active-tag"
                type="button"
                aria-label="Remove {reviewTagLabel(tag)} filter"
                onclick={() => browsing.toggleTag(tag)}
              >
                <span class="active-tag-label">{reviewTagLabel(tag)}</span>
                <span class="remove-icon i-material-symbols:close" aria-hidden="true"></span>
              </button>
            {/each}
          </section>
        {/if}
        <div class="search-actions">
          <ToggleButton
            class="tag-heading"
            aria-label="Tags"
            pressed={tagsOpen}
            aria-expanded={tagsOpen}
            aria-controls="tag-browser"
            onclick={() => (tagsOpen = !tagsOpen)}
          >
            <span class="control-icon i-material-symbols:label-outline" aria-hidden="true"></span>
            <strong class="action-label">Tags</strong>
            <span class="tag-chevron control-icon i-material-symbols:expand-more" aria-hidden="true"></span>
          </ToggleButton>
          <Button class="sort-button" title={sort.label} aria-label={sortLabel} onclick={() => browsing.sortBy(nextSort.order)}>
            {#key sort.order}
              <span class={["control-icon", "icon-change", sort.icon]} aria-hidden="true"></span>
            {/key}
            <strong class="action-label">Sort</strong>
          </Button>
          <Button
            class="collapse-all"
            aria-label={cards.allCollapsed ? "Expand all" : "Collapse all"}
            disabled={!entries.length}
            onclick={() => cards.toggleAll()}
          >
            <span
              class={["control-icon", cards.allCollapsed ? "i-material-symbols:unfold-more" : "i-material-symbols:unfold-less"]}
              aria-hidden="true"
            ></span>
          </Button>
        </div>
      </div>
    </div>
    <div class="tag-body" id="tag-browser" hidden={!tagsOpen}>
      {#if tagsOpen}
        {#if canShowAllTags}
          <ToggleButton
            class="full-width"
            pressed={showAllTags}
            aria-expanded={showAllTags}
            aria-controls="all-tags"
            onclick={() => (allTagsOpen = !allTagsOpen)}
          >
            All tags
          </ToggleButton>
          <div id="all-tags" hidden={!showAllTags}>
            {#if showAllTags}
              <fieldset class="tag-list">
                <legend class="visually-hidden">All tags</legend>
                {#each browsing.allTags as option (option.tag)}
                  {@render tagButton(option.tag)}
                {/each}
              </fieldset>
            {/if}
          </div>
        {/if}
        {#if !showAllTags && browsing.cloudTags.length}
          <fieldset class="tag-cloud">
            <legend class="visually-hidden">Filter by tags</legend>
            {#each browsing.cloudTags as option (option.tag)}
              {@render tagButton(option.tag, tagWeight(option.count, browsing.tags[0]?.count ?? 0))}
            {/each}
          </fieldset>
        {/if}
        {#if !browsing.tags.length}<p>No tags are listed for this category.</p>{/if}
      {/if}
    </div>
  </div>

  {#if browsing.isItemView}
    <p class="item-navigation">
      <Button onclick={() => browsing.changeCategory(browsing.category)}>Back to {categoryName}</Button>
    </p>
  {/if}

  <div class="catalog-viewport">
    <div class={["catalog-content", dragDistance !== 0 && "is-dragging"]} style:--drag-distance={`${dragDistance}px`}>
      {#each browsing.panels as option (option.id)}
        {const items = $derived(option.items)}
        <!-- Keep visited cards mounted so category changes preserve their controls and deferred bodies. -->
        <div data-category={option.id} hidden={option.id !== browsing.category}>
          {#if !items.length}
            <p class="empty">
              {browsing.missingItem && option.id === browsing.category
                ? "This item could not be found in this category."
                : "No items match. Try another search, tag, category, or ownership filter."}
            </p>
          {:else}
            <div class="cards">
              {#each items as item, index (item.id)}
                {const presentation = $derived(cards.state(item.id, index))}
                <CollectionCard
                  {item}
                  ready={presentation.ready}
                  collapsed={presentation.collapsed}
                  selectedTags={browsing.selectedTags}
                  observe={cards.observe(item.id)}
                  onToggle={() => cards.toggle(item.id)}
                  onHold={() => cards.toggleAll(item.id)}
                  onTagClick={browsing.toggleTag}
                  onShopListing={openShopListing}
                  onShopListingHover={preloadShopListings}
                />
              {/each}
            </div>
            {#if option.id === browsing.category && items.length < browsing.filtered.length}
              <div class="catalog-more">
                <p>
                  {browsing.category === "content" ? "Gameplay items first. " : ""}Showing {items.length} of {browsing.filtered.length} items.
                </p>
                <button class="show-more" type="button" onclick={showMoreItems}>Show {browsing.nextCount} more</button>
              </div>
            {/if}
          {/if}
        </div>
      {/each}
    </div>
  </div>
  <footer>
    <p>Your collection is saved on this device and remains available offline.</p>
    {#if shopUpdated}
      <p>Latest shop update: <time datetime={shopUpdated}>{updateDate.format(new Date(shopUpdated))}</time>.</p>
    {/if}
  </footer>
  <div
    class={["swipe-previous", dragDistance > 0 && "is-visible"]}
    data-ready={swipeReady}
    style:--swipe-pull={`${Math.max(0, dragDistance)}px`}
    aria-hidden="true"
  >
    <span class="swipe-icon i-material-symbols:chevron-left"></span>
  </div>
  <div
    class={["swipe-next", dragDistance < 0 && "is-visible"]}
    data-ready={swipeReady}
    style:--swipe-pull={`${Math.max(0, -dragDistance)}px`}
    aria-hidden="true"
  >
    <span class="swipe-icon i-material-symbols:chevron-right"></span>
  </div>
</div>

<ShopListingDialog bind:this={shopListingDialog} />
<Modal bind:this={valueDialog} title="Collection value">
  <dl class="breakdown">
    {#each breakdown as { label, amount } (label)}
      <div>
        <dt>{label}</dt>
        <dd>{amount}</dd>
      </div>
    {:else}
      <div>
        <dt>No priced items</dt>
        <dd>{exactTotal}</dd>
      </div>
    {/each}
    {#if breakdown.length}
      <div class="sum">
        <dt>Total</dt>
        <dd>{exactTotal}</dd>
      </div>
    {/if}
  </dl>
  {#snippet footer()}
    <ModalAction label="Close" onclick={() => valueDialog.close()} />
  {/snippet}
</Modal>
<BackToTop />

{#snippet categoryButtons()}
  {#each categories as option (option.id)}
    <button
      class="category-tab"
      type="button"
      aria-pressed={browsing.category === option.id}
      onclick={() => browsing.changeCategory(option.id)}
    >
      {option.label}
    </button>
  {/each}
  <span class="tab-highlight" aria-hidden="true"></span>
{/snippet}

{#snippet tagButton(tag: string, weight = 0)}
  {const selected = $derived(browsing.selectedTags.includes(tag))}
  <button
    class="cloud-tag"
    type="button"
    aria-pressed={selected}
    disabled={!selected && !browsing.tagCounts.get(tag)}
    style:--tag-weight={weight}
    onclick={() => browsing.toggleTag(tag)}
  >
    {reviewTagLabel(tag)}
  </button>
{/snippet}

<style>
  .collection-status {
    margin-block: 0.75rem;
    padding: 0.75rem;
    border: var(--border-width) solid var(--color-divider);
    border-radius: var(--radius-control);
    background: var(--panel);
    color: var(--muted-foreground);

    &.loading {
      display: grid;
      z-index: 2;
      position: fixed;
      align-items: center;
      inline-size: fit-content;
      max-inline-size: calc(100% - 2rem);
      block-size: var(--size-floating-control);
      margin: 0 auto;
      inset-block-end: max(0.5rem, env(safe-area-inset-bottom));
      inset-inline: 1rem;
      padding-block: 0.5rem;
      text-align: center;
    }

    &.error {
      display: grid;
      gap: 0.5rem;
      color: var(--accent-red);
    }
  }
  .collection-status button {
    justify-self: start;
    padding: 0.5rem 0.75rem;
    border-radius: var(--radius-control);
    background: var(--card);
    color: var(--foreground);
  }
  .catalog {
    --distance-swipe-limit: 2.25rem;
    --size-swipe-icon: clamp(3rem, 8vw, 7rem);
    --distance-swipe-cue-limit: calc(var(--size-swipe-icon) * 0.5);
  }
  .catalog-viewport {
    /* Clip the shifted catalog without creating a scrolling container. */
    overflow-x: clip;
  }
  .item-navigation {
    margin-block: 0.5rem;
    text-align: end;
  }
  .catalog-content {
    translate: clamp(calc(-1 * var(--distance-swipe-limit)), calc(var(--drag-distance) * 0.3), var(--distance-swipe-limit)) 0;
    transition: translate var(--duration-fast) var(--ease-standard);

    &.is-dragging {
      cursor: grabbing;
      transition: none;
    }
  }
  .swipe-previous,
  .swipe-next {
    --swipe-shadow: drop-shadow(0 0.125rem 0.25rem color-mix(var(--contrast) 80%, transparent));

    display: grid;
    visibility: hidden;
    z-index: 2;
    position: fixed;
    inset-block-start: 50%;
    /* Shadow the icon's silhouette, since a text shadow does not apply to its mask. */
    filter: var(--swipe-shadow) drop-shadow(0 0 0.5rem color-mix(var(--foreground) 20%, transparent));
    opacity: 0;
    /* Decorative gesture feedback must not intercept the swipe or nearby controls. */
    pointer-events: none;
    transition:
      opacity var(--duration-fast) var(--ease-standard),
      translate var(--duration-fast) var(--ease-standard),
      visibility 0s var(--duration-fast);

    &.is-visible {
      visibility: visible;
      opacity: 1;
      transition-delay: 0s;
      /* Follow the pointer immediately while retaining the opacity fade. */
      transition-duration: var(--duration-fast), 0s, 0s;
    }
    &[data-ready="true"] {
      filter: var(--swipe-shadow) drop-shadow(0 0 0.75rem color-mix(var(--accent) 65%, transparent));
    }
  }
  .swipe-previous {
    inset-inline-start: 0;
    translate: -25% -50%;

    &.is-visible {
      translate: clamp(
          calc(var(--size-swipe-icon) * -0.25),
          calc(var(--size-swipe-icon) * -0.25 + var(--swipe-pull) * 0.5),
          var(--distance-swipe-cue-limit)
        ) -50%;
    }
  }
  .swipe-next {
    inset-inline-end: 0;
    translate: 25% -50%;

    &.is-visible {
      translate: clamp(
          calc(var(--distance-swipe-cue-limit) * -1),
          calc(var(--size-swipe-icon) * 0.25 - var(--swipe-pull) * 0.5),
          calc(var(--size-swipe-icon) * 0.25)
        ) -50%;
    }
  }
  .swipe-icon {
    --size-icon: var(--size-swipe-icon);
    color: var(--muted-foreground);
    transition:
      color var(--duration-fast) var(--ease-standard),
      scale var(--duration-fast) var(--ease-standard);
  }
  [data-ready="true"] .swipe-icon {
    scale: 1.12;
    color: var(--accent);
  }
  .show-more {
    border: var(--border-width) solid var(--color-divider);
    border-radius: var(--radius-control);
    background: var(--panel);
  }
  .swipe-tabs {
    box-shadow: 0 0.25rem 0.5rem color-mix(var(--contrast) 25%, transparent);
  }
  .show-more {
    color: var(--foreground);
  }
  footer,
  .results {
    color: var(--muted-foreground);
  }
  .categories,
  .swipe-tabs {
    display: flex;
    margin-block-start: 0.5rem;
    padding: 0.25rem;
    overflow-x: auto;
    gap: 0.25rem;
    border-radius: var(--radius-control);
    background: var(--panel);
  }
  .swipe-tabs {
    visibility: hidden;
    z-index: 2;
    /* Keep the gesture's category controls visible without moving the page layout. */
    position: fixed;
    max-inline-size: calc(var(--size-catalog) - 0.5rem);
    margin-inline: auto;
    margin-block-start: 0;
    inset-block-start: 0;
    inset-inline: 0.25rem;
    padding-block-start: max(0.25rem, env(safe-area-inset-top));
    translate: 0 calc(-100% - 0.5rem);
    transition:
      translate var(--duration-fast) var(--ease-standard),
      visibility 0s var(--duration-fast);

    &.is-visible {
      visibility: visible;
      translate: 0 0;
      transition-delay: 0s;
    }
  }
  .category-tab {
    flex: 1 0 auto;
    min-block-size: 2.75rem;
    padding: 0.375rem 0.25rem;
    border-radius: calc(var(--radius-control) - 0.25rem);
    color: var(--muted-foreground);
    font-size: var(--text-sm);
    white-space: nowrap;

    &[aria-pressed="true"] {
      background: var(--control-selected-background);
      color: var(--foreground);
    }
  }
  .tab-highlight {
    display: none;
  }
  @supports (anchor-name: --active-category) and (anchor-scope: --active-category) {
    .categories {
      position: relative;
      isolation: isolate;
    }
    .categories,
    .swipe-tabs {
      anchor-scope: --active-category;
    }
    .category-tab {
      z-index: 1;
      position: relative;

      &[aria-pressed="true"] {
        anchor-name: --active-category;
        background: transparent;
      }
    }
    .tab-highlight {
      display: block;
      position: absolute;
      position-anchor: --active-category;
      inset-block-end: anchor(--active-category bottom);
      inset-block-start: anchor(--active-category top);
      inset-inline-end: anchor(--active-category right);
      inset-inline-start: anchor(--active-category left);
      border-radius: calc(var(--radius-control) - 0.25rem);
      background: var(--control-selected-background);
      transition:
        var(--transition-colors),
        inset-block-start var(--duration-fast) var(--ease-standard),
        inset-block-end var(--duration-fast) var(--ease-standard),
        inset-inline-start var(--duration-fast) var(--ease-standard),
        inset-inline-end var(--duration-fast) var(--ease-standard);
    }
  }
  .stats,
  .breakdown {
    font-variant-numeric: tabular-nums;
  }
  .stats {
    display: grid;
    grid-template-columns: 1fr 1.5fr 1fr;
    gap: 0.5rem;
    line-height: var(--line-height-tight);
  }
  .stats > * {
    container-type: inline-size;
    display: flex;
    column-gap: 0.25rem;
    align-items: center;
    justify-content: flex-end;
    min-block-size: var(--size-control);
    border-radius: var(--radius-card);
    background: var(--panel);
    color: var(--stat-accent);
  }
  .stats [aria-pressed="true"] {
    background: var(--stat-tint);
  }
  .stat-owned {
    --stat-accent: var(--accent-blue);
    --stat-tint: var(--blue-10);
    --stat-hover: var(--blue-9);
    flex-direction: row-reverse;
    padding-inline-start: 0.75rem;
  }
  .stat-wishlist {
    --stat-accent: var(--red-3);
    --stat-tint: var(--red-10);
    --stat-hover: var(--red-9);
    padding-inline-end: 0.75rem;
  }
  .stat-value {
    --stat-accent: var(--accent-green);
    justify-content: center;
  }
  .total {
    font-size: min(25cqi, var(--text-2xl));
    text-align: center;
    overflow-wrap: anywhere;
    transition: opacity var(--duration-fast) var(--ease-standard);
    &.long {
      font-size: min(16cqi, var(--text-2xl));
    }
  }
  .stat-value[aria-busy="true"] .total {
    opacity: 0;
  }
  .stats [aria-pressed] strong {
    font-size: min(31cqi, var(--text-xl));
  }
  .stat-icon {
    --size-icon: min(31cqi, var(--size-icon-control));
  }
  .breakdown {
    padding: 1rem;
  }
  .breakdown div {
    display: flex;
    justify-content: space-between;
    padding-block: 0.5rem;
    gap: 1rem;
  }
  dd {
    text-align: end;
    overflow-wrap: anywhere;
  }
  .sum {
    border-block-start: var(--border-width) solid var(--color-divider);
    font-weight: var(--font-bold);
  }
  .catalog-filters,
  .search-controls,
  .search-heading,
  .search-row {
    display: grid;
    gap: 0.5rem;
  }
  .catalog-filters {
    grid-template-columns: minmax(0, 1fr);
    margin-block: 0.5rem;
  }
  .search {
    color: var(--muted-foreground);
  }
  .search-controls {
    --button-background: var(--background);
  }
  .search-heading {
    grid-template-columns: auto minmax(0, 1fr);
    align-items: end;
  }
  .search-summary {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
  }
  .search-commands {
    display: contents;
  }
  .search-commands > :global(button) {
    justify-self: end;
  }
  .search-commands > :global(button:enabled) {
    color: var(--muted-foreground);
  }
  .search-commands > :global(.mark-latest) {
    grid-row: 1;
    grid-column: 1 / -1;
  }
  .search-row {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
  }
  .tag-filters {
    grid-row: 2;
    grid-column: 1 / -1;
  }
  .search-actions {
    display: flex;
  }
  .stat-label,
  .search-actions :global(button) {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
  .search-actions :global(button) {
    justify-content: center;
    padding: 0.5rem;
    color: var(--muted-foreground);
    font-size: var(--text-md);
  }
  .tag-chevron {
    transition: rotate var(--duration-fast) var(--ease-standard);
  }
  .search-actions :global(.tag-heading[aria-expanded="true"] .tag-chevron) {
    rotate: 180deg;
  }
  .tag-body {
    display: grid;
    padding: 0.5rem;
    gap: 0.5rem;
    border: var(--border-width) solid var(--color-divider);
    border-radius: var(--radius-control);
    background: var(--card);

    &[hidden] {
      display: none;
    }
  }
  .tag-body > :global(.toggle-button) {
    font-size: inherit;
  }
  .tag-body p {
    color: var(--muted-foreground);
    font-size: var(--text-sm);
  }
  .tag-cloud,
  .tag-list,
  .tag-filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.125rem;
  }
  .tag-cloud,
  .tag-list {
    min-inline-size: 0;
  }
  .tag-cloud {
    justify-content: center;
  }
  .tag-list {
    max-block-size: 20rem;
    overflow-y: auto;
  }
  .cloud-tag {
    max-inline-size: 100%;
    min-block-size: 2rem;
    padding: 0 0.5em;
    transform-origin: bottom;
    border-radius: 99px;
    background: var(--panel);
    color: var(--muted-foreground);
    font: var(--font-normal) calc(var(--text-md) + var(--tag-weight) * var(--text-lg) * 1.75) / var(--line-height-snug) var(--font-sans);
    overflow-wrap: anywhere;
    transition:
      scale var(--duration-fast) var(--ease-standard),
      var(--transition-colors);

    &[aria-pressed="true"] {
      background: var(--blue-7);
      color: var(--foreground);
    }
  }
  @media (forced-colors: active) {
    .cloud-tag[aria-pressed="true"]:not(:focus-visible) {
      outline: var(--border-width) solid Highlight;
      outline-offset: calc(-1 * var(--border-width));
    }
  }
  .active-tag {
    display: inline-grid;
    place-items: center;
    max-inline-size: 100%;
    min-block-size: 2.75rem;
    padding: 0.375rem 0.625rem;
    border: var(--border-width) solid var(--control-selected-border);
    border-radius: 99px;
    background: var(--blue-7);
    color: var(--foreground);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }
  .active-tag-label,
  .remove-icon {
    grid-area: 1 / 1;
  }
  .remove-icon {
    --size-icon: 1.5rem;

    visibility: hidden;
  }
  .active-tag:focus-visible .active-tag-label {
    visibility: hidden;
  }
  .active-tag:focus-visible .remove-icon {
    visibility: visible;
  }
  .results {
    font-size: var(--text-md);
    white-space: nowrap;
  }
  .cards {
    display: grid;
    align-items: start;
    gap: 0.5rem;
  }
  .catalog-more {
    display: grid;
    justify-items: center;
    margin-block-start: 1rem;
    gap: 0.5rem;
    color: var(--muted-foreground);
    font-size: var(--text-sm);
    text-align: center;
  }
  .show-more {
    padding: 0.75rem 1rem;
    font-size: var(--text-md);
  }
  .empty {
    padding: 2rem 1rem;
    color: var(--muted-foreground);
    text-align: center;
  }
  footer {
    display: grid;
    margin-block-start: 1rem;
    gap: 0.25rem;
    font-size: var(--text-sm);
    text-align: center;
  }
  button:disabled {
    color: var(--control-disabled-foreground);
    cursor: default;
  }
  @media (hover: hover) {
    button:enabled:hover {
      background: var(--control-hover-background);
      color: var(--stat-accent, var(--foreground));
    }
    .stats button[aria-pressed="true"]:enabled:hover {
      background: var(--stat-hover);
    }
    .category-tab[aria-pressed="true"]:enabled:hover {
      background: var(--control-selected-hover-background);
    }
    .cloud-tag[aria-pressed="true"]:enabled:hover,
    .active-tag:enabled:hover {
      background: var(--blue-6);
    }
    .active-tag:enabled:hover .active-tag-label {
      visibility: hidden;
    }
    .active-tag:enabled:hover .remove-icon {
      visibility: visible;
    }
    .cloud-tag:enabled:hover {
      z-index: 1;
      scale: 1.25;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .cloud-tag:enabled:hover {
      scale: none;
    }
    .swipe-previous.is-visible,
    .swipe-next.is-visible {
      translate: 0 -50%;
    }
    .catalog-content {
      translate: none;
    }
  }
  @media (min-width: 32rem) {
    .breakdown {
      inline-size: 22rem;
      max-inline-size: 100%;
    }
    .search-commands {
      display: flex;
      flex-wrap: wrap;
      justify-content: end;
      gap: 0.5rem;
    }
  }
  @media (width < 40rem) {
    .search-actions :global {
      button:not(:first-child) {
        border-start-start-radius: 0;
        border-end-start-radius: 0;
      }
      button:not(:last-child) {
        min-inline-size: calc(var(--size-control) + var(--border-width));
        margin-inline-end: calc(-1 * var(--border-width));
        border-start-end-radius: 0;
        border-end-end-radius: 0;
      }
      button[aria-pressed="true"] {
        z-index: 1;
      }
      @media (hover: hover) {
        button:enabled:hover {
          z-index: 2;
        }
      }
      button:focus-visible {
        z-index: 3;
      }
    }
    .search-row :global(input:placeholder-shown) {
      padding-inline-end: 0.625rem;
    }
    .search-row :global(.shortcut),
    .tag-chevron,
    .action-label {
      display: none;
    }
  }
  @media (min-width: 40rem) {
    .search-actions {
      gap: 0.5rem;
    }
    .is-inline .search-row {
      grid-template-columns: minmax(0, 1fr) auto auto;
    }
    .is-inline .tag-filters {
      grid-area: auto;
    }
    .stats {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .stats [aria-pressed] {
      flex-direction: column;
      align-items: start;
      justify-content: center;
      padding: 0.75rem;
      font-size: var(--text-lg);
    }
    .stats .stat-wishlist {
      align-items: end;
    }
  }
  @media (min-width: 60rem) {
    .cards {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
