# Guidepost changes for Tracks of Death v5

[Release overview](tracks-of-death-v5.md) | [Card changes](tracks-of-death-v5-changelog.md) | [Deck rules](tracks-of-death.md)

[Guidepost](https://guidepost.gg/kdm/tracks/) saves three Hunt decks for your settlement. Version 5 changes how the app handles two events, Dead Great Game Hunter and The Door to the Other Side.

## Event 78 and Great Game Hunter Bravado

Previously, enabling Bravado replaced Pack 3's event 78A and removed the option to add Great Game Hunter Camp. Guidepost now selects [one version of event 78](tracks-of-death-v5-changelog.md#great-game-hunter) for The Unknown Way. With both options enabled, the survivor who declines to investigate can take the Great Game Crossbow once per campaign or roll again. If they investigate and roll 10+, choose **Add 137** to put Great Game Hunter Camp in The Monster's Trail.

Changing Bravado keeps the card in place, including pending draws and discards. The tracker marks 78 or 78A and lists Bravado separately.

## The Door to the Other Side

When resolving [101](../static/kdm/tracks/101-other-side.png), choose **No change** after fleeing to leave the card in the discard pile. Choose **Archive 101** after investigating to remove it from play. The Door to Destiny and The Door to Madness still require archiving.

## Card titles

Five titles in the [card list](../src/lib/kdm/tracks/data/cards.json) now match the printed cards. IDs and links are unchanged.

| Card     | Previous title                | Corrected title                                               |
| -------- | ----------------------------- | ------------------------------------------------------------- |
| Basic 15 | Man-trap                      | [Man-Trap](../static/kdm/hunts/ccg/ccg-15.png)                |
| Basic 75 | Oops                          | [Oops!](../static/kdm/hunts/ccg/ccg-75.png)                   |
| 24A      | Food From the Mouth of Others | [Food from the Mouth of Others](../static/kdm/tracks/24A.png) |
| 62A      | Spaces Between the Rocks      | [Space Between the Rocks](../static/kdm/tracks/62A.png)       |
| 79A      | Dying Prospector              | [Dying Small Prospector](../static/kdm/tracks/79A.png)        |

## Shared artwork and card backs

[Basic Hunt Events](../static/kdm/hunts/ccg/ccg-back.png) and [Tracks of Death](../static/kdm/tracks/back.png) now have distinct backs. Six events reuse Basic artwork, replacing eight duplicate Tracks images.

| Event                                                   | Retired Tracks images                           |
| ------------------------------------------------------- | ----------------------------------------------- |
| [10, Harvester](../static/kdm/hunts/ccg/ccg-10.png)     | `10.png`                                        |
| [37, Lost](../static/kdm/hunts/ccg/ccg-37.png)          | `37-path.png`, `37-trail.png`, `37-unknown.png` |
| [48, Death Wager](../static/kdm/hunts/ccg/ccg-48.png)   | `48.png`                                        |
| [53, Mask Salesman](../static/kdm/hunts/ccg/ccg-53.png) | `53.png`                                        |
| [63, Feet](../static/kdm/hunts/ccg/ccg-63.png)          | `63.png`                                        |
| [99, Portcullis](../static/kdm/hunts/ccg/ccg-99.png)    | `99.png`                                        |

Each deck still has its own copy of **Lost**. Drawing one leaves the other two in place.

## How the counts fit together

- **275 card images.** Version 4 had 282. Adding the combined 78A and removing eight duplicates leaves 104 Basic and 171 Tracks images. This count excludes deck backs and the Fen and Kekasi sets.
- **184 images changed or added.** The [v5 card changelog](tracks-of-death-v5-changelog.md#card-index) covers 183 cards. Guidepost also added the “all tracks” subtitle to Lost. That extra change is separate from the 695 edits in the changelog.
- **274 game entries.** The three copies of Lost share one image, so the entries use 272 distinct images by default. The other three are [Golden Ember's reverse](../static/kdm/hunts/ccg/ccg-73-back.png), the [Devil Satan variant of 85](../static/kdm/hunts/ccg/ccg-85-devil.png), and [78A with Bravado](../static/kdm/tracks/78A-beta.png). Of the 274 entries, [118 can require Resolve](tracks-of-death.md#resolve-audit).
