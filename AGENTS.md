# Guidepost

[Setup](README.md#run-locally) | [Project layout](docs/development.md#project-layout) | [Glossary](GLOSSARY.md)

## Read for your task

Read all matching guides and skills before editing. Project conventions take precedence over generic examples.

- Read [UI conventions](docs/ui-conventions.md) for UI and accessibility. Use [UI refactor](.agents/skills/ui-refactor/SKILL.md) before UI refactors.
- Use [Svelte code writer](.agents/skills/svelte-code-writer/SKILL.md) and [best practices](.agents/skills/svelte-core-bestpractices/SKILL.md) for `.svelte`, `.svelte.ts`, and `.svelte.js`.
- Read [architecture](docs/kdm-architecture.md) for collection, preferences, and persistence. Use [Dexie](.agents/skills/dexiejs/SKILL.md) for adapters and databases.
- For Effect, follow [conventions](docs/effect-conventions.md), installed guidance, and the [Effect skill](.agents/skills/effect/SKILL.md).
- Read [catalog rules](docs/kdm-catalog.md) and [workflows](docs/catalog-workflows.md) for catalog work. Use [catalog update](.agents/skills/kdm-catalog-update/SKILL.md) for store reviews.
- Read the [proposal](docs/kdm-campaign-design.md) for campaign and sync design.
- Read [development](docs/development.md) for builds, browser tests, and the service worker. Use [PWA development](.agents/skills/pwa-development/SKILL.md) for worker and offline work.
- Use [Vitest](.agents/skills/vitest/SKILL.md) for tests and [browser testing](.agents/skills/browser-testing/SKILL.md) for headless Chrome.

## Working rules

- During development, support current site formats only. Add migrations or compatibility code only on request.
- Preserve unrelated edits, reviewed catalog facts, theme, copy, and interactions. Never reset the whole working tree.
- Specify UTF-8 for text I/O, including scripts and subprocesses. Check bulk diffs for Unicode damage. Omit em dashes and centered dots in user-facing output.
- [Optimize every new or edited image losslessly](docs/development.md#image-assets) before building or committing. Run `pnpm images:optimize <files...>` on finished PNGs.
- Keep lasting guidance in its existing guide. Record fixes and check results in tests or PRs.
- Catalog and news commands default to local evidence. Require `--fetch` for every request, retry, and fallback. Keep personal workbook cells out of Git.
- Reuse schemas. Before proposing a field, inspect the schema, readers, writers, and a comparable record. Explain the gap.
- Infer clear types. Avoid redundant names and nested ternaries. Keep constants near consumers and check `src/lib/constants.ts` before adding a constants module.

## Delegation

Always delegate suitable work to the lowest-cost capable agent. Prefer `gpt-6.1-terra` low for mechanical tasks and `gpt-6.2-sol` low for bounded implementation or review. Keep architecture, concurrency, persistence, and subtle Effect work with the primary agent or higher-reasoning `gpt-6.2-sol`. Use available model IDs and explain exceptions. Give isolated agents self-contained briefs. The primary agent integrates and verifies.

## Required checks

Run `pnpm check` from the root and either `pnpm format:check` or project Prettier on touched files. Only [documented warnings](docs/development.md#known-warnings) may be ignored.

- Run `pnpm test:run` for Effect workflows or persistence.
- Run `pnpm catalog:validate` for catalog edits. For catalog scripts, also run `pnpm test:catalog`.
- Run `pnpm build` for build, service worker, UnoCSS, or routing changes. For integration upgrades, follow the [artifact checks](docs/development.md#deployment-and-dependencies).
