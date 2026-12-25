<script module lang="ts">
  import type { InterfaceDensity } from "#lib/app/preferences/preference-store.ts";

  const currencyNames = new Intl.DisplayNames(["en"], { type: "currency" });

  const densities: { value: InterfaceDensity; label: string; minBlockSize: string }[] = [
    { value: "compact", label: "Compact", minBlockSize: "2rem" },
    { value: "default", label: "Default", minBlockSize: "2.75rem" },
    { value: "comfortable", label: "Comfortable", minBlockSize: "3.5rem" },
  ];
  const titles = {
    main: "Menu",
    account: "Account",
    notifications: "Notification log",
    settings: "Settings",
    workbook: "Import workbook",
    hunt: "Hunt event settings",
    tracks: "Tracks of Death settings",
  };
  const noticePresentation = {
    error: { icon: "i-material-symbols:warning-outline", prefix: "Error: " },
    success: { icon: "i-material-symbols:check-circle-outline", prefix: "Success: " },
    info: { icon: "i-material-symbols:error-outline", prefix: "Info: " },
  };
  const updateMessages = {
    available: "",
    current: "Guidepost is up to date",
    offline: "Reconnect to check for updates",
    reloading: "Reloading Guidepost…",
    saving: "Saving changes. Try again shortly.",
    unavailable: "Update checks unavailable",
  };
</script>

<script lang="ts">
  import Field from "#lib/components/ui/Field.svelte";
  import MenuRow from "#lib/components/ui/MenuRow.svelte";
  import Button from "#lib/components/ui/Button.svelte";
  import { onMount, tick, untrack } from "svelte";
  import { Effect, Fiber } from "effect";
  import type { createUpdateSession, UpdateError } from "#lib/app/update-session.ts";
  import { createOfflineDownloadsSession, type OfflineDownloadsStatus } from "#lib/app/offline-downloads.ts";
  import { getActions } from "#lib/app/actions.ts";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { asset, resolve } from "$app/paths";
  import { version } from "../../../../package.json";
  import { getSiteMenu } from "#lib/app/menu/site-menu.svelte.ts";
  import { getAppPreferences } from "#lib/app/preferences/preferences.svelte.ts";
  import { getDatePreferences } from "#lib/app/preferences/date-preferences.svelte.ts";
  import { getGlassPreferences } from "#lib/app/preferences/glass-preferences.svelte.ts";
  import { getCurrencyPreferences } from "#lib/app/currency/preferences.svelte.ts";
  import { currencies, defaultEuroRate } from "#lib/app/currency/model.ts";
  import { getNotificationLog } from "#lib/app/notifications/notification-log.svelte.ts";
  import Modal from "#lib/components/ui/Modal.svelte";
  import DragHandle from "#lib/components/DragHandle.svelte";
  import Select from "#lib/components/ui/Select.svelte";
  import SegmentedControl from "#lib/components/ui/SegmentedControl.svelte";
  import ToggleButton from "#lib/components/ui/ToggleButton.svelte";
  import { MenuSession } from "./menu-session.ts";
  import { createSwipeDismiss } from "#lib/swipe-dismiss.svelte.ts";
  import MenuButton from "./MenuButton.svelte";
  import ShowdownSettings from "#lib/kdm/showdown/ui/ShowdownSettings.svelte";
  import HuntSettings from "#lib/kdm/hunt/ui/HuntSettings.svelte";
  import TracksSettings from "#lib/kdm/tracks/ui/TracksSettings.svelte";
  import { getTracksGame } from "#lib/kdm/tracks/game.svelte.ts";
  import Controls from "#lib/kdm/collection/workbook/Controls.svelte";

  const menu = getSiteMenu();
  const preferences = getAppPreferences();
  const dates = getDatePreferences();
  const glass = getGlassPreferences();
  const money = getCurrencyPreferences();
  const log = getNotificationLog();
  const actions = getActions();
  const tracksGame = getTracksGame();
  interface Props {
    onreset: (includeDownloads: boolean) => void;
    onupdate: ReturnType<typeof createUpdateSession>["update"];
  }

  let { onreset, onupdate }: Props = $props();
  let resetDialog: Modal;
  const id = $props.id();
  let view = $state<keyof typeof titles>("main");
  let tracksSettingsRequested = false;
  let content: HTMLDivElement;
  let fullscreen = $state(false);
  let fullscreenAvailable = $state(false);
  let fullscreenPending = $state(false);
  let fullscreenError = $state("");
  const fullscreenLabel = $derived.by(() => {
    if (!fullscreenAvailable) return "Fullscreen unavailable";
    if (fullscreenPending) return "Changing display?";
    return fullscreen ? "Exit fullscreen" : "Fullscreen";
  });
  let updateFeedback = $state<{ available: boolean; message: string }>();
  let manualUpdate = $state<"check" | "apply">();
  const updatePending = $derived(Boolean(manualUpdate) || menu.checkingForUpdates);
  let updateAction: Fiber.Fiber<void | keyof typeof updateMessages, UpdateError> | undefined;
  const updateLabel = $derived.by(() => {
    if (manualUpdate === "apply") return "Updating Guidepost…";
    if (updatePending) return "Checking for updates…";
    if (updateFeedback?.available === menu.updateAvailable && updateFeedback.message) return updateFeedback.message;
    return menu.updateAvailable ? "New version available" : "Check for updates";
  });
  let online = $state(true);
  let offlineDownloads = $state.raw<OfflineDownloadsStatus>({ state: "idle", completed: 0, total: 0, bytes: 0 });
  const offlineSession = createOfflineDownloadsSession((status) => (offlineDownloads = status));
  const canRemove = $derived(offlineDownloads.state === "ready" || offlineDownloads.state === "remove-error");
  const downloading = $derived(offlineDownloads.state === "downloading");
  const canRemovePartial = $derived(offlineDownloads.state === "paused" || offlineDownloads.state === "error");
  const progress = $derived(
    offlineDownloads.state === "downloading" && offlineDownloads.total ? (100 * offlineDownloads.completed) / offlineDownloads.total : 0,
  );
  const downloadDisabled = $derived(
    !canRemove && !downloading && (!online || !["idle", "error", "paused"].includes(offlineDownloads.state)),
  );
  const downloadLabel = $derived.by(() => {
    if (downloading) return "Cancel download";
    if (offlineDownloads.state === "paused") return "Resume download";
    if (canRemove || offlineDownloads.state === "removing") return "Remove offline downloads";
    return offlineDownloads.state === "error" ? "Retry download" : "Download for offline use";
  });
  const downloadStatus = $derived.by(() => {
    switch (offlineDownloads.state) {
      case "ready":
        return "Ready for offline use.";
      case "removing":
        return "Removing offline downloads…";
      case "remove-error":
        return "Could not remove downloads. Try again.";
      case "unavailable":
        return "Offline downloads are unavailable.";
      case "waiting":
        return "Waiting for Guidepost to start…";
      case "checking":
        return "Checking saved files…";
      case "downloading":
        return "Downloading…";
      case "paused":
        return online ? "Download paused." : "Reconnect to resume.";
      case "error":
        return online ? "Download interrupted. Try again." : "Reconnect to finish downloading.";
      case "idle":
        if (!online) return "Reconnect to download.";
        if (!offlineDownloads.bytes) return "Save Guidepost resources for offline use.";
        return `Save all Guidepost resources for offline use (~${Math.round(offlineDownloads.bytes / 1_000_000)} MB).`;
    }
  });
  const latest = $derived(log.notices[0]);
  const notificationKind = $derived(log.unreadKind);
  const inShowdown = $derived(page.route.id?.startsWith("/kdm/previews/showdown"));
  const hasNavbar = $derived(inShowdown || page.route.id === "/kdm/hunt" || tracksGame.tracks);

  function record(message: string, kind: "info" | "error" = "info") {
    log.record({ kind, message, timestamp: Date.now() });
  }

  const session = new MenuSession({
    history: {
      isOpen: () => Boolean(page.state.siteMenu),
      open: async () => {
        const href = window.location.href;
        // Native hash entries have no framework state for Back to restore when the menu closes.
        if (history.state === null) await goto(href, { shallow: true, replace: true, state: page.state });
        await goto(href, { shallow: true, persistState: true, state: { ...page.state, siteMenu: true } });
      },
      back: () => history.back(),
      navigate: (href) => goto(href),
    },
    onchange(open) {
      menu.open = open;
      menu.onback = undefined;
      if (open) {
        view = "main";
        if (tracksSettingsRequested) {
          tracksSettingsRequested = false;
          void showView("tracks");
        }
      } else {
        if (content) content.scrollTop = 0;
        dismissal.reset();
      }
    },
    report: (message) => record(message, "error"),
  });
  const dismissal = createSwipeDismiss(session.close);
  const onnavigate = session.navigate;

  // Browser history owns visibility; the session synchronizes the drawer and its browser resources.
  $effect(() => {
    const open = Boolean(page.state.siteMenu);
    untrack(() => session.synchronize(open));
  });

  onMount(() => {
    const unregister = menu.register({ open: session.open, close: session.close });
    tracksGame.openSettings = async () => {
      if (menu.open) {
        await showView("tracks");
        return;
      }
      tracksSettingsRequested = true;
      await session.open();
      if (!page.state.siteMenu) tracksSettingsRequested = false;
    };
    fullscreenAvailable = Boolean(document.fullscreenEnabled);
    fullscreen = Boolean(document.fullscreenElement);
    online = navigator.onLine;
    const offline = actions.run(offlineSession.run());
    return () => {
      unregister();
      Effect.runFork(Fiber.interrupt(offline));
      if (updateAction) Effect.runFork(Fiber.interrupt(updateAction));
    };
  });

  async function showView(next: typeof view) {
    view = next;
    if (next === "notifications") log.acknowledge();
    menu.onback = next === "main" ? undefined : back;
    await tick();
    content.scrollTop = 0;
    const target = next === "main" ? content.querySelector("button") : content.previousElementSibling?.querySelector("button");
    target?.focus({ preventScroll: true });
  }

  function back() {
    void showView("main");
  }

  function closeImport() {
    if (view === "workbook") back();
  }

  function manageOfflineDownloads() {
    if (downloadDisabled) return;
    if (downloading) offlineSession.request("cancel");
    else offlineSession.request(canRemove ? "remove" : "download");
  }

  function onfullscreenchange() {
    fullscreen = Boolean(document.fullscreenElement);
    fullscreenError = "";
  }

  function onkeydown(event: KeyboardEvent) {
    if (
      event.key !== "Escape" ||
      event.defaultPrevented ||
      event.repeat ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      document.querySelector("dialog:modal")
    )
      return;
    const target = event.composedPath()[0];
    if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select, [role=textbox]"))) return;
    event.preventDefault();
    if (menu.open) session.close();
    else void session.open();
  }

  async function toggleFullscreen() {
    if (!fullscreenAvailable || fullscreenPending) return;
    fullscreenPending = true;
    fullscreenError = "";
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
      onfullscreenchange();
    } catch {
      fullscreenError = "Could not change fullscreen mode. Please try again.";
      record(fullscreenError, "error");
    } finally {
      fullscreenPending = false;
    }
  }

  function updateGuidepost() {
    if (updatePending) return;
    const apply = menu.updateAvailable;
    updateFeedback = undefined;
    manualUpdate = apply ? "apply" : "check";
    const update = onupdate(apply);
    // Let the check run immediately and hold its outcome until the pending label has had time to show.
    const operation = apply
      ? update
      : Effect.all([Effect.exit(update), Effect.sleep("1 second")], { concurrency: 2 }).pipe(Effect.flatMap(([outcome]) => outcome));
    updateAction = actions.run(
      operation.pipe(
        Effect.tap((result) => Effect.sync(() => (updateFeedback = { available: menu.updateAvailable, message: updateMessages[result] }))),
        Effect.tapError(({ message }) => Effect.sync(() => (updateFeedback = { available: apply, message }))),
        Effect.ensuring(Effect.sync(() => (manualUpdate = undefined))),
      ),
    );
  }
</script>

<svelte:document {onfullscreenchange} />
<svelte:window {onkeydown} ononline={() => (online = true)} onoffline={() => (online = false)} />

<div role="status" class="visually-hidden">{menu.updateAvailable ? "A new version of Guidepost is ready." : ""}</div>

{#if !hasNavbar}
  <div class="clearance" aria-hidden="true"></div>
  <div class="launcher"><MenuButton /></div>
{/if}

<div class={["scrim", menu.open && "is-open"]} aria-hidden="true"></div>
<div class="placement">
  <div class="anchor">
    <dialog
      aria-labelledby={`${id}-heading`}
      data-swipe-ignore
      {@attach (dialog) => untrack(() => session.attach(dialog, dialog.closest<HTMLElement>(".placement")!))}
      {@attach dismissal.attach}
    >
      <div
        class="sheet"
        data-dragging={dismissal.distance !== undefined}
        style:translate={dismissal.distance !== undefined ? `0 ${dismissal.distance}px` : undefined}
      >
        <DragHandle />
        <header data-drag-handle>
          <h2 id={`${id}-heading`}>
            {#if view !== "main"}
              <button class="back" type="button" onclick={back}>
                {titles[view]}<span class="visually-hidden">, back to menu</span>
              </button>
            {:else}
              <span class="heading-label">{titles[view]}</span>
            {/if}
          </h2>
        </header>
        <div class="body" bind:this={content}>
          <div class="content">
            {#if view === "main"}
              <button
                class={["brand", menu.updateAvailable && "update-ready"]}
                type="button"
                aria-disabled={updatePending}
                onclick={updateGuidepost}
              >
                <svg class="logo" viewBox="205 300 440 440" aria-hidden="true" focusable="false">
                  <image href={asset("logo/guidepost-min.svg")} width="850" height="1100" transform="rotate(-28 425 510)" />
                </svg>
                <span class="copy">
                  <strong>Guidepost <span class="version">v{version}</span></strong>
                  <span role="status">{updateLabel}</span>
                </span>
                <span class="refresh" aria-hidden="true">
                  <span class={["row-icon i-material-symbols:refresh", updatePending && "spin"]}></span>
                </span>
              </button>
              <div class="menu-group">
                <MenuRow
                  label="Guest"
                  subtitle="User account"
                  icon="i-material-symbols:account-circle-outline"
                  chevron
                  onclick={() => showView("account")}
                />
                <MenuRow
                  label="Site settings"
                  subtitle="Display and gameplay options"
                  icon="i-material-symbols:settings-outline"
                  chevron
                  onclick={() => showView("settings")}
                />
                <MenuRow
                  label="Notification log"
                  chevron
                  data-kind={notificationKind}
                  aria-describedby={notificationKind ? `${id}-notification-status` : undefined}
                  onclick={() => showView("notifications")}
                >
                  {#snippet leading()}
                    <span class="bell" aria-hidden="true">
                      <span class="row-icon i-material-symbols:notifications-outline"></span>
                      {#if notificationKind}<span class="log-dot"></span>{/if}
                    </span>
                  {/snippet}
                  {#snippet labelEnd()}
                    <span class="count">{log.notices.length}</span>{/snippet}
                  {#snippet detail()}
                    <span class="activity-detail">
                      <span class="latest">{latest?.message ?? "No activity yet"}</span>
                      {#if latest}<time datetime={new Date(latest.timestamp).toISOString()}>{dates.formatTime(latest.timestamp)}</time>{/if}
                    </span>
                  {/snippet}
                </MenuRow>
                {#if notificationKind}
                  <span class="visually-hidden" id={`${id}-notification-status`}>
                    {notificationKind === "error" ? "Unread errors in the notification log" : "New activity in the notification log"}
                  </span>
                {/if}
              </div>
            {/if}
            {#if view === "main" && (page.route.id === "/kdm/hunt" || tracksGame.tracks)}
              {const settings = $derived(tracksGame.tracks ? "tracks" : "hunt")}
              <div class="menu-group">
                <MenuRow
                  label={titles[settings]}
                  subtitle={tracksGame.tracks ? "Choose packs and manage decks" : "Choose card art and expansions"}
                  icon="i-material-symbols:settings-outline"
                  chevron
                  onclick={() => showView(settings)}
                />
              </div>
            {/if}
            {#if page.route.id === "/kdm/collection"}
              <Controls
                showButtons={view === "main"}
                reviewing={view === "workbook"}
                onreview={() => showView("workbook")}
                onclose={closeImport}
              />
            {:else if view === "main" && menu.cardFiles}
              {const files = $derived(menu.cardFiles)}
              <div class="menu-group" role="group" aria-label="Card files">
                <MenuRow
                  label="Import card"
                  subtitle="Restore a card from a .json file"
                  icon="i-material-symbols:upload-file-outline"
                  disabled={!files.ready || files.importing || files.exporting}
                  aria-busy={files.importing}
                  onclick={files.import}
                />
                <MenuRow
                  label="Export card"
                  subtitle="Back up this card as .json"
                  icon="i-material-symbols:download"
                  disabled={!files.ready || files.importing || files.exporting}
                  aria-busy={files.exporting}
                  onclick={files.export}
                />
              </div>
            {/if}
            {#if view === "main"}
              <nav class="navigation" aria-label="Site">
                <Button href={resolve("/")} onclick={(event: MouseEvent) => onnavigate(event, resolve("/"))}>
                  <span class="row-icon i-material-symbols:home-outline" aria-hidden="true"></span>Home
                </Button>
                <Button disabled={!fullscreenAvailable || fullscreenPending} onclick={toggleFullscreen}>
                  <span
                    class={["row-icon", fullscreen ? "i-material-symbols:fullscreen-exit" : "i-material-symbols:fullscreen"]}
                    aria-hidden="true"
                  ></span>
                  {fullscreenLabel}
                </Button>
              </nav>
              {#if fullscreenError}<p class="error" role="alert">{fullscreenError}</p>{/if}
            {:else if view === "account"}
              <div class="empty">
                <span class="empty-icon i-material-symbols:account-circle-outline" aria-hidden="true"></span>
                <h3>Playing as a guest</h3>
                <p>Your collection is saved in this browser. Accounts and device sync are not available yet.</p>
              </div>
            {:else if view === "notifications"}
              <p class="description">Activity from this session, newest first.</p>
              {#if log.notices.length}
                <ol>
                  {#each log.notices as notice (notice.id)}
                    <li class="notice" data-kind={notice.kind}>
                      <span class={["notice-icon", noticePresentation[notice.kind].icon]} aria-hidden="true"></span>
                      <div>
                        <span class="visually-hidden">{noticePresentation[notice.kind].prefix}</span>
                        <p>{notice.message}</p>
                        {#if notice.details?.length}
                          <details>
                            <summary>View editions ({notice.details.length})</summary>
                            <ul>
                              {#each notice.details as detail, index (index)}
                                <li>{detail}</li>
                              {/each}
                            </ul>
                          </details>
                        {/if}
                        <time datetime={new Date(notice.timestamp).toISOString()}>{dates.formatTimestamp(notice.timestamp)}</time>
                      </div>
                    </li>
                  {/each}
                </ol>
              {:else}
                <div class="empty">
                  <span class="empty-icon i-material-symbols:notifications-outline" aria-hidden="true"></span>
                  <h3>No activity yet</h3>
                  <p>Saved collection changes and notifications will appear here.</p>
                </div>
              {/if}
            {:else if view === "hunt"}
              <HuntSettings />
            {:else if view === "tracks"}
              <TracksSettings />
            {:else if view === "settings"}
              <div class="preferences">
                <Field label="Date format" id={`${id}-date-format`}>
                  {#snippet children({ id })}
                    <Select {id} value={dates.dateFormat} onchange={(event) => dates.setDateFormat(event.currentTarget.value)}>
                      {#each dates.formats as format (format.value)}
                        <option value={format.value}>{format.label}</option>
                      {/each}
                    </Select>
                  {/snippet}
                </Field>
                <Field label="Currency" id={`${id}-currency`}>
                  {#snippet children({ id, describedBy })}
                    <Select
                      {id}
                      value={money.currency}
                      onchange={(event) => money.setCurrency(event.currentTarget.value)}
                      aria-describedby={describedBy}
                    >
                      {#each currencies as currency (currency)}
                        <option value={currency}>{currency} ({currencyNames.of(currency)})</option>
                      {/each}
                    </Select>
                  {/snippet}
                  {#snippet help()}
                    <span class="rate-note">
                      {#if money.date}
                        {money.unavailable ? "Saved rates" : "Rates"}: {dates.formatDate(money.date)}
                      {:else if money.pending}
                        Updating exchange rates...
                      {:else if money.currency === "USD" || money.currency === "EUR"}
                        Default estimate: €1 = ${defaultEuroRate}
                      {:else if money.unavailable}
                        Exchange rates unavailable
                      {:else}
                        Rates load with your collection
                      {/if}
                    </span>
                  {/snippet}
                </Field>
                <SegmentedControl
                  label="Interface"
                  options={densities}
                  value={preferences.density}
                  onselect={(density) => preferences.save({ density })}
                />
                <ToggleButton pressed={glass.enabled} onclick={() => glass.setEnabled(!glass.enabled)}>Glass effects</ToggleButton>
              </div>
              {#if inShowdown}<ShowdownSettings {onnavigate} />{/if}
              <div class={["offline-settings", { downloading }]} style:--progress={`${progress}%`}>
                <Field>
                  {#snippet children({ id: downloadId, describedBy })}
                    <Button
                      id={downloadId}
                      class="download-action"
                      aria-describedby={describedBy}
                      aria-disabled={downloadDisabled}
                      onclick={manageOfflineDownloads}
                    >
                      {downloadLabel}
                    </Button>
                    {#if canRemovePartial}
                      <Button
                        onclick={() => {
                          document.getElementById(downloadId)?.focus();
                          offlineSession.request("remove");
                        }}
                      >
                        Remove offline downloads
                      </Button>
                    {/if}
                  {/snippet}
                  {#snippet help()}
                    <span role="status">{downloadStatus}</span>
                    {#if offlineDownloads.state === "downloading" || offlineDownloads.state === "paused"}
                      <span
                        role="progressbar"
                        aria-label="Offline files saved"
                        aria-valuenow={offlineDownloads.completed}
                        aria-valuemax={offlineDownloads.total}
                      >
                        {offlineDownloads.completed} of {offlineDownloads.total} files
                      </span>
                    {/if}
                  {/snippet}
                </Field>
              </div>
              <div class="reset-settings">
                <Field>
                  {#snippet children({ describedBy })}
                    <Button variant="destructive" aria-describedby={describedBy} onclick={() => resetDialog.show()}>
                      Delete saved data…
                    </Button>
                  {/snippet}
                  {#snippet help()}Remove saved data with or without offline downloads.{/snippet}
                </Field>
              </div>
            {/if}
          </div>
        </div>
        <footer>
          <div class="status">
            <span class={["connection", !online && "offline"]}></span>{online ? "Online" : "Offline"}<span>Saved on this device</span>
          </div>
          <div class="toggle-space" aria-hidden="true"></div>
        </footer>
      </div>
    </dialog>
  </div>
</div>

<Modal
  bind:this={resetDialog}
  --modal-content-width="34rem"
  title="Delete saved data?"
  description="This permanently deletes your saved collections, settings, reference card draft, and Tracks of Death decks from this browser. You can also remove your offline downloads. Guidepost will reload with defaults. Export a backup from your collection first if you want to keep it."
  variant="destructive"
>
  {#snippet footer()}
    <div class="reset-actions full-width">
      <Button variant="destructive" onclick={() => resetDialog.close() && onreset(true)}>Delete data and downloads</Button>
      <Button variant="destructive" onclick={() => resetDialog.close() && onreset(false)}>Delete saved data only</Button>
      <Button autofocus onclick={() => resetDialog.close()}>Cancel</Button>
    </div>
  {/snippet}
</Modal>

<style>
  .reset-actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
    gap: 0.5rem;
  }
  .reset-actions :global(button) {
    padding-inline: 0.5rem;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }
  /* Keep the live region from adding a pixel of scroll below a full-height page. */
  .visually-hidden[role="status"] {
    inset-block-start: 0;
  }
  .clearance {
    block-size: calc(var(--size-floating-control) + var(--inset-floating-control) * 2 + env(safe-area-inset-bottom));
  }
  .launcher {
    z-index: 6;
    position: fixed;
    inset-block-end: max(0.5rem, env(safe-area-inset-bottom));
    inset-inline-end: max(0.5rem, env(safe-area-inset-right));
  }
  .scrim {
    visibility: hidden;
    z-index: 4;
    position: fixed;
    inset: 0;
    background: #00000080;
    opacity: 0;
    transition:
      opacity var(--duration-fast),
      visibility var(--duration-fast);

    &.is-open {
      visibility: visible;
      opacity: 1;
    }
  }
  @property --width-menu-end {
    syntax: "<length>";
    inherits: true;
    initial-value: 0px;
  }
  @property --toggle-padding-block {
    syntax: "<length>";
    inherits: true;
    initial-value: 0px;
  }
  @property --toggle-size {
    syntax: "<length>";
    inherits: true;
    initial-value: 0px;
  }
  .placement {
    container-type: size;
    z-index: 5;
    position: fixed;
    inset: anchor(--menu-trigger bottom) 0 0 anchor(--menu-trigger left);
    pointer-events: none;
  }
  .anchor {
    /* Capture the viewport space before this container follows the button's own bounds. */
    --width-menu-end: 100cqw;
    --toggle-padding-block: 100cqh;
    container-type: size;

    position: fixed;
    inset: anchor(--menu-trigger top) anchor(--menu-trigger right) anchor(--menu-trigger bottom) anchor(--menu-trigger left);
  }
  dialog {
    --space-menu: 0.75rem;
    /* Resolve the button size before the sheet establishes its own query container. */
    --toggle-size: 100cqw;
    --toggle-padding-inline: calc(var(--width-menu-end) - var(--toggle-size));

    position: absolute;
    inline-size: min(24rem, var(--viewport-width, 100vw));
    max-inline-size: none;
    max-block-size: calc(var(--viewport-height) - 1rem - env(safe-area-inset-top) - env(safe-area-inset-bottom));
    margin: 0;
    inset: auto calc(-1 * var(--toggle-padding-inline)) calc(-1 * var(--toggle-padding-block)) auto;
    padding: 0;
    overflow: visible;
    border: 0;
    background: transparent;
    color: var(--foreground);
    pointer-events: auto;
    transition: display var(--duration-fast);
    transition-behavior: allow-discrete;

    &[open] {
      display: flex;
    }
  }
  .sheet {
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: 0;
    max-block-size: inherit;
    overflow: clip;
    translate: 0 calc(100% + var(--inset-floating-control));
    border: var(--border-width) solid var(--grey-7);
    border-inline-end: 0;
    border-block-end: 0;
    border-start-start-radius: clamp(0px, calc((var(--viewport-width, 100vw) - 24rem) * 1e5), var(--radius-card));
    backdrop-filter: var(--filter-glass);
    background: var(--surface-glass);
    box-shadow:
      0 1rem 4rem #00000099,
      inset 0 1px #ffffff0a;
    opacity: 0;
    transition:
      opacity var(--duration-fast) var(--ease-standard),
      translate var(--duration-fast) var(--ease-standard);
  }
  dialog[open] .sheet {
    translate: 0 0;
    opacity: 1;
  }
  .sheet[data-dragging="true"] {
    transition: none;
  }
  @starting-style {
    dialog[open] .sheet {
      translate: 0 1rem;
      opacity: 0;
    }
  }
  .toggle-space {
    flex: none;
    inline-size: var(--toggle-size);
    block-size: var(--toggle-size);
  }
  header {
    flex: none;
    border-block-end: var(--border-width) solid var(--grey-7);
  }
  h2 {
    font-weight: var(--font-bold);
    font-size: var(--text-lg);
    font-family: var(--font-display);
  }
  .heading-label,
  .back {
    display: flex;
    align-items: center;
    inline-size: 100%;
    min-block-size: 2.75rem;
    padding: 0.5rem 1rem;
    gap: 0.75rem;
    text-align: start;
  }
  .body {
    min-block-size: 0;
    padding: var(--space-menu) 0 var(--space-menu) var(--space-menu);
    overflow: hidden auto;
    overscroll-behavior-y: contain;
  }
  .content {
    /* Keep the controls aligned to the sheet while letting the scrollbar use the end inset. */
    inline-size: min(100%, calc(100cqi - var(--space-menu) - var(--toggle-padding-inline)));
  }
  .preferences {
    display: grid;
    gap: 0.75rem;

    & > :global(button) {
      justify-self: start;
    }
  }
  .reset-settings,
  .offline-settings {
    display: grid;
    margin-block-start: 1rem;
    padding-block-start: 1rem;
    border-block-start: var(--border-width) solid var(--grey-7);

    & :global(.help) {
      text-align: center;
      text-wrap-style: balance;
    }
  }
  .offline-settings {
    --control-disabled-foreground: var(--muted-foreground);
    &.downloading :global(.download-action) {
      --button-background: linear-gradient(to right, var(--blue-7) var(--progress), var(--panel) var(--progress));
      --button-hover-background: var(--button-background);
      --button-hover-border: var(--control-selected-border);
    }
  }
  .rate-note {
    display: block;
    min-block-size: 1.25rem;
    line-height: var(--line-height-snug);
  }
  .brand {
    --brand-border: var(--grey-7);

    margin-block-end: var(--space-menu);
    overflow: hidden;
    border: var(--border-width) solid transparent;
    border-radius: var(--radius-control);
    background:
      radial-gradient(ellipse 85% 180% at 8% 50% in oklch, #ffb25140 0%, #fb823b33 24%, #d440301a 58%, transparent 100%) padding-box,
      linear-gradient(var(--background), var(--background)) padding-box,
      repeating-conic-gradient(
          from var(--menu-update-angle),
          color-mix(in oklch, var(--green-7) var(--menu-update-strength), var(--brand-border)) 0deg,
          color-mix(in oklch, var(--green-8) var(--menu-update-strength), var(--brand-border)) 45deg,
          color-mix(in oklch, var(--green-9) var(--menu-update-strength), var(--brand-border)) 90deg,
          color-mix(in oklch, var(--green-8) var(--menu-update-strength), var(--brand-border)) 135deg,
          color-mix(in oklch, var(--green-7) var(--menu-update-strength), var(--brand-border)) 180deg
        )
        border-box;

    &[aria-disabled="true"] {
      --menu-update-strength: 100%;

      animation: update-border-turn 2s linear infinite;
    }
    & .row-icon {
      color: var(--muted-foreground);
    }
    &.update-ready {
      --brand-border: var(--accent-blue);
    }
    &.update-ready .row-icon {
      color: var(--accent-blue);
    }
  }
  .logo {
    flex: none;
    inline-size: 3.5rem;
    block-size: 3.5rem;
    margin: -0.75rem -1rem;
    overflow: visible;
  }
  .refresh {
    display: grid;
    flex: none;
    place-items: center;
  }
  @property --menu-update-angle {
    syntax: "<angle>";
    inherits: false;
    initial-value: 0deg;
  }
  @property --menu-update-strength {
    syntax: "<percentage>";
    inherits: false;
    initial-value: 0%;
  }
  @keyframes update-border-turn {
    to {
      --menu-update-angle: 360deg;
    }
  }
  .copy {
    display: grid;
    flex: 1;
    min-inline-size: 0;

    & > :is(span, time) {
      color: var(--muted-foreground);
      font-size: var(--text-sm);
      line-height: var(--line-height-snug);
    }
  }
  strong {
    font-weight: var(--font-bold);
    font-size: var(--text-md);
  }
  .version {
    color: var(--muted-foreground);
    font-weight: var(--font-normal);
    font-size: var(--text-sm);
  }
  .content > :global(.menu-group) {
    margin-block-end: var(--space-menu);
    overflow: hidden;
    border: var(--border-width) solid var(--grey-7);
    border-radius: var(--radius-control);
    background: var(--panel);
  }
  .brand {
    display: flex;
    align-items: center;
    inline-size: 100%;
    min-block-size: 4rem;
    padding: calc(0.875rem - var(--border-width)) 0.875rem;
    gap: 0.75rem;
    text-align: start;
  }
  .row-icon {
    --size-icon: 1.5rem;
    flex: none;
    color: var(--accent);
  }
  :is([data-kind], .menu-group :global(.row[data-kind])) {
    --notice-color: var(--accent-blue);
  }
  :is([data-kind="error"], .menu-group :global(.row[data-kind="error"])) {
    --notice-color: var(--destructive);
  }
  :is([data-kind="success"], .menu-group :global(.row[data-kind="success"])) {
    --notice-color: var(--accent-green);
  }
  .bell {
    --accent: var(--notice-color, var(--accent-blue));
    display: flex;

    position: relative;
    flex: none;
  }
  .log-dot {
    position: absolute;
    inline-size: 0.875rem;
    block-size: 0.875rem;
    inset-block-start: -0.25rem;
    inset-inline-start: -0.25rem;
    border: 0.125rem solid var(--card);
    border-radius: 50%;
    background: var(--notice-color);
  }
  .activity-detail {
    display: flex;
    min-inline-size: 0;
    gap: 0.5rem;

    & time {
      flex: none;
      white-space: nowrap;
    }
  }
  .latest {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .count {
    margin-inline-start: 0.375rem;
    padding: 0.125rem 0.375rem;
    border-radius: 0.375rem;
    background: var(--notice-color, var(--card));
    font-variant-numeric: tabular-nums;
  }
  .navigation {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-menu);

    & > :global(:is(a, button)) {
      display: flex;
      align-items: center;
      justify-content: center;
      min-block-size: 3rem;
      padding: 0.5rem;
      gap: 0.5rem;
      font-size: var(--text-md);
    }
  }
  footer {
    display: flex;
    flex: none;
    align-items: center;
    padding: 0.5rem var(--toggle-padding-inline) var(--toggle-padding-block) 1rem;
    gap: 0.75rem;
    border-block-start: var(--border-width) solid var(--grey-7);
    background: var(--panel);
    color: var(--muted-foreground);
    font-size: var(--text-sm);
  }
  .status {
    display: grid;
    grid-template-columns: auto 1fr;
    flex: 1;
    align-items: center;
    gap: 0.25rem 0.375rem;

    & > span:last-child {
      grid-column: 1 / -1;
    }
  }
  .connection {
    inline-size: 0.375rem;
    block-size: 0.375rem;
    border-radius: 50%;
    background: var(--accent-green);

    &.offline {
      background: var(--muted-foreground);
    }
  }
  .empty {
    display: grid;
    justify-items: center;
    padding: 2rem 0.75rem;
    gap: 0.875rem;
    text-align: center;

    & p {
      max-inline-size: 28ch;
      color: var(--muted-foreground);
      font-size: var(--text-md);
      line-height: var(--line-height-snug);
    }
  }
  .empty-icon {
    --size-icon: 3rem;
    color: var(--muted-foreground);
  }
  h3 {
    font-weight: var(--font-bold);
  }
  .description {
    margin-block-end: 1rem;
    color: var(--muted-foreground);
    font-size: var(--text-sm);
  }
  .notice {
    display: flex;
    padding-block: 0.875rem;
    gap: 0.75rem;
    border-block-end: var(--border-width) solid var(--grey-7);

    & p {
      font-size: var(--text-md);
      line-height: var(--line-height-snug);
      overflow-wrap: anywhere;
    }
    & time {
      display: block;
      margin-block-start: 0.375rem;
      color: var(--muted-foreground);
      font-size: var(--text-sm);
    }
  }
  details {
    margin-block-start: 0.5rem;
    font-size: var(--text-sm);
  }
  summary {
    padding-block: 0.375rem;
    color: var(--accent);
    cursor: pointer;
  }
  ul {
    display: grid;
    margin-block-start: 0.375rem;
    padding-inline-start: 1.25rem;
    gap: 0.375rem;
    list-style: disc;
    overflow-wrap: anywhere;
  }
  .notice-icon {
    --size-icon: 1.25rem;
    flex: none;
    color: var(--notice-color);
  }
  .error {
    padding: 0.75rem;
    color: var(--red-3);
    font-size: var(--text-sm);
  }
  button:disabled {
    color: var(--control-disabled-foreground);
    cursor: default;
  }
  @media (hover: hover) {
    .back:hover:not(:disabled) {
      background: var(--control-hover-background);
    }
    .brand:hover:not([aria-disabled="true"]) {
      background-color: var(--control-hover-background);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .brand[aria-disabled="true"] {
      animation: none;
    }
    .sheet,
    dialog[open] .sheet {
      translate: none;
    }
  }
</style>
