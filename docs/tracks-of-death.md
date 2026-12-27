# Tracks of Death

[Tracks of Death](https://guidepost.gg/kdm/tracks/) saves three Hunt decks for one settlement. Draw when instructed to roll on the Hunt Event Table. Handle the board, revealer, dice, and timing at the table.

See [v5 changes](tracks-of-death-v5.md), the [card index](tracks-of-death-v5-changelog.md#card-index), and [Guidepost changes](tracks-of-death-v5-guidepost.md).

## Navigation and controls

Choose a deck to resume its staged draw or last revealed event. Renaming the settlement preserves the save. Hold or shake a deck to shuffle its discards back in.

| Action                                                          | Keyboard            |
| --------------------------------------------------------------- | ------------------- |
| Select The Beaten Path, The Monster's Trail, or The Unknown Way | `1`, `2`, `3`       |
| Draw or resolve the current event                               | `D` or `R`          |
| Flip the card                                                   | Left or right arrow |
| Return to deck selection                                        | Up or down arrow    |
| Open the card index or guide                                    | `/` or `?`          |
| Undo                                                            | `Ctrl+Z`            |

The **Card index** searches by number or title and lets you preview cards and review outcomes. The **Hunt log** shows recent draws across decks, newest first, including skipped and face-down cards. Undoing a draw removes its entry.

Card links such as `/kdm/tracks/#/02A` preserve leading zeros and accept lowercase letters. Use `#/37/path` to distinguish copies of Lost and a door-specific ID for 101. Named cards use stable slugs. Links restore a matching live draw or open a read-only reference. Opening links and navigating Back never change decks.

## Settings

**Apply** saves packs and deck-only options together. **Cancel changes** discards the draft. Gregalope CE, Devil Satan, and Great Game Hunter Bravado share [Hunt preferences](../src/lib/kdm/hunt-cards/expansions.ts) and save immediately. Tracks uses its own artwork regardless of the Hunt Events artist.

- **Mark owned items** adds eligible expansions, pillars, and promos without clearing manual choices or changing packs. Gambler's Chest covers Arc Survivors and Scout. Combined options require every item.
- Packs 1, 3, and 4 enable their own replacement families. Packs 2 and 5 share expansion choices. Only Pack 2 defaults on when owned expansions are preselected. See [pack definitions](../src/lib/kdm/tracks/data/packs.json).
- Devil Satan enables 85A with Pack 4. [Pack 3 and Bravado](tracks-of-death-v5-changelog.md#great-game-hunter) determine the single version of event 78. Changing artwork preserves deck position.
- Omit enabled optional events from board setup. Dead Warrior joins The Beaten Path, Baby and the Sword and Object of Desire join The Monster's Trail, and Sword in the Stone joins The Unknown Way.
- **Reset decks** clears gameplay and history after confirmation, keeping the name and settings. Export first to keep a printable record.

## Deck rules and saved state

Each physical copy has one location and a stable [card ID](../src/lib/kdm/tracks/data/cards.json) independent of code or artwork. The three Lost cards share an image but move independently.

1. **Build.** Replace enabled originals with A. Reserve later variants, secrets, and consequences. Shuffle new draws into their tracks without reordering unrelated cards. Replacements for used cards stay used until reshuffle.
2. **Change packs.** Restore displaced originals to the appropriate piles. Keep evolution, archives, and records. Unlock removed secrets again after re-enabling. Resolve pending records before applying changes.
3. **Draw.** Move the card to the used pile immediately and stage it face down. Drawing again skips it. Tap or swipe to flip. First reveal activates the event. Flips stay in memory until the next save and add no undo steps. Retry the same draw if its image fails.
4. **Resolve.** Record deck changes or tracker results before switching decks or drawing again. Choose **No change** for an unmet condition. Closing the dialog leaves the decision open. Keep displaced variants separate from permanent archives.
5. **Follow up.** Treat 73 part two as another face. Preserve a linked event's source position and return to its parent unless instructed otherwise. Following a link never adds a copy.
6. **Undo.** Keep up to 30 actions per deck. Restore order, records, and displayed card together. Shuffles belong to the shuffled deck. Settings and multi-deck outcomes undo together after newer affected actions. Undoing a required record reopens Resolve.

Save related changes atomically in the [shared database](kdm-architecture.md#shared-database-lifecycle) before animation. Include ordered piles, configuration, active versions, records, discard destinations, selection, draw and face, links, pending requirements, and history. Reject stale or duplicate writes and retain the last confirmed state on failure.

## Export

Generate a printable two-page PDF locally from one saved snapshot using the two standalone Hunt Event Tracker sheets. No import.

The blank sheets and PDF checkmarks use the same [print layout](../src/lib/kdm/tracks/export/sheet-layout.ts). After changing the pack inventory, printed labels or layout, regenerate both PNGs from the original sheets in `local-data/Tracks of Death` and verify the export against them. Run from the project root with Chrome installed.

```sh
node scripts/generate-tracks-sheets.mts
pnpm images:optimize static/kdm/tracks-sheets/page-1.png static/kdm/tracks-sheets/page-2.png
pnpm test:browser tracks-export.test.mts --url http://localhost:5173
```

- Fill the settlement name, events 01-50 on page 1, and pack checklist and events 51-100 on page 2.
- Mark active versions in both draw and used piles. Exclude displaced and archived versions. Distinguish the three Lost cards, the doors and the selected Gregalope.
- Check active events and include the current deck for active Dream Spectre and recorded values. Include Pack 4 and Pack 5 selections, 86A resources and enabled promos. Where the original sheets lack boxes, use compact labeled notes on the same page.

## Pack 5. Additional Events

Pack 5 adds up to ten unnumbered events to each track without replacing numbered cards. Enable **Pack 5** in Settings and select the expansions, pillars, and promos you use. Each event needs all the options in its row. **None** means Pack 5 alone is enough.

The [card list](../src/lib/kdm/tracks/data/cards.json) follows the filename and banner when the subtitle disagrees. Two [Pack 5 cards](tracks-of-death-v5-changelog.md#pack-5) share names with numbered events.

- Bog of Stench belongs to The Monster's Trail. [131](../static/kdm/tracks/131.png) has a different roll table and joins The Beaten Path through [55A Mudslide](../static/kdm/tracks/55A.png).
- Overgrown Ruins calls 82. The separate numbered chain goes from [82A Consuming Grass](../static/kdm/tracks/82A.png) to [82B Overgrown Ruins](../static/kdm/tracks/82B.png).

### The Beaten Path (green)

| Event                | Requires               |
| -------------------- | ---------------------- |
| Ash and Smoke        | Arc Survivors pillar   |
| Bleeding Critter     | None                   |
| Bug Collector        | Flower Knight          |
| Firenado             | None                   |
| Frozen Bundle        | Pillar - Fade          |
| Golden Dagger        | Early Survivor - Zelda |
| Plain of Agony       | None                   |
| Salt Lake            | Sunstalker             |
| The Doll             | Doll                   |
| The Trinket Creature | None                   |

### The Monster's Trail (blue)

| Event                 | Requires                 |
| --------------------- | ------------------------ |
| Bog of Stench         | Frogdog and Scout pillar |
| Crab Spider Migration | Arc Survivors pillar     |
| Exquisite Aroma       | Lunar Twilight Knight    |
| Obsidian Shards       | Scout pillar             |
| Overgrown Ruins       | Flower Knight            |
| Quivering Eye         | None                     |
| Steam Vent            | None                     |
| Thoughts of What Was  | None                     |
| Tolosh Lagoon         | None                     |
| Vermin Swarm          | Arc Survivors pillar     |

### The Unknown Way (red)

| Event                      | Requires                            |
| -------------------------- | ----------------------------------- |
| Bathhouse                  | None                                |
| Burial Chamber of the Hero | Before the Wall and Beyond the Wall |
| Dark Vibrations            | Spidicules                          |
| Figure in the Mist         | Arc Survivors pillar                |
| Forgotten Larder           | Arc Survivors pillar                |
| Moth Shambler              | None                                |
| Secret Tunnel              | None                                |
| Star Scale                 | Dragon King                         |
| The Facestealer            | None                                |
| The Nightmare Door         | Slenderman                          |

## Resolve audit

Guidepost asks you to **Resolve** an event when it can change a deck, lead to another event, or require a tracker entry. The [inventory test](../test/client/tracks/game.test.ts) checks each entry separately. The totals include variants, secrets, promos, and linked events across all settings, so they exceed the starting deck sizes.

| Set             | Entries | Can require Resolve |
| --------------- | ------: | ------------------: |
| Base and promos |     108 |                   3 |
| Pack 1          |      35 |                  33 |
| Pack 2          |      36 |                  29 |
| Pack 3          |      42 |                  31 |
| Pack 4          |      23 |                  21 |
| Pack 5          |      30 |                   1 |
| Total           |     274 |                 118 |

Skip additions already in play or permanently archived. These events have special rules.

- **Evolution.** 02A can skip to C. 50B returns to A. Apply all three Labyrinth insertions from 70A together. 24A changes only on 10+, while 24B returns to 24A.
- **Records.** Keep the 20A pickaxe flag independent of reaching 20B. Record the survivor on 50B for 50A. Save up to two resource types on 86A, one per resource. Show counts and clear them when 86B returns to 86A. Prompt separately for the Hours Ring on 69A.
- **Doors.** Fleeing The Door to the Other Side leaves 101 discarded. Investigating archives it. Destiny and Madness require archiving.
- **Combined results.** 32B, 40B, 41B and 90C return to A even when adding a secret. 80A can add 139, replace itself with 80B or do both. Baby and the Sword can resolve 10 with or without archiving the promo.
- **Placement.** Roll for 000 and put the same copy in the indicated deck. The 18 family randomly selects another enabled variation. Pack 2's variants enter through Pack 3's 18A. For 35B, use 35C until permanently removed, then 35A. Both branches of 35C restore 35A.
- **Clearing records.** 06A can erase or replace its disorder. Hanging a lantern on 19A saves the gear with 19B. Only the extinguished result erases it when returning to 19A. Recovery on 20B clears the archived pickaxe. Returning the survivor on 50A clears the name recorded on 50B.
- **Links.** 39B can call 143 even with Pack 3 disabled. Pack 5 Overgrown Ruins calls 82, using 82A with Pack 4. Treat permanent removal of 82B as returning the slot to 82A and blocking future changes to 82B. This is inferred from the instruction to ignore future replacements. 45B links to 45A Jagged Valley.
- **Manual play.** Draw again for random event instructions. Handle Hunt Board spaces on 60 and 60A, survivor effects, settlement event decks and the Portcullis Key on 79, 79A and 99 at the table.
- **Flower Knight.** Refusing the offer on 144 adds the Ancient Keeper to the quarry list and archives 144. If the survivors lose that showdown, add 135 Fallen Flower Warrior to The Monster's Trail (Tracks of Death, page 159, Showdown: The Ancient Keeper, Aftermath, Defeat). The app does not track this showdown result. Neither card starts in a deck.
- **Open question.** No reviewed source identifies the trigger for 144. The card excludes People of the Bloom campaigns. Its conditional archive is included in the inventory.
