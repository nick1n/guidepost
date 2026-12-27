# Effect conventions

Before changing Effect v4 code, read `node_modules/effect/AGENTS.md` and the linked references relevant to the change. Check the installed source and types as needed. If package guidance is missing, report it and consult official docs for the installed version.

- Run application storage and lifecycle workflows through the [action runner](../src/lib/app/actions.ts). Wrap Promises or callbacks in adapters with `Effect.tryPromise` or `Effect.callback`, typed failures, and cleanup.
- Use feature-owned `Schema.TaggedError` classes. Use named `Effect.fn` for significant operations, preserving deferred execution and instance binding. Use generators for sequencing and ordinary functions for pure helpers and UI callbacks.
- Inspect the full cause before extracting typed errors. Interrupt superseded work before it publishes state or notifications. Any interruption suppresses failure notices, including mixed causes. Typed failures show their messages. Defects log the full cause and show a generic message.
- Use `effect/http` with `FetchHttpClient.layer` for new requests and asset downloads. Validate JSON with Schema and map transport, status, and decode failures to feature errors. Inject SvelteKit's `event.fetch` through `FetchHttpClient.Fetch` in loads. Tests can inject that service or an HTTP client.
- Test deferred execution, failures, and interruption when they affect persistence or cleanup. See the [collection architecture](kdm-architecture.md) and [UI conventions](ui-conventions.md).
