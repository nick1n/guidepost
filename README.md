# Guidepost

Guidepost is a personal hub for board game companion tools.

[Open Guidepost](https://guidepost.gg/) in your browser and pick a tool from the home page.

## Kingdom Death: Monster tools

- In **Collection**, look up products, compare editions, and mark what you own or want. See which game contents come with the products you own, and import or export your collection as a spreadsheet.
- In **Hunt**, draw event cards, choose the artwork, and share a link to a card.
- **Showdown** is still a work in progress. Try it to track survivor turns during the first story's showdown.
- In the **Reference card editor**, make your own card and save it as an image.

Guidepost saves your collection and card draft in your browser. Visit the collection once while online to make the catalog available offline. For more tips, see [Using Guidepost](docs/using-guidepost.md).

## Run locally

You'll need Git, Node.js 26, and pnpm 12. If you have Node.js but still need pnpm, run `npm install --global pnpm@12` in a terminal. The exact pnpm version is in [package.json](package.json).

Clone the repo, install the dependencies, and start the app.

```bash
git clone https://github.com/nick1n/guidepost.git
cd guidepost
pnpm install
pnpm dev
```

If you've already cloned the repo, open a terminal in that folder and run `pnpm install` and `pnpm dev`. Open the address printed by `pnpm dev` in your browser.

If PowerShell blocks `npm` or `pnpm`, use `npm.cmd` or `pnpm.cmd` in the same commands.

## Contribute

The site uses SvelteKit, Svelte, and TypeScript, with Effect for workflows and Dexie for browser storage. Start with the [development guide](docs/development.md#project-layout) to find your way around the code. Use [AGENTS.md](AGENTS.md) for project conventions and required checks.

- Run `pnpm check` to check types and Svelte components, or `pnpm test:run` to run the Vitest suite once. See [common commands](docs/development.md#commands) for more.
- The [Kingdom Death catalog](static/kdm/catalog/data.json) is the source for products and editions. See the [glossary](GLOSSARY.md) for terms and the [catalog workflows](docs/catalog-workflows.md) for how to make updates.
- The [campaign proposal](docs/kdm-campaign-design.md) describes the planned Kingdom Death campaign tools and account sync.

[Report a bug or suggest a feature](https://github.com/nick1n/guidepost/issues).

## Known warnings

Keep the `@unocss/svelte-scoped` patch until upstream fixes source maps, SvelteKit hook registration, and streamed HTML checks. See [artifact checks](docs/development.md#deployment-and-dependencies) for integration upgrades.

The CSS validator may report `Unknown property: 'corner-shape'` in [AttackProfile.svelte](src/lib/kdm/showdown/ui/AttackProfile.svelte).
Supporting browsers use `corner-shape: squircle`; others keep the `border-radius` fallback. Investigate other warnings separately.

## License and credits

Original Guidepost source code is licensed under [AGPL-3.0-only](LICENSE). Third-party materials retain their owners' rights and licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Guidepost is an unofficial fan project, unaffiliated with Adam Poots Games or other referenced publishers, and is not endorsed or sponsored by them.
