# Development

See [AGENTS.md](../AGENTS.md) for required checks and [UI conventions](ui-conventions.md) for interface work.

## Commands

| Command             | Purpose                            |
| ------------------- | ---------------------------------- |
| `pnpm check`        | Check Svelte and TypeScript        |
| `pnpm lint`         | Check project rules with Oxlint    |
| `pnpm lint:fix`     | Apply safe Oxlint fixes            |
| `pnpm check:build`  | Verify built HTML and assets       |
| `pnpm test:run`     | Run all Vitest tests once          |
| `pnpm test:client`  | Run client-facing app tests        |
| `pnpm test:scripts` | Run build and catalog script tests |
| `pnpm test:catalog` | Alias for script tests             |
| `pnpm build`        | Build the static site              |
| `pnpm preview`      | Serve the production build locally |
| `pnpm format`       | Format project files               |
| `pnpm format:check` | Check formatting                   |

Use `pnpm test` for watch mode.

Install the recommended Oxc extension in VS Code to apply safe fixes on explicit saves. The workspace uses the rules in [the Oxlint configuration](../.oxlintrc.json). For example, saving converts `{ label: label }` to `{ label }`. Prettier still handles formatting.

The Promise rules use `oxlint-tsgolint` in TypeScript files. Keep the backend pinned to 7.0.2009 until a newer version works with the Svelte content mapper in the root TypeScript config. The Promise rules currently skip scripts embedded in `.svelte` components. Keep running `pnpm check` for Svelte diagnostics.

Node's test runner tracks top-level `test()` calls. The floating Promise rule allows those registrations and still checks the work inside each test.

Prettier skips `.cache/` and `local-data/`. The CSS order plugin uses SMACSS and preserves shorthand and longhand override order. Keep the `css-declaration-sorter` patch until upstream sorts `corner-shape` beside the radius properties. Verify CSS and Svelte formatting after upgrading.

## Agent skills

Keep tracked skills under `.agents/skills/`. For a local Claude alias on Windows, create a junction from the repository root. Git ignores `.claude/skills/`.

```powershell
New-Item -ItemType Directory -Force .claude/skills
New-Item -ItemType Junction -Path .claude/skills/effect -Target (Resolve-Path .agents/skills/effect).Path
```

## Deployment and dependencies

The [shared build](../.github/workflows/build-site.yml) checks types, runs Oxlint, validates the catalog, and verifies the built site. [Pull requests](../.github/workflows/ci.yml) also run client tests and build under `/guidepost`. Run script and browser suites locally. [Deployment](../.github/workflows/deploy-pages.yml) runs on `main` after a push or manual dispatch. Pushes limited to Markdown and Dependabot configuration skip deployment. Restrict the `github-pages` environment to `main`.

[Dependabot](../.github/dependabot.yml) groups package and action updates monthly with automatic rebasing disabled. Upgrade UnoCSS packages together and review the scoped integration patch.

After SvelteKit or UnoCSS integration upgrades, run `pnpm build` and `pnpm check:build` to verify stylesheet links and catch `%unocss-svelte-scoped.global%` in generated HTML. Check that production CSS still contains safelisted icon rules.

## Browser tests

Install Chrome or Chromium; set `CHROME_PATH` if needed. Build the site and start a production preview before running all suites:

```bash
pnpm build
pnpm preview
# In another terminal:
pnpm test:browser --url http://127.0.0.1:4173
```

Run individual suites by path relative to `test/browser/` or the repository root. Multiple files are accepted; `--list` shows available suites:

```bash
pnpm test:browser app/menu.test.mts hunt.test.mts
pnpm test:browser test/browser/collection/interactions.test.mts --url http://localhost:5173
pnpm test:browser --list
```

Suites stop at the first failure. Most use `http://127.0.0.1:5173` by default or the local `--url` you provide. Startup, error-page, and reference-card-artwork suites require a build and start their own servers. Find reports, screenshots, and available failure diagnostics in `temp/browser-verification/<suite>/`.

## Project layout

| Path                                | Purpose                                                         |
| ----------------------------------- | --------------------------------------------------------------- |
| `src/routes/`                       | Pages and route loaders                                         |
| `src/lib/kdm/`                      | KDM features and shared UI                                      |
| `src/lib/app/`                      | Menu, date preferences, and notifications                       |
| `src/lib/app/database/`             | Shared database schema, session, recovery, and reset            |
| `src/lib/components/`               | Reusable controls, dialogs, and gestures                        |
| `src/lib/types/`                    | Catalog, collection, and workbook contracts shared with tooling |
| `scripts/catalog/commands/`         | Catalog command entrypoints                                     |
| `scripts/catalog/`, `scripts/news/` | Catalog implementation and news scraping                        |
| `static/kdm/catalog/`               | Live catalog, schemas, and product-only workbook map            |
| `test/client/`, `test/scripts/`     | Tests grouped by feature and tooling area                       |
| `test/browser/`                     | Headless browser suites, shared support, and browser fixtures   |
| `docs/`                             | Architecture, catalog rules, workflows, and design notes        |
| `scripts/catalog/data/`             | Shared reviewed tags, shop mappings, import schemas, and ledger |
| `local-data/kdm-catalog/`           | Personal workbook, raw import records, and archives             |
| `.cache/`                           | Downloaded evidence and request coordination                    |
| `temp/`                             | Reports, browser verification, and scratch output               |

Use [catalog-view.ts](../src/lib/catalog-view.ts) to build the catalog index. Its [catalog modules](../src/lib/kdm/catalog/) own edition resolution, relationships and coverage, and pricing. Use [createHashRoute](../src/lib/app/navigation/hash-route.svelte.ts) for hash navigation and Back/Forward. See [generated files](catalog-workflows.md#generated-files) for catalog source contracts.

## Image assets

After the final export of any new or edited image, optimize it losslessly before building or committing. Pass the finished PNGs explicitly, or use `--changed` to include staged, unstaged and untracked PNGs that Git sees. Add `--check` to report savings without writing files. It exits with status 1 if any file can shrink.

```bash
pnpm images:optimize static/kdm/edit/armor-banners.png static/kdm/edit/template-layers.png
pnpm images:optimize --changed --check
```

The command compares the original and optimized dimensions, decoded RGBA pixels and metadata. It replaces a file only when the verified result is smaller. Repeat after regenerating an atlas. For animated PNGs, 16-bit PNGs and other formats, use a format-specific lossless tool and verify the decoded image, frames and metadata. Keep the original if you cannot verify a lossless reduction.

## Service worker

Keep SvelteKit's automatic registration and `paths.relative: false`. The worker URL must resolve from the configured deployment base even if client navigation changes the page URL before the load event. Run `pnpm test:browser app/worker-registration.test.mts` after building with the same `BASE_PATH` as the test. This suite starts its own production preview.

Use SvelteKit 3 APIs.

- `immutable`, `assets`, `prerendered` from `$app/manifest`
- `version` from `$app/env`
- `resolve` from `$app/paths`
- `self` from `$app/service-worker`

Precache assets individually so one missing asset cannot reject installation. The worker caches the app shell and assets, and Dexie owns collection persistence.

Keep the optional library out of the shell. The [cache policy](../src/service-worker/cache-policy.ts) lists the Hunt and Tracks artwork, Tracks PDF, catalog and shop snapshots, editor atlases and prerendered Collection and KD Icons pages. Ordinary browser sessions cache these resources on demand. Installed launches and the Settings download action opt into the full library. A marker in the download cache lets subsequent launches resume missing files after a worker replacement.

Vite fingerprints each file and totals its bytes for the Settings estimate. Use the same final JSON representation for fingerprinting, preview and deployment. The worker shares revision-specific cache keys between individual views and full downloads. Development omits prerendered HTML.

Use **Site settings** and **Download for offline use** on localhost with `pnpm dev` to test downloads without building. Development page navigation still needs the server. Use a production preview for offline reloads and installed launch checks. Each port has its own browser storage.

Scope shell and library cache names to the service worker registration. Activation removes older Guidepost shell caches for that scope and identifies obsolete library files. Keep superseded revisions until their replacements are cached. Routine checks can encounter a waiting worker's files, so they must leave unfamiliar revisions alone. If a revision fails integrity verification, retry the original request without caching the response under the old revision.

The worker records obsolete URLs in the library cache during activation so cleanup can resume after a restart. It sends progress to the requester through its message port and to other controlled windows through their service worker message listeners.

Removing downloads records a pending removal in the library cache before deleting files. The next check resumes interrupted cleanup. Keep the opt-out marker after removal so only a manual download restarts the full download. Saved-data deletion alone leaves the library intact.

The app checks for updates every five minutes while online and visible. A replacement worker precaches the shell and waits for the menu's **New version available** action or for all controlled tabs to close. The menu checks the [pending write coordinator](../src/lib/app/pending-writes.ts) before activation and again before reloading its tab. The unload guard uses the same check. Register queued edits with a flush callback and expose pending or blocked changes. Session tracking covers writes that outlive their route, including draft autosaves.
