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
  import { createActions, reportAction, setActions } from "#lib/app/actions.ts";
  import { DatabaseSession, setDatabaseSession } from "#lib/app/database-session.ts";
  import { CollectionSession, collectionStore } from "#lib/kdm/collection/state/collection-session.ts";
  import { Notifications } from "#lib/app/notifications/notifications.ts";
  import { createUpdateSession } from "#lib/app/update-session.ts";
  import { SiteMenu, setSiteMenu } from "#lib/app/menu/site-menu.svelte.ts";
  import { provideAppPreferences } from "#lib/app/preferences/provide-app-preferences.svelte.ts";
  import { createPreferenceLifecycle } from "#lib/app/preferences/preference-lifecycle.ts";
  import { NotificationLog, setNotificationLog } from "#lib/app/notifications/notification-log.svelte.ts";
  import { ShowdownDisplay, setShowdownDisplay } from "#lib/kdm/showdown/display.svelte.ts";
  import { HuntPreferences, setHuntPreferences } from "#lib/kdm/hunt-cards/preferences.svelte.ts";
  import { TracksGame, setTracksGame } from "#lib/kdm/tracks/game.svelte.ts";
  import { CopyNumberEdits, setCopyNumberEdits } from "#lib/kdm/collection/state/copy-number-edits.svelte.ts";
  import SiteMenuPanel from "#lib/app/menu/SiteMenu.svelte";

  let { children } = $props();
  const collection = setCollection(new Collection(undefined, (keys) => hunts.enableOwnedExpansions(keys)));
  const database = setDatabaseSession(new DatabaseSession());
  const session = new CollectionSession(collection, collectionStore(database));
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
  const appPreferences = provideAppPreferences(log.record);
  const display = setShowdownDisplay(new ShowdownDisplay(log.record));
  const hunts = setHuntPreferences(new HuntPreferences(log.record, undefined, collection));
  const preferences = createPreferenceLifecycle(appPreferences, hunts, display);
  const actions = setActions(createActions(Notifications.layerWith(log.record)));
  setHashNavigation(createHashNavigation(actions.run));
  const tracks = setTracksGame(new TracksGame(database));
  setCopyNumberEdits(new CopyNumberEdits(collection, actions));
  const hasPendingWrites = () => collection.hasPendingChanges || preferences.hasPendingChanges || tracks.busy;
  const updates = createUpdateSession({
    checking(checking) {
      menu.checkingForUpdates = checking;
    },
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

  onMount(() => {
    const storage = actions.run(
      Effect.all([reportAction(preferences.run(database)), reportAction(session.run("guest"))], {
        concurrency: "unbounded",
        discard: true,
      }).pipe(Effect.ensuring(database.finalize)),
    );
    const updateSession = actions.run(updates.run());
    stopStorage = Fiber.interrupt(storage);
    return () => {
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
