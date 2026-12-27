# Catalog workflows

See the [catalog guide](kdm-catalog.md) for authoring rules and the [architecture](kdm-architecture.md) for runtime loading. In `scripts/catalog/`, `commands/` holds the CLI, `review/` handles update staging and publication, and `workbook/` handles import references and map generation.

After editing [catalog data](../static/kdm/catalog/data.json) directly, run `pnpm exec prettier --write static/kdm/catalog/data.json`. The catalog formatter puts product fields on separate lines and compacts short editions and inclusions automatically.

Shop mappings in `scripts/catalog/data/shop-mappings.json` select an item with `category` and `itemId`.
`editionId` selects the listing's default edition; `variantEditionIds` maps Shopify variant IDs to edition IDs and overrides that default.
`variantIds` optionally limits imported variants. Use `editionLabel` only for a confirmed new release, replacing it with the assigned ID afterward.
For older mappings, replace `edition` and `variantEditions` label values with `editionId` and `variantEditionIds` IDs; review ambiguous matches.

Mark reviewed superseded listings with a `retired` reason to exclude them from imports while preserving their mappings.
Current catalog handles determine stock and purchase links. Keep unreplaced or ambiguous preorders active for review;
a bundle is not superseded merely because its components shipped.

See [shared and local data](#shared-and-local-data) for tracked inputs, private workbooks, caches, and reports.

## Review new listings with Codex

Use [$kdm-catalog-update](../.agents/skills/kdm-catalog-update/SKILL.md) for matches, new items, and tag reviews. The skill covers scope, confirmation, and using saved or fresh evidence.

## Prepare an update

```bash
pnpm catalog:update
pnpm catalog:review
```

The update stages unimported announcements and simulator discoveries. Add `--fetch` to refresh news and the shop snapshot first. The HTML report in `temp/kdm-catalog/reports/kdm-update-review.html` highlights decisions and summarizes routine stock and ordering changes. The staged JSON includes full `after` records, field differences, readable listing descriptions, and resolution instructions. Listing prices are integer cents. Use the raw caches for omitted storefront metadata.

Resolve unknown or ambiguous products before applying. Attach existing releases to their sale edition and map variants by edition ID where needed. Confirm a distinct release's label, material, and release date or window. Review any gameplay evidence that conflicts with the physical edition's flags, including on unchanged listings. Save reviewed decisions and regenerate the review.

Apply the reviewed changes:

```bash
pnpm catalog:apply
pnpm catalog:validate
```

Applying publishes the reviewed `after` records, updates stock, and archives changes using captured data offline. Regenerate if review inputs changed. Publication guards against concurrent changes, including creation or deletion of workbook map and schema files. Commit the news ledger with the catalog so later runs can distinguish imported posts.

Commands use local files and caches by default. `--fetch` permits downloads; `--offline` cannot accompany it.
See [news scraping](scrape-news-shop-links.md) for processing new, failed, or historical posts. Requests, including link-check redirects, share a persisted 61-second minimum interval in `.cache/kdm-shop/`. Cached reads require no wait. Shop responses cache for 24 hours. Shop downloads stop on HTTP errors, with no automatic retry on 429. The reported `Retry-After` cooldown also applies to later explicit runs using that cache.

The shared shop client sends a Chrome User-Agent, a fresh random `cart` value for each shop request, and a fixed `__blockify::first-access-url` cookie for the core game listing. The client sends these cookies only to the exact origin `https://shop.kingdomdeath.com` and keeps them out of reports and caches. Run `pnpm catalog:update --shop-request-headers` to print fresh shop request headers as JSON and exit without fetching or staging. Use `--help` for command options.

If applying a review stops partway through, run the `pnpm catalog:apply --review …` command printed in the error. It points to the
approved review saved beside the publication plan under `temp/kdm-catalog/reports/review-publications/`. You can still use that
command after staging a newer review. The retry skips files that already match the planned bytes and stops if it finds unexpected
edits. The news import ledger is published last.
Ctrl+C waits for publication or checkpoint cleanup; edition retrieval checkpoints remain incomplete until final publication.

## Edit tags

`scripts/catalog/data/tags.json` supplies exact reviewed assignments. Keep every category and item ID, with at least one tag per item.
Vocabulary lives in `scripts/catalog/data/tags.schema.json` under `$defs.tag.enum`;
`pnpm catalog:tags --schema` refreshes the schema while preserving vocabulary; `pnpm catalog:tags-schema` is an alias.

```bash
pnpm catalog:tags
pnpm catalog:apply
pnpm catalog:validate
```

`pnpm catalog:apply` applies the staged tag changes and normalizes catalog ordering. `pnpm catalog:tags --apply` stages and applies
immediately, syncing the shared master file. Commit reviewed tag edits with the applied catalog.
Catalog tags sort by frequency, with alphabetical ties; master tag arrays stay alphabetical.

## Refresh availability or fill editions

| Command                             | Effect                                          |
| ----------------------------------- | ----------------------------------------------- |
| `pnpm catalog:availability`         | Apply saved shop stock and availability         |
| `pnpm catalog:availability --fetch` | Fetch the shop snapshot, validate, then publish |
| `pnpm catalog:editions`             | Fill missing editions from caches               |
| `pnpm catalog:editions --fetch`     | Fetch variants to fill missing editions         |

Availability checks the current shop listing for each edition. Reviewed `variantEditionIds` on that listing take precedence over
matching by label. A matching warehouse in stock makes an edition available. Unmatched or ambiguous editions are unavailable.
Homebrew availability is preserved.
The availability refresh validates before publishing stock, availability, and shop descriptions. It uses only
shop `products.json?limit=250&page=1` and `page=2`, plus `page=3` when page two contains 250 products.
A full third page stops publication because the snapshot may be incomplete.
The default reads `.cache/kdm-catalog/shopify-products/products-page-1.json` and `products-page-2.json`, plus `products-page-3.json` when needed.
`--fetch` downloads all required pages and replaces their caches after validation. Missing caches require `--fetch`.
Individual product responses are never used for stock or availability.
Edition retrieval groups warehouses by release and leaves failed listings unchanged. Run `catalog:availability` after importing new editions.
Both commands reject concurrent catalog edits and write reports to `temp/kdm-catalog/reports/` as
`availability-refresh.json` and `edition-retrieval.json`.

## Publish shop descriptions

Availability refreshes and applied monthly reviews publish shop descriptions from the same complete paginated snapshot they use for stock.
New copy is published for current catalog handles and historical listings tied to catalog items or editions. Each listing keeps its
original key in the description file. Its saved copies stay there when the listing leaves the shop or the catalog changes its purchase URL.
Publication can also restore eligible copies from older `local-data/kdm-catalog/archives/unlinked-shop-listings-*.json` files using local evidence.

Raw snapshot pages remain available as catalog evidence. Monthly reviews stage the listing copy under
`temp/kdm-catalog/reports/shop-listings/` so application can publish the captured descriptions offline. The HTML review shows
latest copy changes, dated history additions and removals, and changes to which catalog editions can open each description. The HTML omits this section when only
the snapshot date changes. If the published description file changes or archive edits alter the proposed descriptions
before application, rerun `pnpm catalog:update` to review the new proposal.
Resync the descriptions with
`node scripts/catalog/commands/generate-shop-listings.mts`,
which reads the saved snapshot offline. Pass `--catalog` with a catalog JSON path to select another catalog.
Availability refresh and description resync capture their inputs, plan their own changes in memory, and validate against the captured catalog
schema and workbook map. Publication checks the captured files for intervening edits before replacing outputs.
Commit [the descriptions](../static/kdm/catalog/shop-listing-descriptions.json)
and [catalog data](../static/kdm/catalog/data.json) together.

The export keeps every observed change to a listing's title or description with its capture date. An unchanged or empty response
adds no version to an existing description. Publication links plain HTTPS and `www.` URLs and removes VAT, international tax,
customs, and standard Simulator purchase notices from all versions.
Publication sets `shopDescriptionIds` in the catalog. Each ID points to a listing in the saved descriptions file and can be shared by
multiple editions. An item supplies the default. An edition's array replaces that default, and an empty edition array suppresses
inheritance. The collection requests descriptions only when a reader hovers over or activates the icon. The request uses the
application's build version for caching.

Reviewed mappings tie historical `preorder-`, `kickstarter-`, and retired listings to stable catalog items or editions. An exact
handle match after removing a historical prefix can supply the association when there is no mapping. When a reviewed update gives
an existing edition its own handle, publication keeps the descriptions it previously inherited from the item. For a manual edit
with several possible editions, use a reviewed `editionId` mapping to identify which edition should keep the earlier listing.
The dialog opens the current listing first when a copy is available. The dropdown includes earlier listings and versions with their capture dates.

## Workbook map

`pnpm catalog:workbook` validates and normalizes the committed [workbook-map.json](../static/kdm/catalog/workbook-map.json) against the live catalog.
No private workbook files are needed. The map connects source rows and release columns to stable catalog IDs,
with no ownership, wishlist, copy-number, comment, or other personal cell values. Sheet and row numbers locate the workbook snapshot;
they are not permanent IDs. Changed row identities and unresolved references require review.
To rebuild from private records explicitly, run:

```bash
pnpm catalog:workbook --imports local-data/kdm-catalog/imports/kdm-import-records.json
```

This uses `scripts/catalog/data/import-records.schema.json`. Source references require `editionId`, including `item` or `bundle` for products
without explicit editions. Primary, related, and release-column references retain those IDs when labels change. Older label-based sources must
be assigned reviewed IDs before import; do not guess ambiguous matches. Personal cells never enter the map. Publication guards the catalog,
source records when supplied, schemas, and previous map against late edits.

The mapping and normalized-row contract is listed under [generated files](#generated-files).
Runtime validation also rejects duplicate sheet/row locators. XLSX transfers load the product-only map on demand.

`pnpm catalog:workbook-template` rebuilds the committed template from `local-data/kdm-catalog/imports/KDM Collection Sheets.xlsx`,
validating mapped names and removing personal data. Keep the source Git-ignored and review the sanitized template before publication.

## Live shop links

`pnpm check:shop-links` displays the saved summary. Add `--fetch` to check catalog listings and write
`temp/kdm-catalog/reports/shop-links.json`. Link checks leave the catalog unchanged.
HEAD requests follow redirects with a 10-second timeout per hop.
News, shop downloads, and link checks share `.cache/kdm-shop/request.lock` and the persisted request start time, preventing overlapping
requests across commands. Catalog `--cache path` also coordinates the news phase of monthly updates. Standalone news scraping uses
`--request-cache path` to select the same custom request cache; its `--cache` option selects cached HTML instead.
A second process using that cache stops with a lock error; rerun after the first command finishes.
A separate `temp/kdm-catalog/reports/shop-links.lock` prevents competing checkers from overwriting progress and releases on completion or cancellation.
Lock errors include the recorded PID and acquisition time when available. Normal cancellation cleans up locks; a crash or forced termination may leave one behind.
Before removing a lock manually, confirm its recorded process has exited in Task Manager or with `Get-Process -Id <pid>`, and identify the command that owned it.
Remove only the lock named in the error, either `.cache/kdm-shop/request.lock` or `temp/kdm-catalog/reports/shop-links.lock`.
Keep `last-request.json`, `shop-links-checkpoint.json`, and cached responses; they preserve request timing and resumable progress.
Each request checkpoints progress in `temp/kdm-catalog/reports/shop-links-checkpoint.json`. Rerunning with `--fetch`
resumes an incomplete run using results less than 24 hours old. A completed run starts fresh on the next `--fetch`.
Failures, including rate limits or HEAD rejection, are recorded only in the link report.
HEAD responses never change stock, availability, or `shopUpdated`.

## Generated files

Edit the source contracts and run `pnpm generate` to regenerate files and validate track data. Use `pnpm generate:types` to
regenerate only TypeScript declarations. Development, checks, and builds run full generation, and the dev server watches schema
and catalog changes. UnoCSS reads innovation artwork from `static/kdm/data/core.json`.
Use an icon string such as `"game-icons:fist"`, or an object such as `{ "game-icons": "meeple-circle", "rotate": "30deg" }` for rotated artwork.
Use `"mirror": "x"` for horizontal mirroring, `"y"` for vertical mirroring, or `"both"` for both axes. Mirroring applies before rotation.

| Generated output                                                                                                                | Source                                                      |
| ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| [Catalog types](../src/lib/types/gen/kdm-data.d.ts) and [browser validator](../src/lib/gen/catalog-validator.js) (with `.d.ts`) | [data.schema.json](../static/kdm/catalog/data.schema.json)  |
| [Hunt settings names](../src/lib/gen/hunt-names.json)                                                                           | [Catalog](../static/kdm/catalog/data.json) and hunt options |
| [Core editions](../src/lib/gen/core-editions.json)                                                                              | [data.json](../static/kdm/catalog/data.json)                |
| [Gameplay types](../src/lib/types/gen/kdm-gameplay.d.ts)                                                                        | [schema.json](../static/kdm/data/schema.json)               |
| [Workbook map schema](../static/kdm/catalog/workbook-map.schema.json)                                                           | [workbook.ts](../src/lib/types/workbook.ts)                 |

`workbook.ts` owns both the mapping and normalized-row schemas and types. The generated core edition list supplies Quick Start with
playable core edition IDs and labels in catalog order, excluding Resin.

## Shared and local data

Track `shop-mappings.json`, `tags.json`, `tags.schema.json`, `news-imports.json`, and `import-records.schema.json` in `scripts/catalog/data/`.
The committed workbook map contains product references only. Normal maintenance does not read private workbook records.

Keep these directories Git-ignored. Back up private inputs and archives separately if needed. Custom workspaces use the same layout.

| Directory                              | Contents                                                                |
| -------------------------------------- | ----------------------------------------------------------------------- |
| `local-data/kdm-catalog/imports/`      | Original workbooks and personal import records                          |
| `local-data/kdm-catalog/archives/`     | Catalog snapshots, including `kdm-data.json` and `kdm-data.schema.json` |
| `.cache/kdm-catalog/shopify-products/` | Shopify responses                                                       |
| `.cache/kingdom-death-news/`           | News pages                                                              |
| `.cache/kdm-shop/`                     | Request timing and coordination                                         |
| `temp/kdm-catalog/reports/`            | Generated reviews and reports                                           |

### Existing checkout migration

Older ignored files do not move with Git. Compare any reviewed local mappings, tags, vocabulary, or news ledger against the files in
`scripts/catalog/data/` before replacing shared state; loaders no longer read local copies as overrides.
Move private inputs and archives to the directories above.
Do not overwrite the committed workbook map from older personal records without reviewing row identities and edition IDs.
Run `pnpm catalog:validate` after reconciling shared edits. Caches and reports need no migration for a fresh clone; use `--fetch` to obtain missing caches.
