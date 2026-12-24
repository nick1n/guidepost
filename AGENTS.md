# Guidepost

Board game tools built with SvelteKit 3 and Svelte 5. See [setup](README.md), [project layout](docs/development.md#project-layout), and the [glossary](GLOSSARY.md).

## Read for your task

Read all matching guides and skills before editing. Project contracts take precedence over generic examples.

- For UI and accessibility, read [UI conventions](docs/ui-conventions.md). Use [UI refactor](.agents/skills/ui-refactor/SKILL.md) before UI-affecting refactors.
- For `.svelte`, `.svelte.ts`, and `.svelte.js`, use [Svelte code writer](.agents/skills/svelte-code-writer/SKILL.md) and [Svelte best practices](.agents/skills/svelte-core-bestpractices/SKILL.md).
- For collection, preferences, and persistence, read the [architecture](docs/kdm-architecture.md). Use [Dexie](.agents/skills/dexiejs/SKILL.md) for adapters and database work.
- For Effect, read [conventions](docs/effect-conventions.md), including the installed guidance, and use the [Effect skill](.agents/skills/effect/SKILL.md).
- For catalog work, read the [catalog guide](docs/kdm-catalog.md) and [workflows](docs/catalog-workflows.md). Use [catalog update](.agents/skills/kdm-catalog-update/SKILL.md) for store reviews.
- For campaign and sync design, read the [campaign proposal](docs/kdm-campaign-design.md).
- For builds, browser tests, and the service worker, read [development](docs/development.md). Use [PWA development](.agents/skills/pwa-development/SKILL.md) for worker and offline work.
- For test work, use [Vitest](.agents/skills/vitest/SKILL.md). For headless Chrome suites, use [Browser testing](.agents/skills/browser-testing/SKILL.md).

## Working rules

- While the site is in development, support only current site formats. Omit migrations, fallback readers, and compatibility shims for earlier site versions unless explicitly requested.
- Preserve unrelated edits, reviewed catalog facts, and the site's theme, copy, and interactions. Never reset the working tree wholesale.
- Use explicit UTF-8 for text I/O, including scripts and subprocesses. Check bulk diffs for Unicode damage. Omit em dashes and centered dots in user-facing output.
- Finish every image addition or edit with [lossless optimization](docs/development.md#image-assets). Run `pnpm images:optimize <files...>` on the finished PNGs before building or committing.
- Keep durable guidance in its existing guide and resolved bugs or check results in tests or PR descriptions.
- Catalog and news commands use local evidence by default. Every request, retry, and fallback requires `--fetch`. Keep personal workbook cells out of Git.
- Reuse schemas that fit. Before proposing a new field, read the schema, its readers and writers, and a comparable record. Identify the unmet requirement.
- Infer types where clear. Avoid redundant names and nested ternaries. Keep constants with their consumers and check `src/lib/constants.ts` before adding a constants module.

## Delegation

Always delegate suitable work to the lowest-cost capable subagent. Prefer `gpt-6.1-terra` low for mechanical work and `gpt-6.2-sol` low for bounded implementation or review. Keep architecture, concurrency, persistence, and subtle Effect work with the primary agent or `gpt-6.2-sol` at higher reasoning. Use available model IDs and explain exceptions. Give isolated agents a self-contained brief. The primary agent integrates and verifies the work.

## Required checks

- Always run `pnpm check` from the project root and run `pnpm format:check` or format touched files with project Prettier.
- Effect workflows or persistence require `pnpm test:run`.
- Catalog edits require `pnpm catalog:validate`. Catalog script changes also require `pnpm test:catalog`.
- Build, service worker, UnoCSS, or routing changes require `pnpm build`. For integration upgrades, follow the [artifact checks](docs/development.md#deployment-and-dependencies).
- Only [documented warnings](README.md#known-warnings) may be ignored.
