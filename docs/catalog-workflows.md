# Catalog workflows

See the [catalog guide](kdm-catalog.md) for authoring rules and the [architecture](kdm-architecture.md) for runtime loading. After editing catalog JSON, format it with `pnpm exec prettier --write static/kdm/catalog/data.json` and run `pnpm catalog:validate`.

In `scripts/catalog/data/shop-mappings.json`, use `category` and `itemId` to select an item. Use `editionId` for the listing's default, `variantEditionIds` for variant overrides, and `variantIds` to limit imported variants. Reserve `editionLabel` for a confirmed new release, then replace it with the assigned ID. Review ambiguous matches.

## Prepare an update

Use the [catalog update skill](../.agents/skills/kdm-catalog-update/SKILL.md) for matching, new items, and tag reviews.

```bash
pnpm catalog:update
pnpm catalog:review
```

Updates stage unimported news and simulator discoveries. Add `--fetch` to refresh news and shop evidence first. Open `temp/kdm-catalog/reports/kdm-update-review.html` for decisions and summaries. The staged JSON contains full proposed records, differences, listing descriptions, and resolution instructions. Product `.js` prices are cents, whereas Sim `products.json` prices are dollars before normalization. Offline updates prefer `.js` caches and also read older `.json` caches.

Match existing releases to their sale editions. Confirm labels, materials, and dates or windows for distinct releases. Review conflicting physical gameplay evidence even on unchanged listings. Save decisions and regenerate the review before applying changes.

```bash
pnpm catalog:apply
pnpm catalog:validate
```

The apply command uses captured evidence offline. Regenerate the review if inputs change. Commit the news ledger with the catalog. If publication stops partway, run the printed `pnpm catalog:apply --review …` command for the approved copy under `temp/kdm-catalog/reports/review-publications/`. It skips files that already match the plan and stops on unexpected edits. The ledger publishes last.

Commands use local evidence by default. Use `--fetch` for network requests. It cannot accompany `--offline`. News, shop downloads, and link-check redirects share a persisted 61-second minimum request interval in `.cache/kdm-shop/`. Shop responses cache for 24 hours. Downloads stop on HTTP errors. A reported `Retry-After` cooldown applies to later runs sharing the cache.

Use [news scraping](scrape-news-shop-links.md) for historical posts. `pnpm catalog:update --shop-request-headers` prints fresh shop headers without running the update.

Run `pnpm catalog:update --diagnose-shop-page 1 --fetch` to request just one products page (1, 2, or 3) without staging an update.
The command honors the shared cooldown and saves a timestamped JSON report under `temp/kdm-catalog/reports/` even on HTTP errors.
It records selected response headers, timing durations, and recognized error messages. Review these before sharing with support.

## Shopify Web Bot Auth

Run `pnpm web-bot-auth generate` from the repository root only when creating the initial identity.
It refuses to overwrite either file. Back up the unencrypted Ed25519 private key in
`local-data/web-bot-auth/private.pem` securely. On another machine, restore it to that same ignored path.
Only the public key directory in `static/.well-known/http-message-signatures-directory` belongs in Git.

After deployment, check that `https://guidepost.gg/.well-known/http-message-signatures-directory`
returns the exact public file directly with HTTP 200. Run `pnpm web-bot-auth directory` locally to sign the host and file digest.
In Cloudflare's response header transform rule for that hostname and path, keep `Content-Type` set to
`application/http-message-signatures-directory+json`. Use **Set static** for each printed header, entering its name and value separately.
Replace all three values together before the 365-day signature expires or whenever the directory bytes change, including line endings.
Keep the private key local. Only the response headers go into Cloudflare.

Register that URL in Shopify under Settings > Users > Security > Web Bot Auth.
Run `pnpm web-bot-auth sign`, paste the ownership challenge, and press Enter. Paste the resulting Base64 signature
into Shopify. The command checks that the private key matches a public key in the local directory.
The shop client signs GET and HEAD requests to `https://shop.kingdomdeath.com` as `GuidepostCatalogBot/1.0` without cookies. Each signature covers the shop authority and the `sig1` member of `Signature-Agent`. It is valid for five minutes and can be reused across methods and paths on the same host until expiry. Keep header previews private until expiry. Live shop requests and header previews require the matching local key. Offline cache reads do not. See [Shopify's registration guide](https://shopify.dev/docs/api/usage/web-bot-auth).

## Edit tags

Keep every category and item ID in `scripts/catalog/data/tags.json` with at least one tag per item. Edit vocabulary in `tags.schema.json` under `$defs.tag.enum`. Refresh the schema with `pnpm catalog:tags --schema` or `pnpm catalog:tags-schema`.

```bash
pnpm catalog:tags
pnpm catalog:apply
pnpm catalog:validate
```

Use `pnpm catalog:tags --apply` for immediate staging and application. Commit the applied catalog with the reviewed master tags. Catalog tags sort by frequency with alphabetical ties, and master arrays are alphabetical.

## Refresh availability or fill editions

| Command                     | Effect                                     |
| --------------------------- | ------------------------------------------ |
| `pnpm catalog:availability` | Validate and publish saved snapshot data   |
| `pnpm catalog:editions`     | Fill missing editions from cached variants |

Add `--fetch` to download the required evidence. Availability uses only the complete shop snapshot from `products.json?limit=250&page=1` and page 2, plus page 3 when page 2 is full. A full third page blocks publication. Saved pages are `products-page-*.json` in `.cache/kdm-catalog/shopify-products/`. Fetching replaces caches after validation.

Match current listings by reviewed variant IDs before labels. Any matching warehouse in stock makes its edition available. Unmatched and ambiguous editions are unavailable. Homebrew keeps its manual availability. Edition retrieval groups warehouses by release and leaves failed listings untouched. Run availability after importing editions. Both commands reject concurrent catalog edits and write `availability-refresh.json` or `edition-retrieval.json` under the reports directory.

## Publish shop descriptions

Availability refreshes and applied reviews publish copy from the complete shop snapshot. They retain observed title and description versions with capture dates under original listing keys, including retired handles. Eligible local `unlinked-shop-listings-*.json` archives can restore historical copy. Empty or unchanged responses add no version. Publication removes standard tax and Sim purchase notices and links plain HTTPS and `www.` URLs.

`shopDescriptionIds` links the catalog to saved listing keys. Item values supply the default. An edition array replaces it, including an empty array. Use reviewed `editionId` mappings to assign historical listings precisely when editions split. An exact match after stripping a historical prefix can supply the association when no mapping exists.

Run `node scripts/catalog/commands/generate-shop-listings.mts` to resync offline, with `--catalog` to select another catalog. Rerun `pnpm catalog:update` if published descriptions or archive changes affect a staged proposal. Commit [descriptions](../static/kdm/catalog/shop-listing-descriptions.json) with [catalog data](../static/kdm/catalog/data.json).

## Workbook map

`pnpm catalog:workbook` validates and normalizes the committed [workbook map](../static/kdm/catalog/workbook-map.json). The map contains product references only. Sheet and row numbers locate a source snapshot. Review changed row identities, remove duplicate locators, and resolve ambiguous references before publishing.

Rebuild from private records with the imports path.

```bash
pnpm catalog:workbook --imports local-data/kdm-catalog/imports/kdm-import-records.json
```

Source records follow `scripts/catalog/data/import-records.schema.json`. References require stable `editionId` values including synthetic `item` and `bundle`. Keep ownership, wishlists, copy numbers, comments, and other personal cells out of the map.

`pnpm catalog:workbook-template` rebuilds the sanitized template from `local-data/kdm-catalog/imports/KDM Collection Sheets.xlsx`. Review the template before publishing and keep the source ignored.

## Live shop links

`pnpm check:shop-links` displays saved results. Add `--fetch` to check listings and write `temp/kdm-catalog/reports/shop-links.json`. HEAD checks follow redirects with a 10-second timeout per hop. Results and failures stay in the reports.

A fetch resumes incomplete progress from `shop-links-checkpoint.json` using results under 24 hours old. A completed run starts fresh on the next fetch. Use the catalog CLI's `--cache` and the news scraper's `--request-cache` to share a custom request timing directory. Standalone news `--cache` selects HTML storage.

If a lock remains after a crash, confirm the recorded process and command have exited, for example with `Get-Process -Id <pid>`. Remove only the affected lock, either `.cache/kdm-shop/request.lock` or `temp/kdm-catalog/reports/shop-links.lock`. Keep timing files, checkpoints, and cached responses.

## Generated files

Run `pnpm generate` after editing source contracts, or `pnpm generate:types` for declarations only. Development, checks, and builds run full generation.

| Generated output                                                                                                 | Source                                                                           |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| [Catalog types](../src/lib/types/gen/kdm-data.d.ts) and [browser validator](../src/lib/gen/catalog-validator.js) | [Catalog schema](../static/kdm/catalog/data.schema.json)                         |
| [Hunt names](../src/lib/gen/hunt-names.json) and [core editions](../src/lib/gen/core-editions.json)              | [Catalog](../static/kdm/catalog/data.json) and hunt options                      |
| `src/lib/types/gen/kdm-track-*.d.ts`                                                                             | [Tracks card, deck, pack, and sheet layout schemas](../src/lib/kdm/tracks/data/) |
| [Gameplay types](../src/lib/types/gen/kdm-gameplay.d.ts)                                                         | [Gameplay schema](../static/kdm/data/schema.json)                                |
| [Workbook map schema](../static/kdm/catalog/workbook-map.schema.json)                                            | [Workbook map and normalized row types](../src/lib/types/workbook.ts)            |

UnoCSS reads innovation artwork from `static/kdm/data/core.json`. Use an icon string like `"game-icons:fist"` or an object like `{ "game-icons": "meeple-circle", "rotate": "30deg" }`. Set `mirror` to `x`, `y`, or `both` to mirror before rotation.

## Shared and local data

Track mappings, tags, vocabulary, the news ledger, and the import-record schema in `scripts/catalog/data/`. Keep the following directories out of Git.

| Directory                              | Contents                                 |
| -------------------------------------- | ---------------------------------------- |
| `local-data/kdm-catalog/imports/`      | Workbooks and private import records     |
| `local-data/kdm-catalog/archives/`     | Catalog and listing snapshots            |
| `.cache/kdm-catalog/shopify-products/` | Shopify responses                        |
| `.cache/kdm-catalog/product-images/`   | Product image evidence                   |
| `.cache/kingdom-death-news/`           | News pages                               |
| `.cache/kdm-shop/`                     | Request timing and coordination          |
| `temp/kdm-catalog/reports/`            | Generated reviews, reports, and progress |
