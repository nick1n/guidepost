# Guidepost changes for Tracks of Death v5

[Event 78](#event-78-and-great-game-hunter-bravado) | [Door 101](#the-door-to-the-other-side) | [Card titles](#card-titles) | [Shared artwork](#shared-artwork-and-card-backs) | [Implementation and checks](#implementation-and-checks)

Guidepost now lets players use Bravado and Pack 3 together, keeps The Door to the Other Side in the discard pile after fleeing, and gives Basic Hunt Event cards their own back. Five titles now match the printed cards, and six events share artwork across decks.

This companion to the [v4 to v5 release outline](tracks-of-death-v5.md) covers the app changes. The [card changelog](tracks-of-death-v5-changelog.md#card-index) accounts for the 695 edits across 183 cards. The Guidepost changes below add nothing to that total.

## Event 78 and Great Game Hunter Bravado

Previously, enabling Bravado replaced Pack 3's 78A and removed the option to add Great Game Hunter Camp. Guidepost now puts exactly one version of **Dead Great Game Hunter** in The Unknown Way and keeps both options when both settings are on.

| Pack 3, Shifting Plains | Bravado | Card in The Unknown Way                                          | Available options      |
| ----------------------- | ------- | ---------------------------------------------------------------- | ---------------------- |
| Off                     | Off     | [Basic 78](../static/kdm/hunts/ccg/ccg-78.png)                   | Original event         |
| Off                     | On      | [Basic 78 with Bravado](../static/kdm/hunts/ccg/ccg-78-beta.png) | Great Game Crossbow    |
| On                      | Off     | [78A](../static/kdm/tracks/78A.png)                              | Great Game Hunter Camp |
| On                      | On      | [78A with Bravado](../static/kdm/tracks/78A-beta.png)            | Crossbow and Camp      |

- **Resolve.** On either Bravado card, the event revealer who declines to investigate can take the Great Game Crossbow once per campaign or roll again. With Pack 3 enabled, a 10+ investigation still offers **Add 137** to put [Great Game Hunter Camp](../static/kdm/tracks/137.png) in The Monster's Trail.
- **Settings.** Selecting Pack 3 changes the [Tracks settings](../src/lib/kdm/tracks/ui/TracksSettings.svelte) preview to "adds the Great Game Crossbow option to 78A". Clearing Pack 3 restores the description for Basic 78. The separate [Hunt Events settings](../src/lib/kdm/hunt/ui/HuntSettings.svelte) keep the Basic description.
- **Reader.** Draws and card index previews use the artwork for the current settings. Toggling Bravado preserves the card's position, including when it is waiting to be revealed or has already been discarded.
- **Tracker export.** Guidepost marks the corresponding 78 or 78A box and lists Bravado among the enabled promos even when the deck uses the combined 78A.

## The Door to the Other Side

[101, The Door to the Other Side](../static/kdm/tracks/101-other-side.png) still prompts for **Resolve**. Guidepost previously required archiving the card even when the survivors fled. The player can now record either outcome.

| What the survivors did | Choose in Resolve | Where the card goes                           |
| ---------------------- | ----------------- | --------------------------------------------- |
| Fled                   | **No change**     | Stays in the discard pile                     |
| Investigated           | **Archive 101**   | Leaves the active deck and enters the archive |

The Door to Destiny and The Door to Madness still require archiving.

## Card titles

Five titles in the [Tracks card list](../src/lib/kdm/tracks/data/cards.json) now match the artwork. The card IDs and event links stayed the same.

| Card     | Previous title                | Corrected title                                               |
| -------- | ----------------------------- | ------------------------------------------------------------- |
| Basic 15 | Man-trap                      | [Man-Trap](../static/kdm/hunts/ccg/ccg-15.png)                |
| Basic 75 | Oops                          | [Oops!](../static/kdm/hunts/ccg/ccg-75.png)                   |
| 24A      | Food From the Mouth of Others | [Food from the Mouth of Others](../static/kdm/tracks/24A.png) |
| 62A      | Spaces Between the Rocks      | [Space Between the Rocks](../static/kdm/tracks/62A.png)       |
| 79A      | Dying Prospector              | [Dying Small Prospector](../static/kdm/tracks/79A.png)        |

## Shared artwork and card backs

The [Basic Hunt Event back](../static/kdm/hunts/ccg/ccg-back.png) now reads "- Hunt Events -", centered using the original lettering. The [Tracks of Death back](../static/kdm/tracks/back.png) keeps the original "Tracks of Death" artwork. Previously, both readers used the same back.

Guidepost removed eight duplicate PNGs from `static/kdm/tracks/` and their eight image overrides. Each event keeps its deck assignment and now uses the linked image from the Basic collection.

| Event                                                   | Retired Tracks files                            | Artwork retained                                                                             |
| ------------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [10, Harvester](../static/kdm/hunts/ccg/ccg-10.png)     | `10.png`                                        | Ribbonless card                                                                              |
| [37, Lost](../static/kdm/hunts/ccg/ccg-37.png)          | `37-path.png`, `37-trail.png`, `37-unknown.png` | Ribbonless illustration and dice with the new subtitle "- all tracks -"                      |
| [48, Death Wager](../static/kdm/hunts/ccg/ccg-48.png)   | `48.png`                                        | Ribbonless card                                                                              |
| [53, Mask Salesman](../static/kdm/hunts/ccg/ccg-53.png) | `53.png`                                        | Ribbonless card with the revised line break. The card changelog counts that correction once. |
| [63, Feet](../static/kdm/hunts/ccg/ccg-63.png)          | `63.png`                                        | Ribbonless card with both text corrections                                                   |
| [99, Portcullis](../static/kdm/hunts/ccg/ccg-99.png)    | `99.png`                                        | Ribbonless card                                                                              |

**Lost still has three independent copies.** The Beaten Path, The Monster's Trail, and The Unknown Way use the same image but keep separate entries, `37/path`, `37/trail`, and `37/unknown`. Drawing one copy leaves the other two decks untouched.

The [deck selection artwork references](tracks-of-death.md#deck-selection-artwork-candidates) now point to the shared images for Death Wager, Harvester, and Portcullis.

## Implementation and checks

### Reader and promo selection

The [expansion definition](../src/lib/kdm/hunt-cards/expansions.ts) now accepts a `packVariant` with a pack card ID and an option name. For Bravado, those values are `78A` and `Great Game Crossbow`. The [card selector](../src/lib/kdm/tracks/cards.ts) reuses the existing suffix convention, just as Devil Satan uses `-devil`. Appending `-beta` produces `78A-beta.png` while preserving 78A's identity, requirements, and outcomes. The [architecture guide](kdm-architecture.md#hunt-events-and-tracks-of-death) documents this convention.

The [game state](../src/lib/kdm/tracks/game.svelte.ts) selects artwork for the current configuration and reports enabled promos independently of the card shown. The [card controls](../src/lib/kdm/tracks/ui/controls.svelte.ts) now track the card button reactively so the flip controls use the current button.

### Inventory and verification

- **Artwork.** The v4 collection contained 282 card images. Adding the combined 78A and removing eight duplicates brought the total to 275, excluding the two deck backs. The 183 cards in the card changelog plus the Guidepost-only subtitle on Lost account for 184 changed or added card images.
- **Transcriptions.** The [two-pass proofread](tracks-of-death-v5-changelog.md#review-and-verification) covered 104 Basic cards and 171 Tracks cards, including alternate versions and the reverse of Golden Ember. The local index at `local-data/Tracks of Death/card-text.md` links to the transcripts. The accompanying `card-text-images.tsv` records each card's PNG path, transcript, and file hash. The Fen and Kekasi alternatives were outside this review.
- **Game entries.** The [Resolve audit](tracks-of-death.md#resolve-audit) covers 274 entries, including three entries for Lost. Of these, 118 can require a decision. All 137 event references still lead to the same destinations, including 111 replacement targets, 15 additions, and 11 follow-ups.
- **Automated coverage.** [Card tests](../test/client/tracks/cards.test.ts) check separate backs, 1122 × 1797 PNG dimensions, and matching event families and tracks for promo variants. [Game tests](../test/client/tracks/game.test.ts) cover the Bravado combinations, Camp, deck position, pending draws, discards, tracker reporting, and both Door outcomes.
- **Browser coverage.** Tests check [retrying the shared Harvester image](../test/browser/hunt.test.mts), [switching the Bravado description as Pack 3 changes](../test/browser/tracks.test.mts), and [showing the combined 78A with Resolve available](../test/browser/tracks-records.test.mts).

### Revision history and credits

Three commits in the [v4 to v5 history](tracks-of-death-v5-changelog.md#revision-history) changed Guidepost's application code or card data.

| Commit     | Guidepost changes                                                                                                               |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `4b3675f3` | Combined 78A support, settings, reader controls, tracker reporting, Door resolution, separate backs, and four title corrections |
| `9551dc80` | Shared artwork, the Lost subtitle, removal of eight duplicates, and updated artwork references                                  |
| `cd77db67` | Corrected the capitalization of "from" in the 24A listing. The card already had the correct title.                              |

The **Guidepost maintainer** directed the revision and made the final rules and editorial decisions. **OpenAI Codex (GPT-6.3 Astra)** implemented the app changes, updated the artwork and tests, maintained the transcriptions, and compiled this changelog. Additional GPT-6.3 Astra reviewers checked the wording and artwork.
