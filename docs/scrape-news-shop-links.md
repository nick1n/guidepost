# Kingdom Death news shop links

Run from the project root after [setting up Guidepost](../README.md#run-locally).

| Command                                    | Effect                                    |
| ------------------------------------------ | ----------------------------------------- |
| `pnpm scrape:news`                         | Read cached pages                         |
| `pnpm scrape:news --fetch`                 | Refresh the index and new or failed posts |
| `pnpm scrape:news --refresh-posts`         | Reprocess saved historical posts          |
| `pnpm scrape:news --fetch --refresh-posts` | Download historical posts again           |

Successful posts, including empty posts, are skipped unless refreshing posts. `--offline` explicitly selects the default and cannot accompany `--fetch`. Requests use the [shared catalog request gate](catalog-workflows.md#prepare-an-update). Set `--delay` to 61 seconds or more to increase news request spacing. HTTP 401, 403, and 429 stop fetching without automatic retry.

The [scraper](../scripts/news/scrape-shop-links.mts) extracts direct `shop.kingdomdeath.com/products` links from article bodies. It skips navigation and URLs containing `collections`, and makes requests only to news pages. Each post retains one row per exact URL and name pair, including the original query, fragment, and name case. Rows sort oldest first. Dates use the source's calendar day, with source timestamps resolving same-day order. Names come from article text, link labels, images, or an unverified URL-derived fallback.

Keep [shop-links.json](../scripts/news/shop-links.json) with `scripts/news/shop-links.csv`. Every post checkpoints to JSON, including empty and failed posts. A later run can regenerate the CSV. Damaged JSON or a lone CSV stops the run before replacement. Exit code 0 and `complete: true` indicate every indexed article was read. Partial runs exit 1 and record failures.

Use `--cache` for page storage (default `.cache/kingdom-death-news/`), `--request-cache` for shared request timing, and `--output` for exports. Rebuild using a new output directory. Each output directory has a `shop-links-export.lock`. Confirm the owner has exited before removing an abandoned lock and keep the checkpoint and timing files.

Run the offline parser, export, cache, and pacing checks with `node --test test/scripts/news/scrape-news-checks.mts`.
