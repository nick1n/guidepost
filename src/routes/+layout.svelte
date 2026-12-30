<script lang="ts">
  import "@unocss/reset/tailwind-v4.css";
  import "../app.css";
  import { onMount } from "svelte";
  import { createHashNavigation, setHashNavigation } from "#lib/app/navigation/hash-route.svelte.ts";
  import { afterNavigate } from "$app/navigation";
  import { page } from "$app/state";
  import { Effect, Fiber } from "effect";
  import Button from "#lib/components/ui/Button.svelte";
  import { resetSavedData, ResetError } from "#lib/app/database/reset.ts";
  import { removeOfflineDownloads } from "#lib/app/offline-downloads.ts";
  import { Collection, setCollection } from "#lib/kdm/collection/state/collection.svelte.ts";
  import { createActions, reportAction, setActions } from "#lib/app/actions.ts";
  import { DatabaseService, DatabaseSession } from "#lib/app/database/session.ts";
  import { setDatabaseSession } from "#lib/app/database/context.ts";
  import { createPendingWrites, setPendingWrites } from "#lib/app/pending-writes.ts";
  import { draftSession } from "#lib/kdm/edit/state/draft-session.ts";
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
  const session = new CollectionSession(collection, collectionStore);
  let reset = $state.raw<"deleting" | "blocked" | ResetError>();
  let stopStorage: Effect.Effect<void> = Effect.void;

  let deleteDownloads = false;
  function resetData(includeDownloads: boolean) {
    if (reset === "deleting" || reset === "blocked") return;
    deleteDownloads = includeDownloads;
    reset = "deleting";
    const cleanup = includeDownloads
      ? removeOfflineDownloads().pipe(
          Effect.mapError(
            (cause) => new ResetError({ message: "Could not remove offline downloads. Your saved data is still here.", cause }),
          ),
        )
      : Effect.void;
    actions.run(
      cleanup.pipe(
        Effect.andThen(
          resetSavedData({
            prepare: Effect.sync(() => collection.setUser(undefined)),
            stop: stopStorage,
            reload: Effect.sync(() => {
              appPreferences.effects.clearSession();
              location.reload();
            }),
            onBlocked: () => (reset = "blocked"),
          }),
        ),
        Effect.tapError((error) => Effect.sync(() => (reset = error))),
      ),
    );
  }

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
  const pendingWrites = setPendingWrites(
    createPendingWrites(
      collection,
      preferences,
      draftSession(database),
      {
        get hasPendingChanges() {
          return tracks.busy;
        },
      },
      {
        get hasPendingChanges() {
          return database.hasPendingWrites;
        },
      },
    ),
  );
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
    canReload: () => !reset && pendingWrites.canReload(),
    reload: () => location.reload(),
  });

  function onbeforeunload(event: BeforeUnloadEvent) {
    if (reset || pendingWrites.canReload()) return;
    // IndexedDB work is asynchronous; allow the user to stay until all queued writes finish.
    event.preventDefault();
    event.returnValue = "";
  }

  function onvisibilitychange() {
    if (reset) return;
    if (document.visibilityState === "hidden") pendingWrites.flush();
  }

  function onpagehide() {
    if (reset) return;
    pendingWrites.flush();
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
      Effect.all([reportAction(preferences.run()), reportAction(session.run("guest"))], {
        concurrency: "unbounded",
        discard: true,
      }).pipe(Effect.provide(DatabaseService.layer(database))),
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

{#if reset}
  <main class="reset">
    {#if typeof reset === "string"}
      <p role="status">{reset === "blocked" ? "Close other Guidepost tabs to finish deleting saved data." : "Deleting saved data…"}</p>
    {:else}
      <h1>Reset interrupted</h1>
      <p role="alert">{reset.message}</p>
      <Button variant="destructive" onclick={() => resetData(deleteDownloads)}>Retry reset</Button>
      <Button onclick={() => location.reload()}>Reload Guidepost</Button>
    {/if}
  </main>
{:else}
  {@render children()}
  {#if page.status < 400}
    <SiteMenuPanel onreset={resetData} onupdate={updates.update} />
  {/if}
{/if}

<style>
  .reset {
    display: grid;
    align-content: center;
    max-inline-size: 26rem;
    min-block-size: 100svh;
    margin-inline: auto;
    padding: 1rem;
    gap: 1rem;
    text-align: center;
    text-wrap: balance;

    h1 {
      font-weight: var(--font-bold);
      font-size: 2rem;
    }
  }
</style>
