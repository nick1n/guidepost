# KDM design notes

Working notes for future survivor tools and app improvements. See the [campaign proposal](kdm-campaign-design.md) for gameplay history and sync.

## Norm survivors

- Age Milestones (Hunt XP)
- Max 3 Fighting Arts (Normal and Secret)

## Arc survivors

### Attributes

- Lumi: hexagon icon.
- Systemic Pressure (S. Pressure): subtract from severe injury rolls.
- Torment: subtract from brain trauma rolls.

### Philosophy

Max 1 philosophy (tenet knowledge). Adopt only the next rank once per settlement development step, even if a higher rank is achieved.

- Name: string
- Rank: number
- Neurosis: string
- Tenet Knowledge: (knowledge name)
- Rank milestones (Hunt XP)

### Knowledges

Max 2 knowledges, 1 Secret Fighting Art, and 1 Fighting Art.
Can not use fighting arts also means you can not use knowledges & philosophy.

- Name: string
- Description: string
- Rules: list
- Observation condition: string/hook/action
- Observations: number

### Settlement

- CC: number, brain icon, with rewards and milestones.
- Philosophies: list.
- Knowledges: list or deck.

### Icon candidates

Hexagons: i-material-symbols:hexagon, i-material-symbols:hexagon-rounded.

Brains:

- i-game-icons:brain (currently insanity)
- i-lucide:brain-cog (wordplay)
- i-lucide:brain
- i-game-icons:brain-dump
- i-game-icons:brain-tentacle
- i-game-icons:brain-leak
- i-game-icons:brain-stem
- i-game-icons:brainstorm
- i-game-icons:frontal-lobe
- i-material-symbols:network-intelligence

## Wanderers

Arc survivors with Disposition (heart, i-material-symbols:favorite).

## Future work

- Explore restoring scroll and expanded cards after applying an app update, and applying updates on foreground return when saves, inputs, and dialogs allow it.
- Explore in-place catalog refresh while preserving ownership, pending writes, browsing state, and saved entries for removed editions.
- Show unsaved Hunt preferences inline with a retry action.
- Explore a download for artwork in the selected Hunt deck.
- Investigate copy-number draft recovery after forced shutdown. Validate recovered values, isolate owners, and save through the collection queue.
- Review pointer listener ownership in `HoldRipple.svelte` and `TagRail.svelte` while preserving cancellation, keyboard behavior, drag scrolling, click suppression, and performance.
