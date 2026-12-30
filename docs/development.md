# Development

[Setup](../README.md#run-locally) | [Required checks](../AGENTS.md#required-checks) | [UI conventions](ui-conventions.md) | [Glossary](../GLOSSARY.md)

## Project layout

- [Routes](../src/routes/) contain pages and loaders. Use [createHashRoute](../src/lib/app/navigation/hash-route.svelte.ts) for hash navigation and browser history.
- [App](../src/lib/app/) owns the menu, preferences, notifications, and [database lifecycle](../src/lib/app/database/). Find shared controls, dialogs, and gestures in [components](../src/lib/components/).
- [KDM](../src/lib/kdm/) contains game features. Start with the [local storage architecture](kdm-architecture.md), [Effect conventions](effect-conventions.md), or [Tracks of Death](tracks-of-death.md). See [design notes](kdm-design-notes.md) and the [campaign and sync proposal](kdm-campaign-design.md) for future work.
- [Catalog data and schemas](../static/kdm/catalog/) share [types](../src/lib/types/) with tooling. Build the index with [catalog-view.ts](../src/lib/catalog-view.ts). [Catalog modules](../src/lib/kdm/catalog/) resolve editions, coverage, and prices.
- [Catalog scripts](../scripts/catalog/) and [news scripts](../scripts/news/) follow the [catalog workflows](catalog-workflows.md). Keep private inputs in `local-data/`, downloaded evidence in `.cache/`, and reports in `temp/`.
- [Tests](../test/) are grouped by client, scripts, and browser. Tracked agent skills live in [`.agents/skills/`](../.agents/skills/).

## Commands

Run from the repository root. See [package.json](../package.json) for all scripts. If PowerShell blocks `npm` or `pnpm`, use `npm.cmd` or `pnpm.cmd`.

| Task                                     | Command                                                               |
| ---------------------------------------- | --------------------------------------------------------------------- |
| Start the dev server                     | `pnpm dev`                                                            |
| Check Svelte and TypeScript              | `pnpm check`                                                          |
| Lint or apply safe fixes                 | `pnpm lint` or `pnpm lint:fix`                                        |
| Check or apply formatting                | `pnpm format:check` or `pnpm format`                                  |
| Watch Vitest or run once                 | `pnpm test` or `pnpm test:run`                                        |
| Run client or script tests               | `pnpm test:client` or `pnpm test:scripts` (alias `pnpm test:catalog`) |
| Build, verify, and serve the static site | `pnpm build`, `pnpm check:build`, `pnpm preview`                      |

## Browser tests

Install Chrome or Chromium and set `CHROME_PATH` if detection fails. For the full suite, run `pnpm build` and `pnpm preview`, then use the preview URL in another terminal.

```bash
pnpm test:browser --url http://127.0.0.1:4173
```

Use `pnpm test:browser --list` to list suites. Pass paths from the root or `test/browser/`, for example `pnpm test:browser app/menu.test.mts hunt.test.mts`. Most suites default to `http://127.0.0.1:5173`. Some start their own servers and need a build. The runner stops at the first failure. Check `temp/browser-verification/<suite>/` for diagnostics.

## Deployment and dependencies

The [shared build](../.github/workflows/build-site.yml) checks types, lints, validates the catalog, and verifies the static build. [Pull requests](../.github/workflows/ci.yml) also run client tests and build under `/guidepost`. Run script and browser suites locally.

[GitHub Pages](../.github/workflows/deploy-pages.yml) deploys from `main` on push or manual dispatch. Pushes limited to Markdown or Dependabot configuration skip deployment. Restrict the `github-pages` environment to `main`.

- Upgrade UnoCSS packages together. Keep the [scoped integration patch](../pnpm-workspace.yaml) until upstream handles source maps and streamed HTML checks.
- After SvelteKit or UnoCSS upgrades, run `pnpm build` and `pnpm check:build`. Check stylesheet links, unresolved `%unocss-svelte-scoped.global%` placeholders, and safelisted icons in production CSS.
- Keep `oxlint-tsgolint` pinned until its replacement works with the Svelte content mapper. Promise rules skip embedded Svelte scripts. Use `pnpm check` for Svelte diagnostics.
- Keep the `css-declaration-sorter` patch until `corner-shape` sorts with border radii. Check CSS and Svelte formatting after upgrades, including shorthand override order.

## Known warnings

The CSS validator may report `Unknown property: 'corner-shape'` in [AttackProfile.svelte](../src/lib/kdm/showdown/ui/AttackProfile.svelte). Browsers without squircle support use `border-radius`.

## Image assets

Optimize finished images losslessly before building or committing, including regenerated atlases.

```bash
pnpm images:optimize static/kdm/edit/armor-banners.png static/kdm/edit/template-layers.png
pnpm images:optimize --changed --check
```

`--changed` includes staged, unstaged, and untracked PNGs visible to Git. `--check` writes nothing and exits 1 if savings are possible. The optimizer replaces only smaller files with matching dimensions, RGBA pixels, and metadata. For animated or 16-bit PNGs and other formats, use a suitable tool and verify pixels, frames, and metadata. Keep the original if unsure.

## Service worker

Keep SvelteKit automatic registration and `paths.relative: false` so navigation before load cannot change the worker URL. Build with the test's `BASE_PATH`, then run `pnpm test:browser app/worker-registration.test.mts`. It starts its own preview.

### Offline files

- Cache shell assets individually so one failed request cannot block installation. Dexie owns saved data. Leave unrelated caches, including exchange rates, alone.
- The [cache policy](../src/service-worker/cache-policy.ts) separates the optional library from the shell. Cache files on demand. Installed launches and manual downloads request the full library. Share revision keys across both paths.
- Vite fingerprints files and sums their sizes. Use the same final JSON for fingerprinting, preview, and deployment. On integrity failure, retry the original request without caching under the old revision.
- Scope caches to the registration. On activation, remove old shells and record obsolete library URLs for resumable cleanup. Keep old revisions until replacements are cached. Routine checks must preserve unfamiliar revisions for waiting workers.
- Persist download, pause, and removal state across restarts. Record removal before deleting files and retain the opt-out until a manual download. Deleting saved data alone leaves downloads intact. Report progress through the requester's message port and to other controlled windows.

Test downloads in **Site settings** on localhost with `pnpm dev`. Development omits prerendered HTML and needs the server for navigation. Use a production preview for offline reloads and installed launches. Each port has separate browser storage.

### Updates and pending writes

The visible, online app checks at startup and every four hours, and checks when it becomes visible if at least an hour has passed since the last check. A replacement worker precaches the shell and waits for **New version available** or all controlled tabs to close. The menu checks [pending writes](../src/lib/app/pending-writes.ts) before activation and reload. The unload guard shares this check. Register a flush callback for queued edits, expose blocked or pending changes, and track writes that outlive their route.
