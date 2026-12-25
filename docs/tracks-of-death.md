# Tracks of Death

[Tracks of Death](../src/routes/kdm/tracks/+page.svelte) has its own homepage entry beside Hunt Events. Players choose a deck, draw when instructed to roll on the Hunt Event Table, and record only what affects later play. The table handles the board, revealer, rolls and switch timing. Save one settlement locally.

## Navigation

The [menu drawer](../src/lib/app/menu/SiteMenu.svelte) offers a settings shortcut for the current page. [Standard settings](../src/lib/kdm/hunt/ui/HuntSettings.svelte) update the URL only on the Hunt Events page.

| URL                               | Destination                                                                       |
| --------------------------------- | --------------------------------------------------------------------------------- |
| `/kdm/hunt/` and `/kdm/hunt/#/99` | Standard Hunt. Preserve existing dice, Random, artwork and face links.            |
| `/kdm/tracks/`                    | Settlement and deck selection.                                                    |
| `/kdm/tracks/#/02A`               | Tracks card. Preserve leading zeros and accept lowercase letters.                 |
| `/kdm/tracks/#/37/path`           | Disambiguate the three Lost cards. Use the same approach for the three 101 doors. |

Accept 000, 100 and stable slugs for named cards. Prompt for ambiguous codes and offer a return to Tracks for unknown ones. Restore a matching live draw with its saved face, otherwise open a read-only reference. Replace the hash with the card URL on draw and undo. Opening a link or using browser Back never changes a deck.

## Settlement screen

Show the editable settlement name at the top, three large stacked deck buttons and **Settings** and **Menu** at the bottom. Renaming preserves the save. Settings opens the same panel as the Tracks gear.

Use centered icons and a single visible card edge at rest. On hover, fan the two cards behind the deck and pulse the matching page glow. Make the pulse slow and subtle for The Beaten Path, faster and stronger for The Monster's Trail, and strongest for The Unknown Way. With reduced motion, keep the glow steady and the cards stacked.

On narrow screens, stack the decks vertically, place the remaining count at the top left, and fade artwork beneath the centered text. On wide screens, show the decks side by side with the count below the text.

Show a discard count only when the deck has cards to shuffle back in. Place it at the top right on narrow screens. On wide screens, place it beside the remaining count or at the top left when “Resolve current event” replaces that count.

| Deck                | Button description                               | Icon                |
| ------------------- | ------------------------------------------------ | ------------------- |
| The Beaten Path     | Familiar ground. Strangers in the lantern light. | Green lantern       |
| The Monster's Trail | Follow the quarry. Risk an ambush.               | Blue crossed swords |
| The Unknown Way     | Rare treasures await those who survive.          | Red eye             |

## Card reader

Keep Hunt's centered card, glow, flip and slide animations, pinch zoom, loading and retry behavior. Use one footer row for deck selection, Draw, Undo and Menu.

- **Deck selector** shows the KD lantern deck icon in the selected track color and the remaining count. Tap, swipe up, press slash or use up/down arrows to return directly to the settlement screen. Reopening a deck restores its face-down draw or last revealed event and saved face. Before the first draw, show the deck name and remaining count. Keep Draw in the footer.
- **Draw** deals one card face down and immediately moves it to the discard pile. Drawing again skips the unseen event and deals the next card. R does the same when enabled. Tap, swipe horizontally or use left/right arrows to flip. The first flip activates the event. Flips stay in memory without saving or adding undo steps. Reloading restores the face captured by the last save. Ignore repeated keys and suppress shortcuts in dialogs.
- **Resolve** replaces Draw when a revealed event can change the decks or needs a record. Choose the applicable outcome, or select No change for a conditional result that did not occur. Closing the modal leaves the decision open. Resolve the event before switching decks or drawing again.
- **Undo** reverses the selected deck's last action, including its pile order, records and displayed card. Keep up to 30 actions per deck. Shuffles belong to the shuffled deck. Undo settings across the settlement and keep multi-deck outcomes together. Undo newer changes to affected decks first. Undoing a required record restores Resolve. Disable while saving or when no action is available.
- **Card index** opens from the bottom-left corner of deck selection. Search by number or title, review recorded outcomes, edit eligible recent draws, or read the guide. Previewing a card does not draw it or record an outcome.
- **Hunt log** lists draws from all decks newest first, with the local date and time of each draw. Face-down and skipped cards count. Flips leave the order unchanged. Undoing a draw removes its entry.

## Settings

Apply pack and deck-only promo changes together. Cancel discards the draft. The three shared Hunt options save immediately on either page.

| Pack                 | Behavior                                                                                                 |
| -------------------- | -------------------------------------------------------------------------------------------------------- |
| 1. Hunter's Tales    | Unchecked by default. Apply Pack 1 replacements when enabled.                                            |
| 2. Expanded Horizons | Enable Expanded Horizons for the selected expansions. Defaults on when owned expansions are preselected. |
| 3. Shifting Plains   | Independent checkbox, off by default.                                                                    |
| 4. Strange Lands     | Independent checkbox, off by default. Include its 23 event cards across 12 families.                     |
| 5. Additional Events | Off by default. Include eligible additions by deck, expansion and campaign pillar.                       |

Each expansion has one checkbox shared by Packs 2 and 5. **Mark owned items** adds owned expansions, pillars and promos without clearing manual choices or changing event packs. Gambler's Chest covers Arc Survivors and Scout. Combined options require every listed item.

- **Artwork** always uses the bannered alternate when available, otherwise the regular face. No Tracks art setting.
- **Gregalope CE**, **Devil Satan** and **Great Game Hunter Bravado** share [Hunt preferences](../src/lib/kdm/hunt-cards/expansions.ts), including collection defaults and overrides. Standard retains its CCG restriction. Tracks uses its own 38 face regardless of Standard's artist. Preserve the card's position.
- **Promo alternates** use the settlement’s Promo/CE Events settings. Devil Satan enables 85A Test of Courage with Pack 4. Great Game Hunter Bravado replaces 78 or Pack 3’s 78A in The Unknown Way. Only 78A can add 137. The tracker uses the 78 box and lists enabled replacements with the other promos.
- **Optional events** include Baby and the Sword and Dead Warrior under their pillars and Sword in the Stone under Promo/CE Events. Object of Desire has its own checkbox beside the Lonely Tree expansion option. Each enabled event joins its fixed deck. Dead Warrior goes in The Beaten Path, Baby and the Sword and Object of Desire in The Monster's Trail, and Sword in the Stone in The Unknown Way. Remind players to omit enabled copies from board setup.
- **Manage decks** offers Export tracker sheets and Reset decks. Confirm reset and offer export first. Clear gameplay and history while retaining the settlement name and settings.

## Deck rules and saved state

Give each card a stable identity separate from its printed code and artwork. Track its family, pack, prerequisites, role, track, faces, linked cards, possible changes and record prompts. Each physical copy occupies one location.

1. **Build and update.** Replace an enabled family's original with A. Reserve later letters, secrets and consequences. When adding a pack mid-game, shuffle newly eligible draws into the remaining cards of their tracks. Preserve unrelated order. A replacement for a used card stays used until reshuffle. Pack 2's 18B/C/E depend on the family with 18A/D in Pack 3.
2. **Disable and re-enable.** Restore displaced originals in the appropriate piles. Retain evolution, archives and records. Secret events removed by a settings change must be unlocked again. Defer conflicting changes until a pending record is saved. Applying unchanged settings does nothing. Undo restores settings and affected decks together.
3. **Draw and reshuffle.** Shuffle at setup. Move the drawn card to the used pile immediately and stage it face down until revealed or skipped. Preserve the staged card and pile order across visits. Offer to shuffle eligible used cards when empty. Save before animating. Retrying an image reuses the same draw.
4. **Evolve.** Follow the card's actual targets. 02A can skip to C, 50B returns to A and 18 chooses a random variation. Set replaced variants aside for possible returns. Keep permanent archives separate. Apply all three Labyrinth insertions from 70A in one undoable action.
5. **Follow up.** Show 73 part two as another face. For an instructed event, preserve the parent and source position. Return to the parent afterward unless the card directs a change. Following a link does not add the event to a deck. Prevent duplicate copies.

Use a versioned settlement save in the [shared database](../src/lib/app/database/schema.ts). Persist settings, ordered piles, active versions, records, discard destinations, selected deck, current draw and source, face, linked events, pending requirements and reversible history. Save related changes atomically. Reject stale writes and duplicate submissions. Keep the last confirmed state on failure.

### Required tracker fields

| Event              | Record                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| 20A Dry Lands      | Pickaxe archived flag, independent of reaching 20B.                                                                                  |
| 50B Gallows        | Survivor name for the rescue result on 50A Gibbet.                                                                                   |
| 86A Putrid Tunnels | Up to two resources, one chosen type per resource. Show counts on 86B Wretched Accompaniment. Clear them and return to 86A together. |

## Export

Generate a printable two-page PDF locally from one saved snapshot using the two standalone Hunt Event Tracker sheets. No import.

The blank sheets and PDF checkmarks use the same [print layout](../src/lib/kdm/tracks/export/sheet-layout.ts). After changing the pack inventory, printed labels or layout, regenerate both PNGs from the original sheets in `local-data/Tracks of Death` and verify the export against them. Run from the project root with Chrome installed.

```sh
node scripts/generate-tracks-sheets.mts
pnpm images:optimize static/kdm/tracks-sheets/page-1.png static/kdm/tracks-sheets/page-2.png
pnpm test:browser tracks-export.test.mts --url http://localhost:5173
```

- Fill the settlement name, events 01–50 on page 1, and pack checklist and events 51–100 on page 2.
- Mark active versions in both draw and used piles. Exclude displaced and archived versions. Distinguish the three Lost cards, the doors and the selected Gregalope.
- Check active events and include the current deck for active Dream Spectre and recorded values. Include Pack 4 and Pack 5 selections, 86A resources and enabled promos. Where the original sheets lack boxes, use compact labeled notes on the same page.

## Deck selection artwork candidates

Use the upper illustration across each deck button. Keep the existing deck tint, fade the art toward the text, and crop out the banner, numbers and rules. Start around 20% opacity. The three versions of Lost share one illustration, so they would be harder to tell apart.

| Deck                | Card                                          | Focal point                                           |
| ------------------- | --------------------------------------------- | ----------------------------------------------------- |
| The Beaten Path     | [48 Death Wager](../static/kdm/tracks/48.png) | The traveler holding a lantern in the fog             |
| The Monster's Trail | [10 Harvester](../static/kdm/tracks/10.png)   | The creature's head and outstretched tendrils         |
| The Unknown Way     | [99 Portcullis](../static/kdm/tracks/99.png)  | The light between the doors and the tiny figure below |

## Pack 5. Additional Events

The local folder `Tracks of Death/Additional cards for Tracks of Death` has 30 unnumbered events, each with a PNG and an editable XCF. No replacement instructions were found for these cards. Use the matching filename and banner to assign ten cards to each deck, even when a subtitle disagrees. Shuffle selected additions into the remaining piles once. Keep the numbered event chains intact.

- **Bog of Stench** has a different table and deck from [131](../static/kdm/tracks/131.png), the secret event that [55A Mudslide](../static/kdm/tracks/55A.png) adds to The Beaten Path.
- **Overgrown Ruins** calls for Consuming Grass (82) afterward. In the numbered set, [82A Consuming Grass](../static/kdm/tracks/82A.png) can turn into [82B Overgrown Ruins](../static/kdm/tracks/82B.png). Keep that sequence separate.

Use these requirements for eligibility. Preselect owned expansions when creating a settlement. Leave pillars and promotional options off by default. Use the shared expansion selection for both packs. Both requirements must be selected wherever a row lists two.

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

The December 2026 review covered 273 entries using the local Tracks of Death card text logs for Packs 3 through 5, OCR of the other faces and visual checks of ambiguous instructions. The [Resolve inventory test](../test/client/tracks.test.ts) exercises each entry in isolation. Counts include variants, secrets, promos and linked events, so they do not describe a starting deck.

| Set             | Entries | Can require Resolve |
| --------------- | ------: | ------------------: |
| Base and promos |     107 |                   3 |
| Pack 1          |      35 |                  33 |
| Pack 2          |      36 |                  29 |
| Pack 3          |      42 |                  31 |
| Pack 4          |      23 |                  21 |
| Pack 5          |      30 |                   1 |
| Total           |     273 |                 118 |

Resolve covers changes to Hunt decks, linked events and Hunt tracker records. A conditional result allows **No change**. For example, 24A changes only on 10+, while 24B returns to 24A. The [card data](../src/lib/kdm/tracks/data/cards.json) marks required choices. The Hours Ring question on 69A and resource return on 86B have dedicated prompts. Skip additions already in play or permanently archived.

- **Combined results.** 32B, 40B, 41B and 90C return to A even when adding a secret. 80A can add 139, replace itself with 80B or do both. Baby and the Sword can resolve 10 with or without archiving the promo.
- **Placement.** Roll for 000 and put the same copy in the indicated deck. The 18 family randomly selects another enabled variation. Pack 2's variants enter through Pack 3's 18A. For 35B, use 35C until permanently removed, then 35A. Both branches of 35C restore 35A.
- **Records.** 06A can erase or replace its disorder. Hanging a lantern on 19A saves the gear with 19B. Only the extinguished result erases it when returning to 19A. Recovery on 20B clears the archived pickaxe. Returning the survivor on 50A clears the name recorded on 50B.
- **Links.** 39B can call 143 even with Pack 3 disabled. Pack 5 Overgrown Ruins calls 82, using 82A with Pack 4. Treat permanent removal of 82B as returning the slot to 82A and blocking future changes to 82B. This is inferred from the instruction to ignore future replacements. 45B names Jagged Valley, so use 45A despite the printed 85A.
- **Manual play.** Draw again for random event instructions. Handle Hunt Board spaces on 60 and 60A, survivor effects, settlement event decks and the Portcullis Key on 79, 79A and 99 at the table.
- **Flower Knight.** Refusing the offer on 144 adds the Ancient Keeper to the quarry list and archives 144. If the survivors lose that showdown, add 135 Fallen Flower Warrior to The Monster's Trail (Tracks of Death, page 159, Showdown: The Ancient Keeper, Aftermath, Defeat). The app does not track this showdown result. Neither card starts in a deck.
- **Open question.** No reviewed source identifies the trigger for 144. The card excludes People of the Bloom campaigns. Its conditional archive is included in the inventory.

## Pending audits

- [ ] **Pack 5 text and artwork only.** Review all 30 original card faces for spelling, grammar, missing or duplicated words, deck subtitles, roll ranges, terminology and linked event names or numbers. Log the printed wording and proposed correction for each issue. The three known subtitle errors below do not block deck assignment.
- [ ] **Numbered card text and links.** Check the remaining faces against the event list and the pending corrections below. Verify that printed instructions and app destinations agree.

### Known Pack 5 subtitle errors

| Card            | Printed subtitle | Assigned deck from banner and filename |
| --------------- | ---------------- | -------------------------------------- |
| The Doll        | The Unknown Way  | The Beaten Path                        |
| Overgrown Ruins | Beaten Path      | The Monster's Trail                    |
| Bathhouse       | Beaten Path      | The Unknown Way                        |

## Completed card artwork corrections

- [69A Time Lapse](../static/kdm/tracks/69A.png) now says **The Unknown Way** in the Hours Ring instruction. The original read **The Path Unknown**. The word "Way" uses the matching lettering from 41B at native size.

## Pending card artwork corrections

These edits apply to the printed text in [the Tracks PNGs](../static/kdm/tracks/). The app already links 45B to 45A.

| Card                                                                  | Printed text                                            | Replace with                                                 |
| --------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------ |
| [06A](../static/kdm/tracks/06A.png)                                   | craftmanship                                            | craftsmanship                                                |
| [19A](../static/kdm/tracks/19A.png)                                   | 19B Inhalation of Illumination                          | 19B Inhalation of Light                                      |
| [35B](../static/kdm/tracks/35B.png)                                   | one of the warriors pull                                | one of the warriors pulls                                    |
| [41B](../static/kdm/tracks/41B.png)                                   | ominious                                                | ominous                                                      |
| [45A](../static/kdm/tracks/45A.png)                                   | A stready stream                                        | A steady stream                                              |
| [45B](../static/kdm/tracks/45B.png)                                   | 85A Jagged Valley                                       | 45A Jagged Valley                                            |
| [50B](../static/kdm/tracks/50B.png)                                   | dessicated                                              | desiccated                                                   |
| [50B](../static/kdm/tracks/50B.png)                                   | A set of iron cages swing                               | A set of iron cages swings                                   |
| [50B](../static/kdm/tracks/50B.png)                                   | 80B Gallows                                             | 50B Gallows                                                  |
| [54B](../static/kdm/tracks/54B.png)                                   | spiral factured bone                                    | spiral fractured bone                                        |
| [70A](../static/kdm/tracks/70A.png)                                   | Exellence                                               | Excellence                                                   |
| [70A](../static/kdm/tracks/70A.png)                                   | prescence                                               | presence                                                     |
| [89A](../static/kdm/tracks/89A.png)                                   | 89B Egg                                                 | 89B The Egg                                                  |
| [89B](../static/kdm/tracks/89B.png)                                   | rolls 1d0                                               | rolls 1d10                                                   |
| [89B](../static/kdm/tracks/89B.png)                                   | monter                                                  | monster                                                      |
| [89B](../static/kdm/tracks/89B.png)                                   | breaks open as its base                                 | breaks open at its base                                      |
| [90C](../static/kdm/tracks/90C.png)                                   | The Unkown Way                                          | The Unknown Way                                              |
| [95A](../static/kdm/tracks/95A.png)                                   | 95B Shelter in the Storm                                | 95B Shelter from the Storm                                   |
| [ash-and-smoke](../static/kdm/tracks/ash-and-smoke.png)               | damage to ... hit locations that ignores armor          | End the damage instruction with "This damage ignores armor." |
| [ash-and-smoke](../static/kdm/tracks/ash-and-smoke.png)               | Survivalism philosophy they / Ammonia the hunting party | Insert a comma after each condition clause.                  |
| [frozen-bundle](../static/kdm/tracks/frozen-bundle.png)               | survivior                                               | survivor                                                     |
| [frozen-bundle](../static/kdm/tracks/frozen-bundle.png)               | Survival of tte Fittest                                 | Survival of the Fittest                                      |
| [golden-dagger](../static/kdm/tracks/golden-dagger.png)               | hestiation                                              | hesitation                                                   |
| [golden-dagger](../static/kdm/tracks/golden-dagger.png)               | No else may know                                        | No one else may know                                         |
| [moth-shambler](../static/kdm/tracks/moth-shambler.png)               | may lay completely still                                | may lie completely still                                     |
| [moth-shambler](../static/kdm/tracks/moth-shambler.png)               | probiscus                                               | proboscis                                                    |
| [moth-shambler](../static/kdm/tracks/moth-shambler.png)               | doesnt                                                  | doesn't                                                      |
| [the-doll](../static/kdm/tracks/the-doll.png)                         | automata was                                            | automaton was                                                |
| [the-doll](../static/kdm/tracks/the-doll.png)                         | water.Playing                                           | water. Playing                                               |
| [the-doll](../static/kdm/tracks/the-doll.png)                         | forebroding prophesies                                  | foreboding prophecies                                        |
| [the-facestealer](../static/kdm/tracks/the-facestealer.png)           | knick of time                                           | nick of time                                                 |
| [the-facestealer](../static/kdm/tracks/the-facestealer.png)           | a the strange face                                      | the strange face                                             |
| [the-trinket-creature](../static/kdm/tracks/the-trinket-creature.png) | hunting part                                            | hunting party                                                |
| [the-trinket-creature](../static/kdm/tracks/the-trinket-creature.png) | concotion                                               | concoction                                                   |
| [the-trinket-creature](../static/kdm/tracks/the-trinket-creature.png) | party ... do not agree                                  | party ... does not agree                                     |
| [thoughts-of-what-was](../static/kdm/tracks/thoughts-of-what-was.png) | lost love ones                                          | lost loved ones                                              |

Verify the intended modifiers before editing [Frozen Bundle](../static/kdm/tracks/frozen-bundle.png) ("subtract -1") and [Moth Shambler](../static/kdm/tracks/moth-shambler.png) ("subtract -2"). If they are penalties, use "subtract 1" and "subtract 2."

## Implementation and verification

1. **Review content.** Use v4 pages 3–4 for rules and the simulator's 34 cards per track plus Golden Ember part two as a core check. Verify Pack 2 crests, the 42 Shifting Plains images against 41 listed, and cross-pack links. Reconcile missing 27A, Gallows' 80B misprint and the Strange Lands sheet's 32A beside 82 against the card faces. Confirm art permissions and attribution before shipping.
2. **Test deck operations and storage.** Cover late pack changes, Pack 4 and Pack 5 off/on/off, 86A/B records, partial ownership, nested events, interrupted saves, reload, double taps and exact undo.
3. **Build and verify the screens.** Check Standard links, shared Hunt preferences, keyboard and touch controls, reduced motion, narrow phones and short landscape layouts. Verify deck switches leave the current card intact and ordinary draws need no confirmation.
4. **Check exported sheets.** Print with all five packs, long names, secrets and recorded resources. Verify legibility, correct boxes and exactly two pages.
