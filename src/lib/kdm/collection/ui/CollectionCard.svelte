<script module lang="ts">
  import type { reviewEntries } from "#lib/catalog-view.ts";
  import type { Edition } from "#lib/types/index.ts";
  import type { Attachment } from "svelte/attachments";
  import type { ShopListingSelection } from "#lib/kdm/collection/shop-listings.ts";

  type Entry = ReturnType<typeof reviewEntries>[number];
  const ownershipMessages = {
    cleared: "Ownership cleared",
    owned: "All editions owned",
    hint: "Hold to clear ownership",
  };
  type OwnershipKind = keyof typeof ownershipMessages;
  const ownershipFeedbackDuration = 5000;
  const shopStates = {
    "in-stock": { icon: "i-material-symbols:arrow-outward", description: "In stock" },
    "out-of-stock": { icon: "i-material-symbols:do-not-disturb-on", description: "Out of stock" },
    missing: { icon: "i-material-symbols:link-off", description: "Listing missing" },
    unknown: { icon: "i-material-symbols:arrow-outward", description: "Stock unknown" },
  };

  function reviewDiceColors(item: Entry) {
    if (item.accessoryType !== "dice") return [];
    return (item.colors ?? []).map((color, index) => ({ color, label: item.text?.[index] ?? color }));
  }

  interface Props {
    item: Entry;
    ready: boolean;
    collapsed: boolean;
    selectedTags: string[];
    observe: Attachment<HTMLElement>;
    onToggle: () => void;
    onHold: () => string;
    onTagClick: (tag: string) => void;
    onShopListing: (selection: ShopListingSelection) => void;
    onShopListingHover: () => void;
  }
</script>

<script lang="ts">
  import TagRail from "#lib/kdm/collection/ui/TagRail.svelte";
  import KdCheckbox from "#lib/components/ui/KdCheckbox.svelte";
  import Accordion from "#lib/components/ui/Accordion.svelte";
  import KdIcon from "#lib/components/KdIcon.svelte";
  import HoldRipple from "#lib/components/gestures/HoldRipple.svelte";
  import {
    reviewShopLink,
    reviewEditions,
    reviewEditionDisplayLabel,
    reviewEditionIsPreorder,
    reviewEditionReleased,
    reviewPrice,
    reviewTagLabel,
    reviewBadges,
    reviewIncludedEditionLabel,
    reviewRequirements,
  } from "#lib/catalog-view.ts";
  import { editionGameplay, editionMaterials, editionModelScales, formatPrice } from "#lib/kdm-data.ts";
  import ModelScaleIcon, { scaleTitle } from "#lib/kdm/ui/ModelScaleIcon.svelte";
  import { onDestroy } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { getCollection } from "#lib/kdm/collection/state/collection.svelte.ts";
  import { getDatePreferences } from "#lib/app/preferences/date-preferences.svelte.ts";
  import { getActions } from "#lib/app/actions.ts";
  import { ownershipMessage, wishMessage, includedMessage } from "#lib/kdm/collection/messages.ts";
  import { getCopyNumberEdits } from "#lib/kdm/collection/state/copy-number-edits.svelte.ts";
  import { collectionKey, copyNumberMaximum } from "#lib/types/collection.ts";

  let { item, ready, collapsed, selectedTags, observe, onToggle, onHold, onTagClick, onShopListing, onShopListingHover }: Props = $props();

  const collection = getCollection();
  const dates = getDatePreferences();

  function onpointerenter(event: PointerEvent) {
    if (event.pointerType !== "touch" && event.buttons === 0) onShopListingHover();
  }

  function release(edition: Edition) {
    return edition.releaseDate ? dates.formatDate(edition.releaseDate) : (edition.releaseWindow ?? "date unknown");
  }
  const actions = getActions();
  const copies = getCopyNumberEdits();
  const catalog = collection.catalog;
  const writable = $derived(collection.canWrite);
  let inspected = $state<string>();
  let contentsOpen = $state(false);
  const animatingEditions = new SvelteSet<string>();
  let feedback = $state<OwnershipKind>();
  let feedbackTimer: Timeout;
  onDestroy(() => {
    clearTimeout(feedbackTimer);
    copies.flush(item.id);
  });
  const editions = $derived(
    reviewEditions(item).filter((edition) => !edition.includedOnly || selection(edition).owned || editionChecked(edition)),
  );
  const selected = $derived(
    editions.find((edition) => edition.id === inspected) ??
      editions.findLast(editionChecked) ??
      editions.findLast((edition) => !edition.includedOnly && reviewEditionReleased(edition)) ??
      editions.findLast((edition) => !edition.includedOnly) ??
      editions.at(-1),
  );
  const badges = $derived(reviewBadges(item));
  const diceColors = $derived(reviewDiceColors(item));
  const diceColorsId = $derived(`dice-colors-${item.id}`);
  const requirements = $derived(reviewRequirements(item, catalog.byId));
  const numberedEditions = $derived(editions.filter((edition) => edition.numbered === true && selection(edition).owned));
  const hasOwned = $derived(editions.some(editionChecked));
  const preorders = $derived(editions.filter((edition) => reviewEditionIsPreorder(edition)));
  const hasPartial = $derived(
    editions.some((edition) => {
      if (!editionChecked(edition)) return !hasOwned && includedCoverage(edition).exactCount > 0;
      const { exactCount, children } = includedCoverage(edition);
      return exactCount < children.length;
    }),
  );
  const showPreordered = $derived.by(() => {
    if (hasPartial) return false;
    if (hasOwned) return editions.every((edition) => !editionChecked(edition) || preorders.includes(edition));
    return selected !== undefined && preorders.includes(selected);
  });

  function selection(edition: Edition) {
    return collection.getEdition(item.id, edition.id);
  }
  function editionChecked(edition: Edition) {
    return collection.coverage.edition(item.id, edition.id).covered;
  }
  function ownershipTitle(checked: boolean, supplied: boolean) {
    if (!checked) return "Mark as owned";
    return supplied ? "Mark as missing" : "Remove ownership";
  }
  function updateProgressAnimation(event: TransitionEvent, editionId: string) {
    if (event.target !== event.currentTarget || event.propertyName !== "--ownership-progress") return;
    if (event.type === "transitionrun") animatingEditions.add(editionId);
    else animatingEditions.delete(editionId);
  }
  function includedCoverage(edition: Edition, target = item) {
    return collection.coverage.contents(target.id, edition.id);
  }
  function showOwnershipFeedback(kind: OwnershipKind) {
    clearTimeout(feedbackTimer);
    feedback = kind;
    feedbackTimer = setTimeout(() => (feedback = undefined), ownershipFeedbackDuration);
  }
  function tapOwnership() {
    if (!writable) return;
    const previouslyOwned = hasOwned;
    if (selected && !editionChecked(selected)) toggleOwned(selected, true);
    if (previouslyOwned) showOwnershipFeedback("hint");
  }
  function holdOwnership() {
    if (!writable) return "Collection changes are unavailable until your collection is loaded.";
    const owned = !hasOwned;
    const targets = editions.filter((edition) => editionChecked(edition) !== owned).map((edition) => ({ item, edition }));
    actions.run(collection.setEditionsOwned(targets, owned), { success: ownershipMessage(targets, owned) });
    showOwnershipFeedback(owned ? "owned" : "cleared");
    return `${item.name}, all editions marked ${owned ? "owned" : "not owned"}.`;
  }
  function selectEdition(edition: Edition) {
    if (selected?.id === edition.id) toggleOwned(edition);
    else inspected = edition.id;
  }
  function toggleOwned(edition: Edition, owned?: boolean) {
    if (!writable) return;
    inspected = edition.id;
    clearTimeout(feedbackTimer);
    feedback = undefined;
    const entry = selection(edition);
    if (editionChecked(edition) || entry.missing) {
      toggleIncludedOwned(edition, item, owned);
      return;
    }
    const shouldOwn = owned ?? !entry.owned;
    actions.run(collection.toggleOwned(collectionKey(item.id, edition.id), shouldOwn), {
      success: ownershipMessage([{ item, edition }], shouldOwn),
    });
  }
  function toggleWish(edition: Edition, target = item) {
    if (!writable) return;
    const entry = collection.getEdition(target.id, edition.id);
    const wished = !entry.owned && !entry.wished;
    actions.run(collection.toggleWish(collectionKey(target.id, edition.id)), {
      success: wishMessage({ item: target, edition }, wished),
    });
  }
  function toggleIncludedOwned(edition: Edition, target: Entry, owned?: boolean) {
    if (!writable) return;
    const shouldOwn = owned ?? !collection.coverage.edition(target.id, edition.id).covered;
    const restoring = collection.getEdition(target.id, edition.id).missing;
    actions.run(collection.toggleIncludedOwned(collectionKey(target.id, edition.id), shouldOwn), {
      success: includedMessage({ item: target, edition }, shouldOwn, restoring),
    });
  }
</script>

<article class={[badges.beta && !badges.gameplay && "beta-only"]} {@attach observe}>
  <h2>
    <HoldRipple
      ontap={onToggle}
      onhold={onHold}
      holdHint="Click to collapse or expand this card. Hold or press Shift+Enter to collapse or expand all cards across every category."
    >
      {#snippet children(events, paint)}
        <button
          class="card-heading"
          type="button"
          aria-label={`${collapsed ? "Expand" : "Collapse"} ${item.name}`}
          aria-expanded={!collapsed}
          aria-controls={`card-body-${item.id}`}
          {...events}
          aria-describedby={diceColors.length
            ? [diceColorsId, events["aria-describedby"]].filter(Boolean).join(" ")
            : events["aria-describedby"]}
        >
          {@render paint()}
          <span class="card-label">
            <span class="card-title">{item.name}</span>
            <span class={["card-meta", feedback && (feedback === "hint" ? "hold-hint" : "ownership-feedback")]}>
              {#if feedback}
                {ownershipMessages[feedback]}
              {:else if !diceColors.length}
                {item.category === "bundles" ? "bundle" : (item.category === "accessories" && item.accessoryType) || item.kind || "item"}
              {/if}
              {#if diceColors.length}
                <span class={["dice-colors", feedback && "visually-hidden"]} id={diceColorsId}>
                  <span class="visually-hidden">Dice colors:</span>
                  {diceColors.map(({ label }) => label).join(" / ")}
                </span>
              {/if}
              {#if !feedback && editions.length > 1}
                / {editions.length} versions{/if}
            </span>
          </span>
          <span class="card-chevron control-icon i-material-symbols:expand-more" aria-hidden="true"></span>
        </button>
      {/snippet}
    </HoldRipple>
    <HoldRipple
      ontap={tapOwnership}
      onhold={holdOwnership}
      holdHint={hasOwned
        ? "Click to own the selected edition. Hold or press Shift+Enter to remove ownership from all editions of this item."
        : "Click to own the selected edition. Hold or press Shift+Enter to own all editions of this item."}
    >
      {#snippet children(events, paint)}
        <button
          class={["ownership", hasPartial && "partial"]}
          type="button"
          aria-label={showPreordered ? `Preordered ${item.name}` : `Ownership of ${item.name}`}
          aria-pressed={hasOwned}
          disabled={!writable || (!hasOwned && !selected)}
          {...events}
          aria-describedby={hasPartial
            ? [events["aria-describedby"], `partial-ownership-${item.id}`].filter(Boolean).join(" ")
            : events["aria-describedby"]}
        >
          {@render paint()}
          <span class="ownership-label" aria-hidden="true" style:visibility={hasPartial || showPreordered ? "hidden" : "visible"}>
            Owned
          </span>
          <span class="ownership-label" aria-hidden="true" style:visibility={showPreordered ? "visible" : "hidden"}>Ordered</span>
          <span
            id="partial-ownership-{item.id}"
            class="ownership-label"
            aria-hidden="true"
            style:visibility={hasPartial ? "visible" : "hidden"}
          >
            Partial
          </span>
        </button>
      {/snippet}
    </HoldRipple>
  </h2>
  <div
    class={["card-body", !ready && "pending"]}
    id={`card-body-${item.id}`}
    hidden={collapsed}
    style:--edition-count={editions.length}
    style:--notes-count={item.notes || item.aliases?.length || item.gameplayContent ? 1 : 0}
    style:--requirements-count={requirements.length ? 1 : 0}
    style:--contents-count={item.includes?.length ? 1 : 0}
    style:--copy-count={numberedEditions.length}
  >
    {#if diceColors.length}
      <span class="dice-palette" aria-hidden="true">
        {#each diceColors as swatch (swatch)}
          <span class="dice-swatch" style:--dice-color={swatch.color}></span>
        {/each}
      </span>
    {/if}
    {#if ready}
      {#if selected}
        <div class="edition-details">
          {#each editions as summaryEdition (summaryEdition.id)}
            {const active = $derived(selected.id === summaryEdition.id)}
            {const label = $derived(reviewEditionDisplayLabel(item, summaryEdition))}
            {const price = $derived(reviewPrice(item, summaryEdition))}
            {const bundle = $derived(catalog.bundlePricing(item.id, summaryEdition.id, collection.state))}
            <div class={["edition-summary", !active && "inactive"]} inert={!active}>
              {#if !summaryEdition.includedOnly}
                <div class="edition-value">
                  <strong class="price">{price === undefined ? "Price unknown" : formatPrice(price, item.currency)}</strong>
                  {#if label}<span class="caption">for {label}</span>{/if}
                </div>
              {/if}
              <div class="badges">
                {#if item.category === "accessories"}
                  {#if item.accessoryType}{@render badge(item.accessoryType, item.accessoryType)}{/if}
                {:else if badges.gameplay}
                  {@render badge("gameplay", "Gameplay", "gameplay")}
                {:else if !badges.beta}
                  <span class="badge">{item.category === "homebrew" && item.kind === "accessory" ? "other" : "Models only"}</span>
                {/if}
                {#if badges.beta}{@render badge("beta", "Beta", "beta")}{/if}
              </div>
              {#if bundle}
                <p class="bundle-price">
                  Items separately: {formatPrice(bundle.total, item.currency)}
                  {#if bundle.savings !== undefined && bundle.savings > 0}
                    <strong>Save {formatPrice(bundle.savings, item.currency)} ({bundle.percent}%)</strong>
                  {/if}
                </p>
              {/if}
            </div>
          {/each}
        </div>
        <div class="editions">
          {#each editions as releaseEdition (releaseEdition.id)}
            {@render editionRow(releaseEdition, selected.id === releaseEdition.id)}
          {/each}
        </div>
        {#if numberedEditions.length}
          <div class="copies">
            {#each numberedEditions as numberedEdition (numberedEdition.id)}
              {const value = $derived(selection(numberedEdition))}
              <label class="copy">
                <span>{reviewEditionDisplayLabel(item, numberedEdition) ?? "Copy"} #</span>
                <input
                  type="number"
                  min="0"
                  max={copyNumberMaximum}
                  disabled={!writable}
                  value={copies.value(item.id, numberedEdition.id) ?? value.copyNumber ?? ""}
                  oninput={(event) => copies.update({ item, edition: numberedEdition }, event.currentTarget)}
                  onblur={() => copies.flush(item.id, numberedEdition.id)}
                  onkeydown={(event) => copies.keydown(item.id, numberedEdition.id, event)}
                  placeholder="13"
                  aria-describedby={numberedEdition.runSize ? `run-${item.id}-${numberedEdition.id}` : undefined}
                />
                {#if numberedEdition.runSize}
                  <span>of {numberedEdition.runSize}{numberedEdition.runSizeUnconfirmed ? "*" : ""}</span>
                {/if}
              </label>
            {/each}
          </div>
        {/if}
        <div class="edition-details">
          {#each editions as detailEdition (detailEdition.id)}
            {const active = $derived(selected.id === detailEdition.id)}
            <div class={["edition-detail", !active && "inactive"]} inert={!active}>
              {@render editionDetail(detailEdition)}
            </div>
          {/each}
        </div>
      {:else}
        <p class="included-note">No selectable editions are recorded yet.</p>
      {/if}
      <TagRail
        tagLabel={reviewTagLabel}
        tags={item.tags}
        {selectedTags}
        label={`${item.name} tags`}
        {onTagClick}
        --tag-rail-padding="0.25rem"
        --tag-padding="0.25rem 0.375rem"
        --tag-color="var(--muted-foreground)"
        --tag-font-size="var(--text-sm)"
      />
      {#if item.notes || item.aliases?.length || item.gameplayContent}
        <Accordion class="notes" title={item.aliases?.length ? "Notes & other names" : "Notes"}>
          {#if item.notes}<p>{item.notes}</p>{/if}
          {#if item.gameplayContent}<p>{item.gameplayContent}</p>{/if}
          {#if item.aliases?.length}<p>Also known as: {item.aliases.join(", ")}</p>{/if}
        </Accordion>
      {/if}
      {#if requirements.length}
        <div class="requirements">
          <KdIcon i="require" />
          <p><span class="visually-hidden">Requires: </span>{requirements.map((required) => required.name).join(", ")}</p>
        </div>
      {/if}
    {/if}
  </div>
</article>

{#snippet badge(tag: string, label: string, variant?: "beta" | "gameplay")}
  <button class={["badge", variant]} type="button" aria-pressed={selectedTags.includes(tag)} onclick={() => onTagClick(tag)}>
    {label}
  </button>
{/snippet}

{#snippet editionDetail(edition: Edition)}
  {const { children, exactCount } = $derived(includedCoverage(edition))}
  {const editionLabel = $derived(reviewEditionDisplayLabel(item, edition))}
  {#if children.length}
    <Accordion
      class="contents"
      title={editionLabel ? `${editionLabel} includes` : "Includes"}
      detail={`${exactCount} of ${children.length} owned`}
      bind:open={contentsOpen}
    >
      {#if contentsOpen && selected?.id === edition.id}
        <ul>
          {#each children as child (collectionKey(child.item.id, child.edition.id))}
            {const price = $derived(reviewPrice(child.item, child.edition))}
            {const name = $derived(child.name === child.item.name ? child.name : `${child.name}, ${child.item.name}`)}
            {const label = $derived(reviewIncludedEditionLabel(item, child.item, child.edition))}
            {const description = $derived(label ? `${name}, ${label}` : name)}
            {const wishLabel = $derived(reviewEditionDisplayLabel(child.item, child.edition))}
            {const value = $derived(collection.getEdition(child.item.id, child.edition.id))}
            <li class="included-row">
              <label class="own">
                <KdCheckbox
                  title={ownershipTitle(child.exactCovered, true)}
                  aria-label={child.status.covered ? `Mark ${description} missing` : `Have ${description}`}
                  checked={child.exactCovered}
                  disabled={!writable}
                  aria-describedby={child.covered && !child.exactCovered
                    ? `other-owned-${item.id}-${edition.id}-${child.item.id}-${child.edition.id}`
                    : undefined}
                  onchange={(event) => toggleIncludedOwned(child.edition, child.item, event.currentTarget.checked)}
                />
              </label>
              <button
                class="edition-label"
                type="button"
                aria-label={child.status.covered ? `Mark ${description} missing` : `Have ${description}`}
                aria-pressed={child.exactCovered}
                disabled={!writable}
                onclick={() => toggleIncludedOwned(child.edition, child.item)}
              >
                <span>
                  {child.name}
                  {#if label}<small>{label}</small>{/if}
                </span>
                {#if child.covered && !child.exactCovered}
                  <span class="included-owned" id={`other-owned-${item.id}-${edition.id}-${child.item.id}-${child.edition.id}`}>
                    Owned: {[
                      ...new Set(child.coveredEditions.map((edition) => reviewIncludedEditionLabel(item, child.item, edition))),
                    ].join(", ")}
                  </span>
                {:else if child.status.source === "upgrade"}
                  <span class="included-owned">
                    Upgraded with {child.status.via
                      .filter(({ item }) => item.id !== child.item.id)
                      .map(({ item }) => item.name)
                      .join(", ")}
                  </span>
                {/if}
              </button>
              {#if !child.edition.includedOnly && price !== 0}
                <span class="included-price">{price === undefined ? "Price unknown" : formatPrice(price, child.item.currency)}</span>
              {/if}
              <button
                class="wish"
                type="button"
                title={value.wished ? "Remove from wishlist" : "Add to wishlist"}
                aria-label={wishLabel ? `Wishlist ${child.item.name}, ${wishLabel}` : `Wishlist ${child.item.name}`}
                aria-pressed={!!value.wished}
                disabled={!writable || child.exactCovered || !!value.owned}
                onclick={() => toggleWish(child.edition, child.item)}
              >
                <span
                  class={["wish-icon", value.wished ? "i-material-symbols:favorite" : "i-material-symbols:favorite-outline"]}
                  aria-hidden="true"
                ></span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </Accordion>
  {/if}
{/snippet}

{#snippet shopLink(edition: Edition)}
  {const shop = $derived(reviewShopLink(item, edition))}
  {const label = $derived(reviewEditionDisplayLabel(item, edition))}
  {const handle = $derived(edition.handle ?? item.handle)}
  {const descriptionIds = $derived(edition.includedOnly ? undefined : (edition.shopDescriptionIds ?? item.shopDescriptionIds))}
  {#if shop || descriptionIds?.length}
    <div class="shop-actions">
      {#if shop}
        <a class="shop" data-state={shop.state} href={shop.url} target="_blank" rel="noreferrer" title={shopStates[shop.state].description}>
          {#if shop.state !== "missing"}
            {shop.url.startsWith("https://docs.google.com/spreadsheets/") ? "Link" : "Shop"}
          {/if}
          <span class={["external-icon", shopStates[shop.state].icon]} aria-hidden="true"></span>
          <span class="visually-hidden">{[item.name, label, shopStates[shop.state].description].filter(Boolean).join(", ")}</span>
        </a>
      {/if}
      {#if descriptionIds?.length}
        <button
          class="shop-listing"
          type="button"
          aria-haspopup="dialog"
          aria-label={`View shop listing for ${[item.name, label].filter(Boolean).join(", ")}`}
          title="View shop listing"
          {onpointerenter}
          onclick={() => onShopListing({ descriptionIds, handle, url: shop?.state === "missing" ? undefined : shop?.url })}
        >
          <span class="i-material-symbols:list-alt-outline" aria-hidden="true"></span>
        </button>
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet editionRow(edition: Edition, active: boolean)}
  {const value = $derived(selection(edition))}
  {const checked = $derived(editionChecked(edition))}
  {const supplied = $derived(checked && !value.owned)}
  {const contents = $derived(includedCoverage(edition))}
  {const hasContents = $derived(contents.children.length > 0)}
  {const gameplay = $derived(editionGameplay(item, edition))}
  {const gameplayDescription = $derived(edition.beta ? ", includes beta gameplay" : ", includes gameplay")}
  {const price = $derived(reviewPrice(item, edition))}
  {const includedOnlyDetails = $derived(edition.includedOnly ? catalog.includedOnlyDetails(item.id, edition.id) : undefined)}
  {const includedOnlyDetailsId = $derived(includedOnlyDetails ? `included-only-${item.id}-${edition.id}` : undefined)}
  {const label = $derived(reviewEditionDisplayLabel(item, edition))}
  {const description = $derived(label ? `${item.name}, ${label}` : item.name)}
  {const scales = $derived(editionModelScales(item, edition))}
  {const scaleDescription = $derived(scales.length ? scaleTitle(scales) : "")}
  {const editionButtonId = $derived(`edition-${item.id}-${edition.id}`)}
  {const detail = $derived(
    [...new Set([edition.name, ...(edition.format === "digital" ? ["Digital"] : editionMaterials(edition))])]
      .filter((part) => part && !label?.toLowerCase().includes(part.toLowerCase()))
      .join(", "),
  )}
  <div
    class={["edition", active && "inspected", hasContents && "contents-progress", animatingEditions.has(edition.id) && "is-animating"]}
    style:--ownership-progress={hasContents ? `${(contents.exactCount / contents.children.length) * 100}%` : undefined}
    ontransitionrun={(event) => updateProgressAnimation(event, edition.id)}
    ontransitionend={(event) => updateProgressAnimation(event, edition.id)}
    ontransitioncancel={(event) => updateProgressAnimation(event, edition.id)}
  >
    <label class="own">
      <KdCheckbox
        title={ownershipTitle(checked, supplied)}
        aria-label={supplied ? `Mark ${description} missing` : checked ? `Remove ownership of ${description}` : `Have ${description}`}
        {checked}
        aria-describedby={hasContents ? `ownership-${item.id}-${edition.id}` : undefined}
        disabled={!writable}
        onchange={(event) => toggleOwned(edition, event.currentTarget.checked)}
      />
      {#if hasContents}
        <span class="visually-hidden" id={`ownership-${item.id}-${edition.id}`}>
          {contents.exactCount} of {contents.children.length} included items owned.
        </span>
      {/if}
    </label>
    <button
      class="edition-label"
      id={editionButtonId}
      type="button"
      aria-pressed={active}
      aria-label="View {description}{gameplay ? gameplayDescription : ''}{scaleDescription ? `, ${scaleDescription}` : ''}"
      aria-describedby={includedOnlyDetailsId}
      title={includedOnlyDetails}
      onclick={() => selectEdition(edition)}
    >
      <span class="edition-name">
        <strong class="edition-title">{label ?? "Edition"}</strong>
        {#if detail}<span class="edition-meta">{detail}</span>{/if}
      </span>
    </button>
    <div class="edition-release">
      {#if edition.runSize}
        <small class="run" id={`run-${item.id}-${edition.id}`}>Run of {edition.runSize}{edition.runSizeUnconfirmed ? "*" : ""}</small>
      {/if}
      <small class="edition-date">{release(edition)}</small>
    </div>
    <div class="edition-actions">
      {@render shopLink(edition)}
      {#if scales.length}
        <label class="model-scale" for={editionButtonId} title={scaleDescription}><ModelScaleIcon {scales} /></label>
      {/if}
      {#if gameplay}
        <label
          for={editionButtonId}
          class={["gameplay-icon", "i-material-symbols:sports-esports", edition.beta && "beta"]}
          title={edition.beta ? "Includes beta gameplay content" : "Includes gameplay content"}
          aria-hidden="true"
        ></label>
      {/if}
    </div>
    <div class="edition-price">
      {#if edition.includedOnly}
        <small title={includedOnlyDetails}>Included only</small>
        <span class="visually-hidden" id={includedOnlyDetailsId}>{includedOnlyDetails}</span>
      {:else if price !== 0}
        {price === undefined ? "Unknown" : formatPrice(price, item.currency)}
      {/if}
    </div>
    <button
      class="wish"
      type="button"
      title={value.wished ? "Remove from wishlist" : "Add to wishlist"}
      aria-pressed={!!value.wished}
      aria-label="Wishlist {description}"
      disabled={!writable || checked}
      onclick={() => toggleWish(edition)}
    >
      <span class={["wish-icon", value.wished ? "i-material-symbols:favorite" : "i-material-symbols:favorite-outline"]} aria-hidden="true"
      ></span>
    </button>
  </div>
{/snippet}

<style>
  @property --ownership-progress {
    syntax: "<percentage>";
    inherits: false;
    initial-value: 0%;
  }
  @property --ownership-progress-color {
    syntax: "<color>";
    inherits: false;
    initial-value: oklch(40% 0 0);
  }

  .shop,
  .price {
    color: var(--accent);
  }
  .caption,
  .card-meta,
  .edition-meta,
  .copy,
  .included-note,
  .bundle-price {
    color: var(--muted-foreground);
    font-size: var(--text-sm);
  }
  small {
    color: var(--muted-foreground);
  }
  .bundle-price,
  .price,
  .edition-release,
  .edition-price,
  .included-price {
    font-variant-numeric: tabular-nums;
  }
  .card-body,
  .edition-detail {
    display: grid;
    gap: 0.5rem;
  }
  .card-chevron {
    flex-shrink: 0;
    color: var(--muted-foreground);
    transition: rotate var(--duration-fast) var(--ease-standard);
  }
  @media (width < 40rem) {
    .card-chevron {
      --size-icon: 1rem;
    }
  }
  .card-heading[aria-expanded="true"] .card-chevron {
    rotate: 180deg;
  }
  input[type="number"] {
    inline-size: 100%;
    padding: 0.5rem;
    background: var(--card);
  }
  .bundle-price {
    display: flex;
    flex-basis: 100%;
    flex-wrap: wrap;
    gap: 0.25rem 0.75rem;
  }
  .bundle-price strong {
    color: var(--accent-green);
  }
  article {
    --space-card: 0.75rem;
    --space-edition-control: 0.25rem;
    --gap-edition: 0.5rem;
    --size-edition-control: 1.5rem;
    /* Keep the header's paint containment independent of the body's visibility. */
    contain: paint;
    container-type: inline-size;
    overflow: hidden;
    border-radius: var(--radius-card);
    background: var(--card);
    &.beta-only {
      border-radius: 0;
    }
  }
  h2 {
    display: flex;
    background: var(--panel);
  }
  .card-heading {
    display: flex;
    position: relative;
    flex: 1;
    align-items: center;
    min-inline-size: 0;
    padding: var(--space-card);
    gap: 0.5rem;
    text-align: start;
  }
  .card-label {
    flex: 1;
    min-inline-size: 0;
  }
  .card-title,
  .card-meta {
    display: block;
  }
  .card-title {
    font: var(--font-semibold) 1rem / var(--line-height-none) var(--font-display);
  }
  .card-meta {
    margin-block-start: 0.125rem;
    line-height: var(--line-height-none);
  }
  .dice-palette {
    display: flex;
    position: absolute;
    block-size: 0.5rem;
    inset-block-start: 0;
    inset-inline: 0;
  }
  .dice-swatch {
    flex: 1;
    background: var(--dice-color);
  }
  .ownership-feedback {
    color: var(--accent-green);
  }
  .hold-hint {
    color: var(--accent-red);
  }
  .card-body {
    --size-edition-row: 2.625rem;
    /* Estimate content-box height; padding is added separately by layout. */
    --size-body-placeholder: calc(
      5.5rem + max(1, var(--edition-count)) * var(--size-edition-row) + var(--notes-count) * 2.125rem + var(--requirements-count) * 2rem +
        var(--contents-count) * 1.625rem + var(--copy-count) * 3rem
    );
    /* display:none removes the box while collapsed, preserving its last expanded measurement. */
    contain-intrinsic-block-size: auto var(--size-body-placeholder);
    content-visibility: auto;

    position: relative;
    padding: var(--space-card);
    &.pending {
      min-block-size: calc(var(--size-body-placeholder) + 2 * var(--space-card));
    }
    &[hidden] {
      display: none;
    }
  }
  .ownership {
    display: grid;
    position: relative;
    flex-shrink: 0;
    place-items: center;
    padding: var(--space-card) 1.25rem;
    border-inline-start: 1px solid color-mix(var(--foreground) 3%, transparent);
    color: var(--grey-8);
    font-weight: var(--font-bold);
    font-size: 1rem;
    &:is([aria-pressed="true"], .partial):not(:disabled) {
      border-inline-start-color: var(--control-selected-border);
      background: var(--control-primary-background);
      color: var(--contrast-foreground);
    }
    &:disabled {
      color: transparent;
    }
    &:disabled:is([aria-pressed="true"], .partial) {
      color: var(--control-disabled-foreground);
    }
  }
  .ownership-label {
    grid-area: 1 / 1;
  }
  .edition-details {
    display: grid;
    min-inline-size: 0;
  }
  .edition-detail,
  .edition-summary {
    grid-area: 1 / 1;
    align-self: start;
    min-inline-size: 0;
    &.inactive {
      visibility: hidden;
    }
  }
  .edition-summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .edition-value {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.5rem;
  }
  .price {
    font-size: var(--text-lg);
  }
  .badges {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    margin-inline-start: auto;
    gap: 0.375rem;
  }
  .badge {
    --badge-fill: var(--grey-7);

    padding: 0.25rem 0.5rem;
    border: var(--border-width) solid var(--color-divider);
    border-radius: var(--radius-control);
    font-size: var(--text-sm);

    &[aria-pressed="true"] {
      background: var(--badge-fill);
    }

    &:focus-visible {
      outline: var(--border-width) solid currentColor;
    }

    &.beta {
      --badge-fill: var(--blue-8);

      border-radius: 0;
      border-color: var(--accent);
      color: var(--accent);
    }

    &.gameplay {
      --badge-fill: var(--green-8);

      border-color: var(--accent-green);
      color: var(--accent-green);
    }
  }
  .wish {
    /* Extend padded hit areas into the gap without moving their visible contents. */
    margin-inline-start: calc(-1 * var(--space-edition-control));
    padding-inline: var(--space-edition-control);
  }
  .edition-actions {
    display: flex;
    grid-row: 1;
    grid-column: -4;
    align-items: center;
    justify-content: end;
    gap: var(--gap-edition);
  }
  .shop-actions {
    display: flex;
    align-self: stretch;
    margin-inline: calc(-1 * var(--space-edition-control));
  }
  .shop {
    --accent: var(--accent-blue);

    display: inline-flex;
    align-items: center;
    padding-inline: var(--space-edition-control);
    font-size: var(--text-md);
    line-height: var(--size-edition-control);
    white-space: nowrap;
    &:is([data-state="out-of-stock"], [data-state="missing"]) {
      gap: 0.125rem;
    }

    &:is([data-state="out-of-stock"], [data-state="unknown"]) {
      --accent: var(--muted-foreground);
    }

    &[data-state="missing"] {
      --accent: var(--red-3);
    }
  }
  .shop-listing {
    display: grid;
    place-items: center;
    min-inline-size: 1.75rem;
    border-radius: var(--radius-control);
    color: var(--muted-foreground);
    cursor: pointer;

    span {
      --size-icon: 1.125rem;
    }
  }
  .shop:is([data-state="out-of-stock"], [data-state="missing"]) .external-icon {
    --size-icon: calc(var(--size-external) - 0.125rem);
  }
  .editions {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr) max-content auto max-content;
  }
  .model-scale {
    display: flex;
    cursor: pointer;
  }
  .edition,
  .included-row {
    display: grid;
    position: relative;
    grid-template-rows: auto auto;
    grid-template-columns: subgrid;
    grid-column: 1 / -1;
    align-items: center;
    gap: 0 var(--gap-edition);
    border-block-end: var(--border-width) solid var(--grey-8);
    background-clip: padding-box;

    &.inspected {
      background-color: var(--panel);
    }
  }
  .edition > :is(.edition-label, .edition-price) {
    grid-row: 1;
  }
  .edition.contents-progress {
    --ownership-progress-color: var(--grey-7);

    border-image: linear-gradient(to left, var(--ownership-progress-color) var(--ownership-progress), var(--grey-8) 0) 1;
    transition:
      var(--transition-colors),
      --ownership-progress-color var(--duration-fast) var(--ease-standard),
      --ownership-progress var(--duration-medium) var(--ease-standard);

    &.is-animating {
      --ownership-progress-color: var(--grey-4);
    }
  }
  :is(.edition, .included-row) > :is(.own, .wish),
  .edition-actions > :is(.model-scale, .shop-actions, .gameplay-icon) {
    /* Keep the independent controls above the edition button's row-wide hit area. */
    z-index: 1;
  }
  .own,
  .wish {
    display: grid;
    grid-row: 1 / -1;
    place-items: center;
    align-self: stretch;
    min-block-size: var(--size-edition-control);
    cursor: pointer;
  }
  .own {
    grid-column: 1;
    padding-inline: 0.125rem;
    border-radius: var(--radius-control);

    &:has(:global(input:disabled)) {
      cursor: default;
    }
  }
  .edition-label {
    display: grid;
    grid-column: 2;
    align-items: center;
    min-inline-size: 0;
    min-block-size: var(--size-edition-control);
    padding-block: 0.25rem;
    border-radius: var(--radius-control);
    font-size: var(--text-md);
    line-height: var(--line-height-snug);
    text-align: start;

    &::after {
      position: absolute;
      inset: 0;
      content: "";
      cursor: inherit;
    }
  }
  .edition-name {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.125rem 0.5rem;
    overflow-wrap: anywhere;
  }
  .edition-meta {
    text-transform: lowercase;
  }
  .edition-release {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-row: 2;
    grid-column: 2 / -2;
    align-items: baseline;
    padding-block-end: 0.25rem;
    gap: var(--gap-edition);
    font-size: var(--text-sm);
    line-height: 1;
    white-space: nowrap;
  }
  .edition-release small {
    font-size: inherit;
  }
  .edition-date {
    grid-column: 2;
  }
  .gameplay-icon,
  .wish-icon {
    --size-icon: 1.25rem;
  }
  .gameplay-icon {
    color: var(--accent-green);
    cursor: pointer;
    &.beta {
      color: var(--accent-blue);
    }
  }
  .edition-price {
    grid-column: -3;
    font-size: var(--text-md);
    text-align: end;
  }
  .edition-price small {
    display: block;
    font-size: var(--text-sm);
  }
  .wish {
    --accent: var(--accent-red);
    grid-column: -2;
    &:disabled {
      visibility: hidden;
    }
  }
  .wish-icon {
    color: var(--accent-red);
    transition:
      scale var(--duration-fast) var(--ease-standard),
      color var(--duration-fast) var(--ease-standard);
  }
  .copies {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 1rem;
  }
  .copy {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    white-space: nowrap;
  }
  .copy input {
    flex-shrink: 0;
    inline-size: 5rem;
    padding: 0.375rem;
    color: var(--foreground);
  }
  article :global(:is(.contents, .notes)) {
    --accordion-hover-inset: var(--space-card);
    --accordion-padding: 0;
    font-size: var(--text-sm);
  }
  :global(.contents) ul {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr) max-content max-content;
    margin-block-start: 0.5rem;
  }
  .included-price {
    grid-column: 3;
    text-align: end;
    white-space: nowrap;
  }
  .included-row {
    grid-template-rows: auto;
  }
  .included-row .edition-label {
    display: flex;
    flex-wrap: wrap;
    align-content: center;
    align-items: baseline;
    gap: 0.125rem 0.5rem;
  }
  .included-row .wish {
    grid-column: 4;
  }
  .included-owned {
    color: var(--accent-green);
    font-size: var(--text-sm);
  }
  :global(.notes) p {
    margin-block-start: 0.5rem;
    white-space: pre-line;
  }
  .requirements {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: var(--muted-foreground);
    font-size: var(--text-lg);
  }
  .requirements p {
    font-size: var(--text-sm);
    line-height: var(--line-height-snug);
  }

  button:disabled,
  input:disabled {
    cursor: default;
  }
  a,
  .edition,
  .included-row {
    transition: var(--transition-colors);
  }
  @media (hover: hover) {
    button.badge:enabled:hover {
      background: var(--badge-fill);
    }
    .ownership:is([aria-pressed="true"], .partial):enabled:hover {
      background: var(--control-primary-hover-background);
    }
    .ownership[aria-pressed="false"]:not(:disabled, .partial):hover,
    button:not(:disabled, .wish, .edition-label, .badge, .ownership):hover,
    .edition:hover,
    .included-row:hover {
      background-color: var(--blue-8);
      color: var(--foreground);
    }
    .card-heading:hover .card-chevron {
      color: var(--foreground);
    }
    .wish:not(:disabled):hover {
      background: var(--red-8);
      & .wish-icon {
        scale: 1.12;
        color: var(--red-3);
      }
    }
    .shop:hover {
      color: var(--accent);
      text-decoration: underline;
      text-underline-offset: 0.2em;
    }
    .shop-listing:hover {
      background: var(--control-hover-background);
      color: var(--foreground);
    }
  }
  @container (width < 23rem) {
    .edition {
      --gap-edition: 0.375rem;
      padding-block: 0.25rem;
    }
    .edition > :is(.own, .wish) {
      grid-row: 1;
    }
    .edition > .edition-label {
      grid-column: 2 / -3;
    }
    .edition-release {
      display: flex;
      grid-column: 1 / -4;
      flex-wrap: wrap;
      align-items: center;
      padding: 0;
      gap: 0.25rem 0.75rem;
      line-height: var(--line-height-snug);
    }
    .edition-date {
      order: -1;
    }
    .edition-actions {
      grid-row: 2;
      grid-column: -4 / -1;
      padding-inline-end: var(--space-edition-control);
    }
    .shop-actions:last-child {
      margin-inline-end: 0;
    }
  }
  @container (min-width: 23rem) {
    .edition:not(:has(.run)) > .edition-label {
      grid-row: 1 / -1;
    }
  }
  @container (min-width: 31.5rem) {
    .card-body {
      --size-edition-row: 1.625rem;
    }
    .edition {
      grid-template-rows: auto;
    }
    .editions {
      grid-template-columns: max-content minmax(0, 1fr) repeat(5, max-content);
    }
    .edition-label {
      padding-block: 0.125rem;
    }
    .edition-name {
      display: grid;
      grid-template-columns: minmax(0, max-content) minmax(0, max-content);
    }
    .edition-title,
    .edition-meta {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .edition-release {
      display: contents;
    }
    .edition-release small {
      grid-row: 1;
      padding: 0.125rem 0;
      text-align: right;
    }
    .run {
      grid-column: 3;
    }
    .edition-actions {
      grid-column: -5;
    }
    .edition-date {
      grid-column: -4;
    }
    .edition-date,
    .edition-price {
      line-height: 1;
    }
  }
</style>
