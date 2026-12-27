# Local-first KDM architecture

See the [campaign proposal](kdm-campaign-design.md) for campaign and sync plans.

## Collection scope and existing behavior

The guest collection saves ownership, wishes, missing overrides, and copy numbers offline. Copy numbers are integers from 0 to 9999 regardless of run size. Entries use compound item and edition keys. See the [catalog guide](kdm-catalog.md) for identity rules.

```text
Collection -> OptimisticStore -> DexieStore (CollectionStore)
```

[OptimisticStore](../src/lib/kdm/collection/state/optimistic-store.ts) applies field patches immediately and serializes persistence.
[DexieStore](../src/lib/kdm/collection/state/dexie-store.ts) implements [CollectionStore](../src/lib/kdm/collection/state/collection-store.ts), saving complete owner snapshots
by writing changed rows and removing omitted entries. Revision checks, row changes, and metadata updates share one IndexedDB transaction.
The optimistic store keeps confirmed state plus pending field patches. Failed patches are removed without overwriting newer edits. Only persistence waits in the queue; batch related changes in one `saveMany()` transaction.

Warm loads are read-only; the `ownerId` index serves reads and entry primary keys serve writes.

[Database](../src/lib/app/database/schema.ts) defines the `guidepost` database. Its version 1 schema includes `entries`, `metadata`, `preferences`, `referenceCardDrafts`, and `huntDecks`.
During development, [startup recovery](../src/lib/app/database/recovery.ts) resets known development versions 2 and 3 and incompatible version 1 schemas. Unknown versions and inspection failures stop startup without deleting data. Remove this temporary check before shipping another schema version. Adapters validate individual records.
Manual reset targets only the `guidepost` database. If another tab blocks Dexie deletion, keep waiting on the same request and prompt the user to close that tab. Reload only after deletion succeeds.
The root layout owns one lazy [DatabaseSession](../src/lib/app/database/session.ts) per app instance. Collection, preferences, Tracks, and draft adapters borrow the same connection. Concurrent opens share one attempt. A failed open allows a later retry.
The layout provides one scoped `DatabaseService` layer around the collection and preference workers. [Svelte context](../src/lib/app/database/context.ts) shares the same session with route components. Never build the layer per operation.
On first open, a transaction reads or creates a shared UUID at the reserved `guidepost:database-id` key in `preferences`. This identifies the database independently of owner revisions. After a disconnect, the session reconnects only if the version and UUID still match. A cross-tab deletion, replacement or upgrade requires reload. Reconnection never initializes an identity or runs startup recovery. Adapters preserve [database invalidation](../src/lib/app/database/errors.ts) as a reload requirement. Retrying an operation in that session cannot succeed.
The layout runs collection and preference workers together. Reset and teardown interrupt this task. Each editor registers a child scope that flushes its queue on route exit or app shutdown. The shared Effect finalizer closes writer scopes, stops new observers and drains outstanding opens and operations together. It rechecks for queued writes before closing the connection. Reset waits for cleanup before deleting saved data.
Feature adapters use `session.run` for reads and writes. They own transactions and map failures to their own errors. Interruption while waiting for the connection skips the operation. Once an operation starts, the session waits for its promise to settle before closing. The collection monitor uses `session.open` directly because its subscription has its own scope. Separate tabs have separate sessions. Collection, existing draft and Tracks updates call [assertRevision](../src/lib/app/database/revision.ts) inside the transaction that replaces the record. Collection requires existing metadata. Tracks uses a single read for loads and treats a missing record as revision zero on save. Its adapter advances the revision and returns the committed snapshot to the game. Preferences merge field patches instead.

Dexie loads after the browser mounts the app. A metadata `liveQuery` subscription reports stale snapshots through the store interface.
`Collection` blocks edits and offers an explicit refresh without replacing its current state. Observations never authorize writing
against a newer revision, and local saves must not report themselves as stale. `CollectionSession` owns startup and monitoring in one Effect scope, stopping subscriptions on teardown. Transactional revision checks also reject competing writes before a notification arrives.

After a dropped connection, monitoring makes bounded attempts to resubscribe and checks the current revision against the held snapshot. Invalidation and malformed records bypass retries. Unrecovered observer failures block editing without discarding the current snapshot. The layout forwards collection readiness to the session,
which restarts monitoring after retry and keeps the subscription active during normal refreshes. Superseded command results and failures are interrupted before they reach notifications
or another owner's collection.

The root layout provides one `Collection` per app instance through Svelte context. It owns commands, derived totals and coverage,
load/save errors, and pending-write status. Ownership commands record acquisitions; included content coverage is derived. Collection value sums the
catalog prices of recorded acquisitions, excluding included-only components. A priced bundle or named set also excludes its exact included editions,
including nested contents, from the sum. The snapshot stores one ownership flag per edition, so the total treats matching ownership records as part of
the bundle or set. If the parent has no catalog price, recorded contents can contribute their own prices.

The Digital Dwelling Key and Core Sim are two views of one acquisition. Collection storage and JSON backups use
`core / sim` for both cards. Imports from KDM Collection Sheets recognize
the Dwelling Key row as the same acquisition. The Illusionist and Master Dwelling keys supply Core Sim coverage through their inclusions.

The root initializes an empty catalog. Quick Start imports playable core IDs and labels from [core-editions.json](../src/lib/gen/core-editions.json), in catalog order without Resin. Load the full catalog only through the collection route, preserving ownership and pending saves.
Helpers receive catalog data explicitly. Collection links disable hover data preloading; the service worker caches catalog and collection
HTML after a visit.

The collection route prerenders a header and loading shell, with no catalog cards or serialized catalog response.
[CatalogSession](../src/lib/kdm/collection/catalog-session.svelte.ts) loads and validates the catalog with a cancellable browser request,
inline retry, and reuse of the catalog in `Collection`. A collection-only fetch preload starts the first download early and is omitted on revisits.
Read-only pending, failed, and error getters expose one private state, separate from saved-collection loading and errors.

The app's [action runner](../src/lib/app/actions.ts) is provided through Svelte context and runs collection commands, navigation, and settings resets.
It reports notifications through injected Effect logging and accepts feature-owned tagged errors without importing their implementations.
Run startup actions with `{ success: false }` to suppress save announcements. Keep reactive state out of the action runner and preserve feature-owned errors until reporting.
Collection success messages stay in [messages.ts](../src/lib/kdm/collection/messages.ts).

The [Effect conventions](effect-conventions.md) define how the runner handles causes. Expected failures display their typed messages, and defects display a generic message. The UI offers retry for database load or monitoring failures. A failed storage-module download requires a page reload before an adapter can initialize.

Validated JSON backups replace the snapshot through the optimistic queue. Exports wait for preceding writes and copy confirmed data.
Spreadsheet imports validate normalized rows against the product-only map, require explicit selections for ambiguous releases, and
merge provided fields in one save.

[Spreadsheet transfers](../src/lib/kdm/collection/workbook/file.ts) load on demand and run in the browser.
Import and export share the [sheet layout](../src/lib/kdm/collection/workbook/template-layout.ts) for product rows and editable columns.
The XLSX reader resolves row identities and reads cell edits. The [template import planner](../src/lib/kdm/collection/workbook/template-import.ts)
turns those edits into edition changes and choices. The collection validates and resolves the selected rows once, derives the review patch from
current ownership, and saves the reviewed patch in one session-guarded batch.
Guidepost exports retain edition IDs and collection state for reimport. The review lists cell corrections and skipped products by source location.
Each source row is applied as a unit. If a target is missing or a value conflicts with an earlier row, the entire later row is skipped.
Original spreadsheet imports ignore unchecked cells, blanks, and copy-number placeholders.
Closing the drawer preserves work; unmounting interrupts it, and owner changes invalidate previews and downloads.

Exports preserve the three source tabs and add a KDM Simulator tab generated from Simulator editions and access keys.
The product projection owns eligibility, release grouping, and classification.
Shared model rows retain separate edition states and whether the included model was supplied. Unchanged imports preserve acquisitions;
unchecking a supplied model records a missing-component override, and checking it again clears that override without creating standalone ownership.
See [workbook mapping](kdm-catalog.md#workbook-mapping) for row-sharing rules.

Metadata schema version 1 validates records independently of Dexie's database version.
The collection queue has no durable undo.

Reusable dialogs use callbacks and close immediately on confirmation. They own focus, dismissal, and closing-animation guards; parents own persistence. Quick Start navigates independently of its ownership save, even on failure.

## Collection browsing

[CollectionBrowsing](../src/lib/kdm/collection/collection-browsing.svelte.ts) owns catalog category, search, tags, ownership filters,
item selection, per-category batches, retained card results, and URL restoration. It initializes panels from the synchronized hash,
so direct links render the requested view first. Item links resolve stable IDs within their category; unknown IDs show an empty state.
Browsing controls exit item mode; ownership and edition controls preserve it.
[CollectionCards](../src/lib/kdm/collection/collection-cards.svelte.ts) owns collapse, deferred rendering, viewport observation,
and held-card scroll anchoring. The collection page creates and synchronizes one hash route, passing it to the
[catalog screen](../src/lib/kdm/collection/ui/Catalog.svelte) for browsing transitions. The screen owns focus, gestures,
and card disposal; `Collection` owns collection commands.

## App and route settings

The root layout provides app-scoped Svelte contexts and owns browser startup, pending-write unload guards, and teardown.
[The app preferences provider](../src/lib/app/preferences/provide-app-preferences.svelte.ts) connects date, currency, glass, and interface density to one
`AppPreferences` instance. It manages the glass media-query listener and applies the effective glass and density settings to the document.
[The shared preference lifecycle](../src/lib/app/preferences/preference-lifecycle.ts) starts each registered session in its own fiber,
checks for pending writes across sessions, and waits for their cleanup when the layout stops it for teardown or reset.
App modules live under `src/lib/app/preferences/`, `menu/`, and `notifications/`; feature settings stay with their feature.

[AppPreferences](../src/lib/app/preferences/preferences.svelte.ts), [HuntPreferences](../src/lib/kdm/hunt-cards/preferences.svelte.ts),
and [ShowdownDisplay](../src/lib/kdm/showdown/display.svelte.ts) expose getter-only values and explicit commands.
They extend [PreferenceSession](../src/lib/app/preferences/preference-session.svelte.ts)
for immediate in-memory edits, startup buffering, sequential writes, and storage cleanup. Each session starts once. The preference lifecycle gets the shared session from `DatabaseService` at startup. Constructing a preference model requires no Svelte context.

`ready` means initialization finished, even after a load failure. `loadError` and `saveError` expose failures, also recorded in the
notification log. Failed writes retain choices in memory without automatic retry. `saveError` clears only after every failed field
is explicitly saved successfully; unrelated writes cannot clear it. `hasPendingChanges` counts queued or active writes.
A storage-module startup failure requires a reload.

The adapters use [Database](../src/lib/app/database/schema.ts), with `app`, `hunt`, and `showdown` records in the shared `guidepost` database's
`preferences` table. Loads are read-only; transactional patches preserve other tabs'
unrelated fields. There are no live cross-tab subscriptions or localStorage migrations.

Each feature defines its preference record with a key, schema, defaults, and error mapping.
The shared [record definition](../src/lib/app/preferences/record.ts) derives a decoder that accepts plain records, defaults absent known
fields, and rejects malformed present values, including `undefined`.
The session loads the shared [preference adapter](../src/lib/app/preferences/dexie-store.ts) in the browser. The adapter borrows the app's database and owns loading and transactional patches.
Saves preserve unknown fields.

[DatePreferences](../src/lib/app/preferences/date-preferences.svelte.ts) defaults to ISO formatting and caches formatters.
Catalog calendar dates stay in UTC; timestamps use local time. [GlassPreferences](../src/lib/app/preferences/glass-preferences.svelte.ts)
follows the system when its override is `null`. Only user interaction can clear an override that matches the system.

[NotificationLog](../src/lib/app/notifications/notification-log.svelte.ts) retains the newest 100 notices for the session.
[ShowdownDisplay](../src/lib/kdm/showdown/display.svelte.ts) saves snap, lightness, and the Zachary color toggle across themes
and reloads. It releases route-owned summaries and alignment callbacks on unmount.

[CurrencyPreferences](../src/lib/app/currency/preferences.svelte.ts) reads the app's saved totals currency, defaulting to USD.
The selector and stored preference schema support six currencies.
The total stays pending until the saved preference and initial rate-cache read resolve, so startup cannot display USD before a
saved currency. Usable cached rates display during revalidation; missing rates wait for the request before falling back.
Collection totals convert from their listed USD/EUR amounts through ECB rates supplied by Frankfurter; product prices keep their
listed currency. The collection owns cancellable rate requests on mount, focus, visibility, and reconnect. Exchange-rate failures
preserve the last snapshot. Before any download, a built-in EUR/USD estimate of EUR 1 = USD 1.13 allows offline conversion in either
direction. This fallback never receives a fetch timestamp or suppresses a network refresh. Other currencies need saved rates,
otherwise totals list the original currency amounts separately. The currency setting shows the rate date or identifies the default estimate.

The exchange-rate adapter validates network and cached responses and stores the snapshot with its successful fetch time in
`guidepost-exchange-rates-v1` Cache Storage. Freshness lasts 24 hours regardless of the rates' published date. Cache failures leave
rates usable in memory. The service worker preserves this cache across app updates, and the adapter works before worker activation.
No scheduled background refresh is used.

## Hunt Events and Tracks of Death

[Hunt Events](../src/lib/kdm/hunt/) owns the dice picker, event links, and reader.
[Tracks of Death](../src/lib/kdm/tracks/) owns deck rules, settlement state, and sheet export.
Each feature keeps its components in `ui/`. Both use [hunt-cards](../src/lib/kdm/hunt-cards/) for artwork,
expansion preferences, and card interactions. Hunt settings use the [Tracks card index](../src/lib/kdm/tracks/cards.ts)
for promo titles and replacement details.

Add Hunt expansion options in [expansions.ts](../src/lib/kdm/hunt-cards/expansions.ts). Each entry defines the saved preference key,
checkbox, catalog item, owned editions, and card artwork. Hunt and Tracks settings use [generated names](../src/lib/gen/hunt-names.json) from the catalog. In [Tracks packs](../src/lib/kdm/tracks/data/packs.json), list all required catalog IDs in `items`. Use `label` for a gameplay option with a different name from its parent product. A missing or null preference follows recorded ownership.
Checking or unchecking an option saves a boolean override. A confirmed collection edit that newly records ownership saves a
true preference if the option is still null.
The preference transaction preserves existing booleans, including edits from other tabs. Loading or restoring collection
data only supplies the ownership default.

When a promo adds an option to an existing Tracks pack card, set `packVariant` on the Hunt expansion with the card ID and option name.
Tracks uses the pack card's requirements and outcomes and appends the expansion's `suffix` to its artwork filename before `.png`.

## Reference card editor

The [editor](../src/lib/kdm/edit/) groups card definitions and snapshots in `model/`, canvas layout and drawing in
`render/`, and downloads, editable files, and the PNG worker in `files/`. The [share link codec](../src/lib/kdm/edit/share/link.ts)
handles URL fragments. Its option encoders share the model's typography steps. Components and preview controllers live
in `ui/`, and `state/` owns the draft lifecycle.

### Artwork and share codes

Share links encode [backgrounds](../src/lib/kdm/edit/model/backgrounds.ts) and
[ribbons](../src/lib/kdm/edit/model/ribbons.ts) by position. Drafts and JSON store artwork names.

Each category has 64 compact codes (0?63). Shortcuts still occupy a slot. Beyond 63, the
[encoder](../src/lib/kdm/edit/share/options.ts) uses a longer code containing the name.

| Category      | Contents                                                 | Used | Free |
| ------------- | -------------------------------------------------------- | ---: | ---: |
| Backgrounds   | 41 crests + 2 armor textures                             |   43 |   21 |
| Main ribbons  | 45 ribbons + 1 portrait + 5 injuries + 8 knowledge ranks |   59 |    5 |
| Armor banners | 34 banners                                               |   34 |   30 |

#### Adding EOD2 artwork

Add the background and ribbon to EOD2. Repack `recipe-crests.png` and `template-layers.png` in picker order.
Keep the portrait after the last main ribbon. Verify each tile and [optimize the PNGs](development.md#image-assets).
Check share links, draft restoration, and JSON import. Compare the preview with the exported PNG and update the table.

### Reference card draft

The reference card route composes the editor fields, preview, and file actions. The [card model](../src/lib/kdm/edit/model/card.ts)
defines the editable fields and defaults. The [renderer](../src/lib/kdm/edit/render/renderer.ts) uses the
[header module](../src/lib/kdm/edit/render/header.ts) for header artwork and text placement and the
[body layout module](../src/lib/kdm/edit/render/body-layout.ts) for wrapping and autofit. The
[preview controller](../src/lib/kdm/edit/ui/card-preview.svelte.ts) owns the canvas and its PNG cache, which is invalidated on repaint.

The [editor store](../src/lib/kdm/edit/state/editor-store.svelte.ts) owns the current card, its template baseline, and autosave status.
On a local visit it loads its Dexie adapter on browser mount and restores the draft before enabling edits.
Opening a shared link leaves the local draft intact. The first edit replaces the draft with the edited card,
and that history entry then reloads from local storage. The
[draft adapter](../src/lib/kdm/edit/state/dexie-store.ts) reads and writes the single `current` key without secondary indexes.
The versioned record stores a [card snapshot](../src/lib/kdm/edit/model/snapshot.ts) with editable fields, template metadata,
and the source image and placement. The editor restores fields immediately and decodes the live canvas bitmap separately. A decode
failure leaves the source in the snapshot for retry and keeps the other fields editable and autosaving.
The [editable card file](../src/lib/kdm/edit/files/editable-card.ts) uses the same snapshot in versioned JSON with base64 image
bytes. Import validates the file before the user confirms replacing the open card.

Autosave coalesces edits and serializes writes. A new local draft uses `add()` so even an unreadable existing record causes a conflict. The first shared-card edit explicitly replaces the current draft with `put()`.
Subsequent saves check the expected revision in the same transaction that replaces the snapshot.
Closing the route releases the save delay and drains queued writes. A load failure leaves the saved
record untouched and pauses autosave. The editor offers a retry for transient storage failures. After invalidation it keeps unsaved edits available for export before reload. For a rejected record, a confirmed reset checks
that the rejected data still matches the saved record and deletes it in the same transaction. The editor then restores the starter
card and resumes autosave. A failed save preserves the editor state, and a competing revision blocks further autosaves in that tab.
The browser's unload guard stays active during writes and while the current snapshot differs from the last confirmed draft or starter card.

## Product ownership and content coverage

Choose the command by the control's purpose. These methods take a stable collection entry key:

| Intent                                     | Collection command                 |
| ------------------------------------------ | ---------------------------------- |
| Toggle recorded ownership                  | `toggleOwned(key, owned?)`         |
| Change presence of a covered edition       | `toggleIncludedOwned(key, owned?)` |
| Explicitly record or remove an acquisition | `setOwned(key, owned)`             |

Run these Effects through the app's action runner. Main and included rows use the same coverage and missing override for
the exact catalog edition. Card ownership buttons and browsing filters use coverage, while collection ownership counts and
value use recorded purchases. Coverage comes from acquisitions, inclusions, equivalences, and `completedBy` recipes.
Each recipe requires all references; alternatives are independent. Inclusion lists may be partial, so progress counts only
listed contents.

The [ownership planner](../src/lib/kdm/collection/state/ownership.ts) takes validated edition targets, the catalog index,
and the current optimistic snapshot. It produces one field patch for each acquisition or coverage command. The planner
checks remaining coverage against the complete patch before adding missing overrides for removed descendants.
`Collection` runs the planner when the command Effect executes and submits the patch through the optimistic store.
When a bulk selection restores coverage and records an acquisition for the same edition, the acquisition takes precedence regardless of selection order.
Bulk removals check whether a selected product still has a source before blocking its coverage and checking its descendants.

Product ownership commands clear the product's missing override. Checking also clears its wish and exact included
descendants' missing overrides in one save. For bundles and named sets (`kind: "set"`), checking also records ownership of the exact included editions, including nested
contents, and clears their wishes while preserving copy numbers. Other products do not record child acquisitions.
Unchecking a product clears ownership of its exact included descendants in the same save, preserving their wishes and copy numbers.
If another source still covers a descendant, the save records the same override as unchecking that descendant individually.
Rechecking the product clears those overrides.
Missing components do not change product ownership.

`toggleIncludedOwned()` clears component ownership when unchecked, keeping `missing: true` only if another source still covers it.
Checking removes the override, restoring coverage or recording an acquisition if needed. Exact contents supplied by an owned bundle or named set also regain their recorded ownership when rechecked.
Missing overrides block the exact edition
and its supplied descendants; independent sources can still supply those descendants.

Saved edits omit false defaults and absent copy numbers, deleting empty entries. Patches retain false values to clear fields;
loading never rewrites snapshots. JSON backups and spreadsheet exports preserve overrides.

Bundle savings price uncovered listed contents, deduplicating shared contents and descendants of listed boxes. Unknown prices or unavailable
standalone products prevent savings calculations. An edition uses its own price, or an explicit reviewed `priceFrom` reference to
one priced standalone edition on the same item. Missing prices never trigger a search through equivalent or similar releases.
Price references apply only to bundle comparisons and do not grant ownership or content equivalence.
