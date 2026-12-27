# KDM campaign and synchronization design

This proposal covers future campaigns, gameplay history, and optional account sync. See the [collection architecture](kdm-architecture.md) for implemented behavior.

## Scope and proposed records

Guests can play and save offline. Account sync and shared campaigns are optional. Gameplay uses a rewindable history. Collection, campaign management, and preferences store current records. The catalog remains bundled and versioned.

## Domain relationships

```mermaid
erDiagram
  User ||--o{ CollectionEntry : owns
  User ||--o{ Preference : configures
  User ||--o{ Membership : has
  Campaign ||--|{ Membership : includes
  User ||--o{ Campaign : owns
  Campaign ||--|| Settlement : contains
  Settlement ||--o{ Survivor : contains
  Survivor ||--o{ Hunter : participates_as
  Campaign ||--o{ Departure : records
  Departure ||--o{ Hunter : includes
  Campaign ||--o{ ContentSelection : selects
  CollectionEntry }o--o{ ContentSelection : supplies
  Campaign ||--o{ Phase : progresses_through
  Campaign ||--o{ Action : records
  Phase |o--o{ Action : groups
```

- A campaign has one settlement and one owner. The owner is also a member. Membership records link users to campaigns and define permissions. Pending invitations grant no access.
- Survivors belong to the settlement, including after death or departure. Hunters link a survivor to one departure in the same campaign, with one Hunter per survivor per departure.
- A campaign owns its content selections, phase occurrences, and gameplay history. Phase IDs remain stable through interruption and resumption. Initialization and campaign-wide actions may have no phase.
- Derive campaign and survivor lists from memberships and references. Gameplay entities may be history projections. Adapters enforce relationships and reject cross-campaign references.

## Hunters and departures

Keep identity, permanent attributes, and lasting changes on the survivor. Keep armor points, temporary gear bonuses, and roster order on the Hunter. Phase occurrences own monster state and hunt progress. Read survivor data by reference and derive bonuses from gear and modifiers. Apply lasting outcomes to the survivor through explicit commands.

Create Hunters when preparing a departure. Keep their IDs through the hunt and showdowns, including interruption and resumption. Nemesis and special showdowns can create a departure without a hunt. Keep Hunters through settlement return processing and apply lasting outcomes once. Closing the departure removes active Hunters and retains them in history. A later departure creates fresh Hunters. Define temporary field resets at phase boundaries as well as departure closure.

## Ownership, membership, and campaign lists

Derive campaign lists from memberships and archive status. Personal hiding and pinning belong in preferences. An owner can delegate gameplay control and transfer ownership while preserving a single owner. The proposed policy gives the owner control of invitations, permissions, archive and restore, and transfer. Archives preserve data and appear read-only until restored. These management policies remain open.

Gameplay rewind leaves permissions and memberships unchanged. Controller status and survivor assignment grant gameplay authority independently of ownership.

## Collection, campaign content, and preferences

Setup offers content covered by the user's collection, including inclusions, equivalences, and upgrade recipes. For example, Core 1.5 with Legendary Card Pack I qualifies for Core 1.6 rules through coverage while leaving Core 1.6 box ownership unchanged.

A content selection records campaign, source user and acquisitions, content and edition IDs, and rules version. It stays valid through collection edits, lost coverage, and membership changes. Sharing exposes campaign selections while keeping collections private. Define eligibility before using other members' content.

Setup remains editable until play starts. Record the rules version, content, settlement, and survivors in a versioned baseline. Later gameplay-affecting changes enter history through validated commands. Replay uses the recorded rules version.

Account preferences may sync privately and device preferences stay local. Collection and preference sync can ship independently of campaign sync.

## Components and data flow

Svelte UI calls campaign commands. An Effect command queue reads and projects history, runs pure game rules, then commits through `CampaignStore`. Use a Dexie adapter for IndexedDB and a memory adapter for tests. The proposal uses hosted Dexie Cloud directly from the browser. Keep authentication and sync status outside gameplay services so local play and memory tests need no account.

```mermaid
flowchart TD
  UI[Svelte gameplay interaction] --> Commands[Campaign command queue]
  Commands --> Rules[Showdown, settlement, and hunt rules]
  Commands --> Store[CampaignStore Effect service]
  Store --> Dexie[Dexie adapter and IndexedDB]
  Store --> Memory[Memory adapter in Vitest]
  Dexie <--> Cloud[Hosted Dexie Cloud]
  Dexie --> History[Campaign action history]
  History --> Project[Settlement, survivors, hunters, and phase projections]
  Project --> UI
```

Campaign management owns creation, metadata, setup, and membership. In one transaction, creation establishes metadata, owner membership, and a single settlement baseline. Starting play atomically records setup and initial history.

## Campaign phases and shared state

Showdowns share one model and store context separately from monster identity. Each outcome resolves in one command with consequences, phase changes, and any lantern-year advancement.

| Showdown context   | Entry                | Victory                      | Defeat                       | Lantern-year change        |
| ------------------ | -------------------- | ---------------------------- | ---------------------------- | -------------------------- |
| Normal quarry      | After hunt           | New settlement phase         | New settlement phase         | +1                         |
| Normal nemesis     | Skip hunt            | New settlement phase         | New settlement phase         | +1                         |
| Hunt encounter     | Interrupt hunt       | Resume same hunt             | New settlement phase         | 0 on victory, +1 on defeat |
| Settlement special | Interrupt settlement | Resume same settlement phase | Resume same settlement phase | 0                          |

```mermaid
flowchart TD
  Settlement[Current settlement phase] -->|Quarry departure| Hunt[Hunt phase]
  Hunt -->|Hunt complete| Quarry[Quarry showdown]
  Settlement -->|Skip hunt| Nemesis[Nemesis showdown]
  Quarry -->|Victory or defeat: LY+1| NextSettlement[New settlement phase]
  Nemesis -->|Victory or defeat: LY+1| NextSettlement
  Hunt -->|Suspend hunt| Encounter[Encounter showdown]
  Encounter -->|Victory: resume same hunt| Hunt
  Encounter -->|Defeat: LY+1| NextSettlement
  Settlement -->|Suspend settlement| Special[Special showdown]
  Special -->|Victory or defeat: resume same phase| Settlement
```

Campaign state holds the settlement, survivors, resources, equipment, and lantern year. New settlement phases reuse the settlement. Multiple phases may share a year.

Persist the active phase, lifecycle states, and the interrupting showdown's return-phase ID. Suspended phases cannot advance. Resume saved progress with shared-state changes applied and without repeating start effects. Encounter defeat closes the hunt. Retried resolutions cannot repeat consequences or advance the year twice. Conflicting outcomes from different devices require reconciliation.

The persisted active phase controls gameplay. Navigation changes the view and keeps the command queue alive.

## Commands, events, and projected state

Commands carry a stable ID, campaign, optional phase, actor, schema version, payload, and dependencies. Each accepted command atomically commits one action with all its events and creates one undo step. Events reference the command and action.

- `decide(state, command)` validates intent and returns events or a domain failure.
- `project(history)` derives gameplay from the baseline, events, and undo entries.

Create IDs and random results once per command. Retry with the same values. Replay reads recorded rolls and draws without rerunning commands or effects. Apply incoming events to the projection the same way. Repeating an undone action generates new values as a new command.

Validate persisted records with versioned schemas and report unsupported versions. If replay needs checkpoints, key them by history and projection version, invalidate them after earlier changes, and retain enough history for the supported rewind depth. Checkpoints must include active Hunters and departures, phase lifecycle and return references, outcomes, and lantern year.

## Undo and rewind

Any active member can undo the latest active gameplay action across players and phases, regardless of campaign ownership, controller status, or survivor assignment. Pending invitees and former members lack access. Archived campaigns are read-only. Undo appends an entry referencing the exact target and preserves original events. Group drags, confirmed edits, and phase resolution into meaningful steps. View state, authentication, and management stay outside rewind.

Rewind reverses one action at a time in shared timeline order. The undo contract excludes selective undo, cascading undo, and a redo stack. If two players add wounds in succession, reverse the second wound before the first. If crafting spends a showdown reward, undo crafting and any other later actions before undoing the reward. Players can perform a reverted action again through the normal controls as a new command.

Rewind restores grouped consequences together. Reversing an encounter defeat restores the hunt, removes the new settlement phase, and reverses lantern-year advancement. Reversing an interruption or resumption restores phase lifecycle and progress. Completed phases keep their history, and dependencies can cross phase IDs. Rewind restores Hunter creation, temporary fields, and departure lifecycle. Reversing return processing restores returning Hunters and reverses lasting survivor changes together.

Concurrent requests can undo the same action at most once. Reject stale targets, including a delayed retry after another action, so it cannot undo a different action. Undo conflict representation and rewind depth remain open.

## Effect services and persistence contract

Define `CampaignStore` as an Effect `Context.Service` with Dexie and memory implementations.

| Operation          | Contract                                                                      |
| ------------------ | ----------------------------------------------------------------------------- |
| `read(campaignId)` | Return validated history, relevant inputs, and a local version token.         |
| `commit(change)`   | Check the token and atomically write all events and the deduplication record. |

Return success for an identical committed command before checking its token. Reject the same ID with different content. Report changed inputs as a typed stale failure. Both adapters enforce campaign references and phase invariants. The token must detect other-tab writes, sync arrivals and removals, and relevant management changes. A process-local counter misses these changes. The token protects the local commit, and its implementation remains open.

Use one semaphore per active campaign to serialize read, project, decide, commit, and publish. Add an Effect queue only if inspection or backpressure is needed. Bound local retries, preserve intent and random results, and settle an in-flight write before releasing the queue. Dexie Cloud owns network retries. Cancellation after commit requires undo to reverse gameplay. Adapters own transactions and SDK error mapping. Run unrelated asynchronous work outside transactions. See the [Effect conventions](effect-conventions.md) and [Dexie transaction guidance](<https://dexie.org/docs/Dexie/Dexie.transaction()>).

Reuse and dispose a `ManagedRuntime` at the app or campaign session scope. Report local persistence independently of cloud acceptance.

## Sharing and synchronization

Use one realm per shared campaign for setup and gameplay. Map membership to Dexie Cloud member records and the campaign owner to realm ownership. Include the owner as a member. Private data stays in a separate access scope, with a separate database or unsynced tables for local-only data.

Cloud `realmId` controls visibility and reserved `owner` metadata grants record privileges. Configure these independently of actor attribution and domain ownership. Appending an action must confer only its intended privileges. See [Dexie Cloud access control](https://dexie.org/docs/cloud/access-control).

Local transactions sync on reconnect. Dexie Cloud supplies authentication, WebSocket updates, and sync transaction atomicity. Client rules and the local queue enforce only local validation and ordering. The proposed policy assigns survivors to players and shared actions and phase advancement to a designated controller, who can be any authorized member. Define handoffs and reconciliation for conflicting outcomes, conflicting transitions, and late offline actions. Timestamp order alone cannot establish causality or gameplay validity. Strict server validation would require an authoritative command processor. See [Dexie Cloud configuration](<https://dexie.org/docs/cloud/db.cloud.configure()>) and [consistency guarantees](https://dexie.org/docs/cloud/consistency).

Show local save and cloud status independently. The app appends to gameplay history. The sync layer can remove locally saved actions rejected after a permission change. Rebuild from reconciled history and identify the affected actions.

## Guest adoption and offline UI

Use a stable guest identity. Adoption associates ownership with the account while preserving entity IDs, command IDs, and historical actor attribution. Shared membership requires sign-in. Define upload opt-in and how unsynced work survives account changes. Selective uploads require keeping local drafts separate until chosen so signing into a campaign cannot upload unrelated personal data.

Observe local metadata and history through scoped adapter subscriptions. Keep any optimistic overlay separate from committed history and remove only the failed action's overlay. Offline gameplay requires both service-worker-cached app assets and local IndexedDB data. Review existing service worker registration before adding cloud worker behavior.

## Tests and implementation sequence

1. Define versioned models, phases, dependencies, and undo rules. Test all transitions, stable Hunter IDs through interruptions, field resets, return effects, and reverse transitions across phases and players.
2. Build pure rules and memory services. Use fresh state with atomic `Ref` updates and test cancellation, deduplication, stale versions, random replay, campaign isolation, and permission boundaries.
3. Add the Dexie adapter and run the shared contract suite against both adapters. Verify atomic creation, reloads, competing tabs, and preservation of active Hunters.
4. Connect management, phase views, and history controls.
5. Add optional authentication and sync after defining permissions, reconciliation, and adoption. Verify two devices through offline edits, phase changes, rewind, reconnect, and a rejected write.

Use version-aligned `@effect/vitest`, `Deferred` for concurrency, and `TestClock` for time. Memory tests require no browser, credentials, or network.

## Open decisions

- Physical schema and local version token.
- Undo conflict representation and rewind depth.
- Controller handoff, distributed ordering, and offline reconciliation.
- Management permissions, archive policy, and ownership transfer.
- Guest adoption, upload choice, and unsynced work during account changes.
- Hunter field initialization and resets, return processing, and shared versus per-user roster order.
