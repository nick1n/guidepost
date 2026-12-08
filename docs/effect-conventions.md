# Effect conventions

Before changing Effect v4 code, read all of `node_modules/effect/AGENTS.md` and the relevant linked references. Check the installed source and types when guidance is incomplete. If the package guidance is missing, report that and use official documentation for the installed version.

- Run asynchronous application storage and lifecycle workflows through the [action runner](../src/lib/app/actions.ts). Keep Promise and callback integration in adapters using `Effect.tryPromise` or `Effect.callback` with typed failures and cleanup.
- Use feature-owned `Schema.TaggedError` classes and unions at action boundaries. Use named `Effect.fn` for significant operations while preserving deferred execution and instance binding. Use generators for sequencing and ordinary functions for pure helpers and UI callbacks.
- Inspect the full cause before extracting typed errors. Interrupt superseded operations before they publish state or notifications. Any interruption suppresses failure notifications, including in mixed causes. Log the full cause for defects.
- Use `effect/http` with `FetchHttpClient.layer` for new application requests and asset downloads. Validate JSON with Schema and map transport, status, and decoding failures to feature errors. Inject SvelteKit's `event.fetch` through `FetchHttpClient.Fetch` in load functions. In tests, inject that service or an HTTP client.
- Test deferred execution, failures, and interruption when they affect persistence or cleanup. Follow the [collection architecture](kdm-architecture.md) and [UI conventions](ui-conventions.md).
