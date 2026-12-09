# Kingdom Death news shop links

Run from the project root after [setting up Guidepost](../README.md#run-locally).

```powershell
pnpm scrape:news          # Use cached pages
pnpm scrape:news --fetch  # Refresh the index and new or failed articles
```

The entry point is [scrape-shop-links.mts](../scripts/news/scrape-shop-links.mts). Default runs make no requests; missing cached pages report how to rerun with
`--fetch`. `--offline` explicitly selects this default and cannot accompany `--fetch`.
Successfully exported articles, including those with no retained links, are skipped unless `--refresh-posts` reprocesses saved pages.

The scraper reads article bodies, including newsletters and Kickstarter content hosted on the news site. It excludes navigation and
never requests Kickstarter, product pages, images, or tracking redirects. All network requests share the catalog CLI's persisted
61-second request gate, including the transition from news to shop downloads. Use `pnpm scrape:news --fetch --delay 90` to slow news requests further;
values below 61 seconds are rejected. Cached pages require no wait.

Each post is checkpointed first in [shop-links.json](../scripts/news/shop-links.json), including empty and failed posts.
The scraper writes `scripts/news/shop-links.csv` from that report. The next run can regenerate the CSV from the saved JSON after an interruption.

Only direct `shop.kingdomdeath.com/products` URLs remain. Non-product URLs and any URL containing `collections` (case-insensitive) are
excluded, including `/collections/.../products/...`. Each run also filters existing exports and updates retained link counts.

Each exact shop-URL/item-name pair appears once per post. Comparisons preserve query strings, fragments, and name case.
Different names for one URL remain separate. Rows sort oldest first, retaining repeated announcements across posts.
Posts reduced to zero rows remain processed.

Names come from release text, link labels, or image descriptions, falling back to unverified names derived from URLs.
No `nameSource` field is exported. Dates use `YYYY-MM-DD` without UTC conversion; source timestamps break same-day ties.

Keep the JSON checkpoint with the CSV. Legacy Python exports are supported; damaged JSON or a lone CSV stops the script without replacement.
Pages cache in `.cache/kingdom-death-news`. Use `--fetch --refresh-posts` to download historical articles again;
`--refresh-posts` alone reprocesses saved pages. `--output` and `--cache` select other directories.
`--request-cache` selects the shared request timing directory, defaulting to `.cache/kdm-shop/`.
Use a new output directory to rebuild. Each output directory uses a `shop-links-export.lock` to reject concurrent runs. A lock error
shows the recorded process ID and acquisition time when available. Keep the checkpoint and request timing files when recovering an abandoned lock.

Exit code 0 and `complete: true` mean every indexed post was read, not that the index includes every historical announcement.
Partial runs exit 1 and record failures. HTTP 401, 403, and 429 stop fetching without automatic retries.

Run offline parser, export, cache, and pacing checks:

```powershell
node --test test/scripts/news/scrape-news-checks.mts
```
