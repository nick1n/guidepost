# Guidepost integration

Read the [implemented architecture](../../../../docs/kdm-architecture.md) before changing persistence wiring.

## Browser startup and connections

The root layout owns browser startup and teardown and one lazy `DatabaseSession` per app instance or tab. Load Dexie inside browser initialization.
`src/lib/app/database.ts` defines the version 1 schema. All feature adapters borrow the session's shared Dexie `Database` and never close it.
Concurrent opens are coalesced, and failed opens can be retried. Stop consumers before the app closes the database for reset or teardown.
Use [DatabaseSession](../../../../src/lib/app/database-session.ts) `run` for a single operation with feature-owned error mapping.
Keep Dexie transaction callbacks inside adapters. Track queued writes that outlive route disposal so the app's Effect finalizer can wait for them.
Support only current site formats; do not add migrations or compatibility readers unless explicitly requested.

## Collection monitoring

`DexieStore` implements `CollectionStore`. Its metadata `liveQuery` subscription reports stale snapshots through `CollectionStore.changes`.
Effect finalizers release subscriptions; `CollectionSession` owns scoped startup, monitoring, and teardown.
Interrupt monitoring before the app closes the shared database.

`Collection` blocks edits and offers explicit refresh without replacing optimistic state. Observations do not advance the expected write
revision, and local saves must not report themselves as stale. Keep healthy monitoring active during refresh; restart failed monitoring
only after a successful retry. Observer failures preserve the snapshot and block edits.

Components consume feature state and run commands through the app action runner. They do not import database tables, subscribe to
`liveQuery`, or manage database connections. Preference sessions use transactional patches and have no live cross-tab subscriptions.

## Changes and validation

Keep revision checks, changed rows, removals, and metadata updates in one adapter transaction. Keep unrelated async work outside it.
Test affected startup, stale-tab, retry, owner-change, and teardown behavior through the existing interfaces.
Use the [Effect skill](../../effect/SKILL.md) for adapters and scoped resource handling.
