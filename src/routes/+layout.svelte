<script lang="ts">
  import "@unocss/reset/tailwind-v4.css";
  import "../app.css";
  import { onMount } from "svelte";
  import { createHashNavigation, setHashNavigation } from "#lib/app/navigation/hash-route.svelte.ts";
  import { afterNavigate } from "$app/navigation";
  import { page } from "$app/state";
  import { Effect, Fiber } from "effect";
  import { resetSavedData } from "#lib/app/delete-data.ts";
  import { Collection, setCollection } from "#lib/kdm/collection/state/collection.svelte.ts";
  import { createActions, setActions } from "#lib/app/actions.ts";
  import { CollectionSession } from "#lib/kdm/collection/state/collection-session.ts";
  import { Notifications } from "#lib/app/notifications/notifications.ts";
  import { createUpdateSession } from "#lib/app/update-session.ts";
  import { SiteMenu, setSiteMenu } from "#lib/app/menu/site-menu.svelte.ts";
  import { DatePreferences, setDatePreferences } from "#lib/app/preferences/date-preferences.svelte.ts";
  import { GlassPreferences, setGlassPreferences } from "#lib/app/preferences/glass-preferences.svelte.ts";
  import { AppPreferences } from "#lib/app/preferences/preferences.svelte.ts";
  import { CurrencyPreferences, setCurrencyPreferences } from "#lib/app/currency/preferences.svelte.ts";
  import { NotificationLog, setNotificationLog } from "#lib/app/notifications/notification-log.svelte.ts";
  import { ShowdownDisplay, setShowdownDisplay } from "#lib/kdm/showdown/display.svelte.ts";
  import { HuntPreferences, setHuntPreferences } from "#lib/kdm/hunt/preferences.svelte.ts";
  import { CopyNumberEdits, setCopyNumberEdits } from "#lib/kdm/collection/state/copy-number-edits.svelte.ts";
  import SiteMenuPanel from "#lib/app/menu/SiteMenu.svelte";

  let { children } = $props();
  const collection = setCollection(new Collection(undefined, (keys) => hunts.enableOwnedExpansions(keys)));
  const session = new CollectionSession(collection);
  let deleting = false;
  let stopStorage: Effect.Effect<void> = Effect.void;
  const resetData = Effect.fn("App.resetData")(() =>
    resetSavedData({
      prepare: Effect.sync(() => {
        deleting = true;
        collection.setUser(undefined);
      }),
      stop: stopStorage,
      reload: Effect.sync(() => location.reload()),
    }),
  );
  const menu = setSiteMenu(new SiteMenu());
  const log = setNotificationLog(new NotificationLog());
  const preferences = new AppPreferences(log.record);
  setCurrencyPreferences(new CurrencyPreferences(preferences));
  setDatePreferences(new DatePreferences(preferences));
  const glass = setGlassPreferences(new GlassPreferences(preferences));
  const display = setShowdownDisplay(new ShowdownDisplay(log.record));
  const hunts = setHuntPreferences(new HuntPreferences(log.record, undefined, collection));
  const actions = setActions(createActions(Notifications.layerWith(log.record)));
  setHashNavigation(createHashNavigation(actions.run));
  setCopyNumberEdits(new CopyNumberEdits(collection, actions));
  const hasPendingWrites = () =>
    collection.hasPendingChanges || hunts.hasPendingChanges || preferences.hasPendingChanges || display.hasPendingChanges;
  const updates = createUpdateSession({
    available(available) {
      menu.updateAvailable = available;
      if (available) {
        log.record({ kind: "info", message: "A new version of Guidepost is ready.", timestamp: Date.now() }, { markUnread: false });
      }
    },
    canReload() {
      if (deleting) return false;
      collection.flushPendingEdits();
      return !hasPendingWrites();
    },
    reload: () => location.reload(),
  });

  function onbeforeunload(event: BeforeUnloadEvent) {
    if (deleting) return;
    if (!hasPendingWrites()) return;
    collection.flushPendingEdits();
    // IndexedDB work is asynchronous; allow the user to stay until all queued writes finish.
    event.preventDefault();
    event.returnValue = "";
  }

  function onvisibilitychange() {
    if (deleting) return;
    if (document.visibilityState === "hidden") collection.flushPendingEdits();
  }

  function onpagehide() {
    if (deleting) return;
    collection.flushPendingEdits();
  }

  afterNavigate(({ to }) => {
    navigator.serviceWorker?.controller?.postMessage({ type: "cache-page", path: to?.url.pathname });
  });

  // Database monitoring must follow loads and retries started anywhere in the app.
  $effect(() => {
    session.monitor(collection.canObserve);
  });

  // Shared CSS must update when either the system preference or the user's override changes.
  $effect(() => {
    document.documentElement.dataset.glass = String(glass.enabled);
    return () => delete document.documentElement.dataset.glass;
  });

  // Controls outside the showdown, including top-level dialogs, must follow changes to the saved density setting.
  $effect(() => {
    document.documentElement.dataset.density = display.settings.density;
    return () => delete document.documentElement.dataset.density;
  });

  onMount(() => {
    const stopGlass = glass.start();
    const preferenceSession = Effect.runFork(preferences.run());
    const huntSession = Effect.runFork(hunts.run());
    const showdownSession = actions.run(display.run());
    const active = actions.run(session.run("guest"), { success: false });
    const updateSession = actions.run(updates.run());
    stopStorage = Effect.all(
      [Fiber.interrupt(preferenceSession), Fiber.interrupt(active), Fiber.interrupt(huntSession), Fiber.interrupt(showdownSession)],
      { concurrency: "unbounded", discard: true },
    );
    return () => {
      stopGlass();
      Effect.runFork(stopStorage);
      Effect.runFork(Fiber.interrupt(updateSession));
    };
  });
</script>

<svelte:document {onvisibilitychange} />
<svelte:window {onbeforeunload} {onpagehide} />

<svelte:head>
  <title>Guidepost</title>
</svelte:head>

{@render children()}
{#if page.status < 400}
  <SiteMenuPanel onreset={resetData} onupdate={updates.update} />
{/if}
