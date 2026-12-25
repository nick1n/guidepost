---
name: browser-testing
description: Select, write, run, and diagnose Guidepost end-to-end tests with the repository's headless Chrome harness. Use for browser interaction, persistence across reloads, responsive behavior, and browser-only regressions in test/browser.
---

# Guidepost browser testing

Read the [browser testing guide](../../../docs/development.md#browser-tests). Use [Vitest](../vitest/SKILL.md) for deterministic state, transaction, and scheduling tests. Cover the observable browser behavior here. For UI refactors, follow the [before and after capture workflow](../ui-refactor/SKILL.md).

## Choose the suite and server

Run `pnpm test:browser --list` from the repository root. Select the closest existing scenario and include other consumers when a shared interaction changes. The [runner](../../../test/browser/run.mts) accepts exact paths relative to `test/browser/` or the repository root. Omitting paths runs every suite.

- For focused iteration, confirm the local server is serving this checkout and pass its actual URL. For example, `pnpm test:browser app/menu.test.mts collection/interactions.test.mts --url http://localhost:5173`.
- For the full suite, built assets, or reload behavior that development updates can interrupt, run `pnpm build`, then `pnpm preview`. In another terminal use the printed loopback URL, for example `pnpm test:browser reference-card-draft.test.mts tracks-storage.test.mts --url http://127.0.0.1:4173`. Stop any preview you started when done.
- Check for an explicit `base` before debugging a port mismatch. `collection/startup.test.mts`, `app/error.test.mts`, and `reference-card-artwork.test.mts` use build artifacts and start their own servers. `app/error-layout.test.mts` starts its own development server. `harness.test.mts` exercises Chrome and failure capture without an app server.

## Write a regression

Extend the nearest scenario or create a `*.test.mts` under [test/browser](../../../test/browser). The runner discovers it automatically. Use [runBrowser](../../../test/browser/support/harness.mts) with a unique name and a focused diagnostics expression. Reuse [reference card helpers](../../../test/browser/support/reference-card.mts) for editor tests.

- Use the harness's `await reload()` for test-initiated reloads. For an app-triggered reload, wrap the real action in `await waitForDocumentAfter(() => evaluate(clickExpression))`. Both wait for the new top-level document's DOMContentLoaded event. Keep feature-specific `waitFor` checks for hydration, restored data, and enabled controls. Avoid window flags and time-origin comparisons for these reloads.
- Navigate with `send("Page.navigate", { url: new URL(path, base).href })`. Wait for a destination-specific control or loaded state with `waitFor`. Hash-only navigation can reuse the document, so check the expected route or content instead of waiting for another document load.
- Use `activate` for exact aria-labels and `activateMenuButton` for menu text prefixes. Both click programmatically. Use `key` and real pointer or touch events through `send` when testing focus, hit targets, dragging, or cancellation.
- Assert outcomes with `assert`. Use `settle` for finite animations and `frames` for paint. Neither proves a save completed. For timing-sensitive cases, control the pending operation, assert the intermediate state, then release it and check the result.
- For responsive changes, compare narrow and wide layouts. Check keyboard focus after dismissal and use `Emulation.setEmulatedMedia` to exercise reduced motion where relevant. Pair named `saveScreenshot` captures with assertions about visibility, geometry, or enabled state.
- For persistence, use the harness's temporary browser profile. Keep write and reload in the same run and origin. Wait for confirmation, reload, then verify restored values. For interrupted saves, exercise the pending or failed state before recovery and check that edits survive. See [draft recovery](../../../test/browser/reference-card-draft.test.mts) and [Tracks invalidation](../../../test/browser/tracks-storage.test.mts). Keep destructive fixtures confined to the test profile.

## Diagnose failures

Inspect `temp/browser-verification/<name>/report.json` for the last successful assertion, runtime errors, failure, and page diagnostics. Check `failure.png` when available. Preserve useful evidence before rerunning. The harness clears the previous failure image and rewrites the report. Avoid concurrent runs sharing an output directory.

If Chrome fails before navigation, check [browser discovery](../../../test/browser/support/connection.mts), `CHROME_PATH`, and launch diagnostics. A disconnected browser may leave no screenshot. For timeouts, compare the actual page state with the awaited condition before changing waits. Reproduce on a fresh production build when hot reload may have interrupted the scenario.

The runner stops at the first failed file. Rerun the affected case and any skipped suites needed for the task. Report the server mode, suites run, failures or unverified cases, and relevant artifact paths.
