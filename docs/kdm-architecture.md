# Local-first KDM architecture

See [Using Guidepost](using-guidepost.md) for user workflows and the [campaign proposal](kdm-campaign-design.md) for planned campaigns and sync.

## Collection scope and existing behavior

The guest collection saves ownership, wishes, missing overrides, and copy numbers offline. Copy numbers are integers from 0 to 9999 regardless of run size. Entries use compound item and edition keys. See the [catalog guide](kdm-catalog.md) for identity rules.

The root layout provides one collection per app instance. [OptimisticStore](../src/lib/kdm/collection/state/optimistic-store.ts) applies field patches immediately and queues persistence. It keeps confirmed state plus pending patches, so removing a failed patch preserves newer edits. Batch related changes with `saveMany()`. The queue provides no durable undo.

[DexieStore](../src/lib/kdm/collection/state/dexie-store.ts) implements [CollectionStore](../src/lib/kdm/collection/state/collection-store.ts). Loads are read-only and use the `ownerId` index. Saves write changed rows by primary key and remove omitted entries. Revision checks, row changes, and metadata updates share one transaction. The metadata record version is independent of the database version.

The store monitors metadata with `liveQuery`. [CollectionSession](../src/lib/kdm/collection/state/collection-session.ts) owns startup and monitoring in one Effect scope. Stale revisions block edits and offer explicit refresh while preserving the visible snapshot. Observations never advance the expected write revision or report local saves as stale. Normal refresh keeps healthy monitoring active, and a successful retry restarts failed monitoring. Recoverable observer failures trigger bounded resubscription and a revision check. Malformed records and database invalidation bypass retries. Unrecovered failures block edits until recovery, and superseded work cannot publish state or notifications for another owner.

### Catalog loading and transfers

Quick Start uses [generated core edition IDs and labels](../src/lib/gen/core-editions.json). The collection route prerenders a loading shell and preloads the full catalog on the first visit. [CatalogSession](../src/lib/kdm/collection/catalog-session.svelte.ts) validates a cancellable browser request, exposes its own retry state, and reuses the loaded catalog in the existing collection. Replacing the catalog preserves ownership and pending writes. The service worker caches collection HTML and the catalog after a visit.

Validated JSON backups replace the snapshot through the optimistic queue. Exports wait for preceding writes and copy confirmed data.

[Spreadsheet transfers](../src/lib/kdm/collection/workbook/file.ts) load on demand in the browser. Import and export share the [sheet layout](../src/lib/kdm/collection/workbook/template-layout.ts). The [import planner](../src/lib/kdm/collection/workbook/template-import.ts) matches product rows, requests explicit release choices for ambiguous matches, and builds a review patch against current ownership. Apply the reviewed patch in one session-guarded batch. Each source row is atomic. A missing target or a conflict with an earlier row skips the entire later row.

Guidepost exports preserve edition IDs and component state for reimport. Reimporting an unchanged sheet preserves acquisitions. Unchecking a supplied model records a missing override, and checking it again clears the override without adding standalone ownership. Closing the drawer retains the review, unmounting interrupts work, and owner changes invalidate previews and downloads. See [workbook mapping](kdm-catalog.md#workbook-mapping) for row-sharing rules.

## Shared database lifecycle

The root layout owns one lazy [DatabaseSession](../src/lib/app/database/session.ts) per tab. Provide one scoped `DatabaseService` layer around the collection and preference workers for their shared lifetime. Route adapters borrow the same session through [Svelte context](../src/lib/app/database/context.ts). Dexie loads only in the browser. Concurrent opens share one attempt, and failed opens allow a retry.

The [version 1 schema](../src/lib/app/database/schema.ts) contains `entries`, `metadata`, `preferences`, `referenceCardDrafts`, and `huntDecks`. Adapters validate records and own transactions and feature errors. Use `session.run` for operations and `session.open` for the scoped collection monitor. Waiting operations can be interrupted before they start. The session waits for started operations to settle.

First open reads or creates a database UUID in a transaction at `preferences["guidepost:database-id"]`. Reconnection requires the same version and UUID and skips identity creation and [startup recovery](../src/lib/app/database/recovery.ts). Deletion, replacement, or upgrade invalidates the session. Adapters preserve invalidation as a reload requirement. Temporary startup recovery clears development versions 2 and 3 and incompatible version 1 schemas. Unknown versions or failed inspection stop startup without deleting data. Remove that check before shipping a new schema version.

Collection, existing drafts, and Tracks writes check [expected revisions](../src/lib/app/database/revision.ts) in their write transactions. Collection requires existing metadata. Tracks treats a missing record as revision zero and returns its committed snapshot. Preferences merge fields instead.

Route writers register child scopes that flush queued edits on route exit or app shutdown. Reset and teardown interrupt the shared storage workers. The session finalizer closes writer scopes, stops new observers, and drains outstanding opens and operations. It rechecks for writes submitted by flushing writers until the pending set is empty, then closes the connection. Concurrent reset and teardown wait for the same cleanup.

Explicit reset waits for cleanup, deletes only the `guidepost` database, and reloads after deletion succeeds. If another tab blocks deletion, prompt the user to close it and keep waiting on the same request. The [pending-write coordinator](../src/lib/app/pending-writes.ts) flushes registered edits before update activation or unload and guards against queued and active writes, including those that outlive their route.

Use the [Effect conventions](effect-conventions.md) for action execution and reporting. Keep reactive state with the feature. Pass feature-owned tagged failures through the [action runner](../src/lib/app/actions.ts) to reporting. Recoverable storage loads and monitor failures offer retry. A failed storage-module download requires a reload.

## Collection browsing

[CollectionBrowsing](../src/lib/kdm/collection/collection-browsing.svelte.ts) owns filters, selection, rendering batches, and restoration from the synchronized hash. [CollectionCards](../src/lib/kdm/collection/collection-cards.svelte.ts) owns collapse, viewport observation, deferred rendering, and scroll anchoring. The route creates one hash controller. The catalog screen handles focus and gestures, and the collection owns commands.

## App and route settings

[PreferenceSession](../src/lib/app/preferences/preference-session.svelte.ts) gives app, hunt, and showdown preferences getter-only state, immediate edits, startup buffering, and sequential writes. The [preference lifecycle](../src/lib/app/preferences/preference-lifecycle.ts) starts each session once in its own fiber and includes their queued writes in the app's unload guard.

`ready` means initialization finished, including a failed load. Failed saves retain choices in memory and surface in the notification log without automatic retries. `saveError` clears only after every failed field is explicitly saved successfully. The [shared preference adapter](../src/lib/app/preferences/dexie-store.ts) patches fields transactionally, preserving unknown fields and other tabs' unrelated edits. Loads are read-only and preferences have no live cross-tab subscriptions. Each [record definition](../src/lib/app/preferences/record.ts) defaults absent known fields and rejects malformed present values.

Catalog calendar dates stay in UTC. Timestamps use local time.

**Visual quality** is saved with the app preferences. **High** keeps all lantern layers and both trail slots. **Low** simplifies the lantern, limits the map to one moving trail and turns off glass by default.

In **Auto**, the homepage times terrain generation and briefly samples frame intervals. [VisualEffects](../src/lib/app/visual-effects.svelte.ts) can turn off glass, simplify the lantern and limit the map to one trail. Switching back to **Auto** reuses the tab's result or runs the check if it hasn't finished. The result stays in memory if session storage is unavailable.

An explicit glass preference takes priority. When it is `null`, glass follows the system unless the quality setting disables it. Changing **Glass effects** bypasses that reduction for the rest of the tab session, including after a reload. Only a user choice matching the system clears a saved override.

[Currency preferences](../src/lib/app/currency/preferences.svelte.ts) wait for the saved currency and initial rate-cache read before displaying totals. Usable rates remain visible during revalidation. The exchange-rate adapter validates responses and caches snapshots for 24 hours from fetch time, independent of the published rate date. The service worker preserves the cache across updates. The built-in EUR/USD estimate never receives a fetch timestamp or suppresses a refresh. See [collection settings](using-guidepost.md#collection) for supported currencies and display behavior.

## Hunt Events and Tracks of Death

[Hunt Events](../src/lib/kdm/hunt/) and [Tracks of Death](../src/lib/kdm/tracks/) share artwork, expansion preferences, and card interactions in [hunt-cards](../src/lib/kdm/hunt-cards/). Tracks owns deck rules, settlement state, and sheet export.

Add options in [expansions.ts](../src/lib/kdm/hunt-cards/expansions.ts), with a saved key, catalog item and editions, and artwork. In [Tracks packs](../src/lib/kdm/tracks/data/packs.json), list required catalog IDs in `items` and use `label` when the option name differs from the product. Generated names come from the catalog.

A missing or null preference follows recorded ownership. User choices save boolean overrides. A confirmed collection edit that newly records ownership can set a null preference to true without replacing any existing boolean, including other tabs' edits. Loading or restoring collection data supplies only the ownership default.

For a promo option on an existing Tracks card, set `packVariant` to its card ID and option name. Tracks keeps the base card's requirements and outcomes and appends the expansion's `suffix` before `.png`.

## Reference card editor

The [editor](../src/lib/kdm/edit/) separates card models, canvas rendering, file exports, share links, and draft state. The preview controller owns the canvas and invalidates its PNG cache on repaint.

### Artwork and share codes

The [share codec](../src/lib/kdm/edit/share/options.ts) assigns compact artwork codes by position within its background, ribbon, and armor banner tables. Each has 64 slots, including entries with shortcuts. Later entries use a name-based code. Drafts and editable JSON store artwork names.

#### Adding EOD2 artwork

Add the background and ribbon to EOD2 and repack `recipe-crests.png` and `template-layers.png` in picker order. Keep the portrait after the last main ribbon. Check the effect of changing positions on share links. Verify tiles, draft restoration, JSON import, and preview parity with the exported PNG, then [optimize the PNGs](development.md#image-assets).

### Reference card draft

The [editor store](../src/lib/kdm/edit/state/editor-store.svelte.ts) coalesces edits, serializes saves, and flushes on route exit. The [draft adapter](../src/lib/kdm/edit/state/dexie-store.ts) uses the single `current` key. The saved [card snapshot](../src/lib/kdm/edit/model/snapshot.ts) carries fields, template metadata, and source image with its placement. It also backs [editable JSON](../src/lib/kdm/edit/files/editable-card.ts), which encodes image bytes in base64. Image decoding is separate from field restoration and preserves the source for retry.

Opening a share link leaves the local draft intact. The first shared-card edit explicitly replaces it with `put()`. A new local draft uses `add()`, and subsequent saves check the revision. Failed loads pause autosave without touching the record. An unreadable draft can be reset only after the user confirms and the adapter verifies the rejected record still matches inside the delete transaction. A competing revision blocks autosave, and database invalidation preserves unsaved fields for export before reload. The unload guard stays active during writes and while the card differs from the confirmed draft or starter.

## Product ownership and content coverage

Choose the command by the control's purpose. Each takes a stable collection entry key.

| Intent                                     | Collection command                 |
| ------------------------------------------ | ---------------------------------- |
| Toggle recorded ownership                  | `toggleOwned(key, owned?)`         |
| Change presence of a covered edition       | `toggleIncludedOwned(key, owned?)` |
| Explicitly record or remove an acquisition | `setOwned(key, owned)`             |

Card controls and filters read coverage. Ownership counts and value use recorded acquisitions. See the [glossary](../GLOSSARY.md#collection) for the coverage rules. The [ownership planner](../src/lib/kdm/collection/state/ownership.ts) runs against the current optimistic snapshot and checks the full batch before marking still-covered removals as missing. Acquisitions take precedence over a coverage restoration for the same edition.

Checking a product clears its wish and missing override and restores its exact included descendants. Checking a bundle or named set also records those descendants as owned and clears their wishes. Unchecking a product clears exact descendant ownership, preserving wishes and copy numbers. A descendant still covered by another source gets a missing override. Rechecking the parent clears these overrides. Unchecking an included row clears its ownership and records a missing override only if another source still covers it. Checking it restores coverage or records ownership if needed, including for exact editions supplied by a bundle or named set.

Digital Dwelling Key and Core Sim share the acquisition key `core / sim` in storage, backups, and sheet imports. Illusionist and Master Dwelling keys supply Core Sim coverage without replacing an independently recorded acquisition.

Collection value excludes included-only components and the exact descendants of priced bundles and named sets. If the parent has no price, recorded descendants can contribute. Bundle savings count uncovered listed contents, deduplicate shared contents and descendants of listed boxes, and require available standalone prices. An edition can use its own price or its reviewed `priceFrom` reference on the same item. Price references apply only to bundle comparisons.

Saved entries omit false defaults and absent copy numbers, deleting empty rows. Patches retain false values to clear fields. Loads never rewrite snapshots.
