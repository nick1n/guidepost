# Guidepost

[Guidepost](https://guidepost.gg/) is a collection of board game tools you can use in your browser.

## Kingdom Death: Monster

- Track what you own or want in [Collection](https://guidepost.gg/kdm/collection/), compare editions, and see what each box includes.
- Roll on the [Hunt Events](https://guidepost.gg/kdm/hunt/) table and share individual event cards.
- Draw from three decks and record outcomes in [Tracks of Death](https://guidepost.gg/kdm/tracks/).
- Make, share, and save gear-sized cards with the [Reference Card Editor](https://guidepost.gg/kdm/edit/).

Guidepost saves your collection, decks, and card draft in your browser. See [Using Guidepost](docs/using-guidepost.md) for offline play, backups, and sharing.

## Other games

Print [reference cards for The King's Dilemma](https://guidepost.gg/kings-dilemma/reference-cards/) or draw [Legends cards for Heat: Pedal to the Metal](https://guidepost.gg/heat/legends/).

## Run locally

Install Git, Node.js 26, and pnpm 12 (`npm install --global pnpm@12`).

```bash
git clone https://github.com/nick1n/guidepost.git
cd guidepost
pnpm install
pnpm dev
```

Open the local URL printed by `pnpm dev`.

## Contribute

Guidepost uses SvelteKit, Svelte, and TypeScript, with Effect for workflows and Dexie for browser storage.

- [Development](docs/development.md) covers the project layout, commands, and deployment.
- [AGENTS.md](AGENTS.md) lists conventions and required checks.
- The [catalog workflows](docs/catalog-workflows.md) explain how to update the Kingdom Death catalog.

[Report a bug or suggest a feature](https://github.com/nick1n/guidepost/issues).

## Credits

- **Tracks of Death** by the [CCG Team](https://docs.google.com/spreadsheets/d/1hBB4sGEFVuzstsZvY0nyNlw1ocXa7y5wZNzCXJdAAwY/edit?gid=1415263086#gid=1415263086&range=A27) and its [contributors](https://guidepost.gg/credits/#tracks-of-death).
- **Alternative Basic Hunt Event cards** by [Fen](https://www.patreon.com/cw/FenPaints) and [Kekasi](https://boardgamegeek.com/filepage/255740/kdm-15-hunt-event-reference-cards).
- **The King's Dilemma** reference cards based on the originals by [Ben F. (@nosewhoknows)](https://boardgamegeek.com/filepage/218075/reference-cards-for-setup-symbols-voting-game-phas).
- **Heat: Pedal to the Metal** Legends cards by [Andras Madarasz (@valiante)](https://boardgamegeek.com/filepage/254401/funmade-legends-cards-for-10-ai-cars).

If I've missed anyone in the credits, please let me know or [open an issue](https://github.com/nick1n/guidepost/issues/new).

## License

Original Guidepost code is licensed under [AGPL-3.0-only](LICENSE). Third-party materials retain their owners' rights and licenses. See [third-party notices](THIRD_PARTY_NOTICES.md).

Guidepost is an unofficial fan project. It is unaffiliated with Adam Poots Games and other referenced publishers and receives no endorsement or sponsorship from them.
