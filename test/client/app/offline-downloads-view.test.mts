import { expect, it } from "vitest";
import type { OfflineDownloadsStatus } from "#lib/app/offline-downloads.ts";
import { offlineDownloadsView } from "#lib/app/menu/offline-downloads-view.ts";

function view(state: OfflineDownloadsStatus["state"], online = true) {
  return offlineDownloadsView({ state, completed: 1, total: 4, bytes: 2_400_000 }, online);
}

it("keeps offline controls available for cancellation and removal", () => {
  expect(view("downloading", false)).toMatchObject({ label: "Cancel download", action: "cancel", progress: { percent: 25 } });
  expect(view("ready", false)).toMatchObject({ label: "Remove offline downloads", action: "remove" });
  expect(view("remove-error", false).action).toBe("remove");
});

it("uses one reconnect message for downloads that need a connection", () => {
  for (const state of ["idle", "paused", "error"] as const) {
    expect(view(state, false).help).toBe("Reconnect to continue.");
  }
});

it("offers removal of partial files even when the download cannot resume", () => {
  expect(view("paused", false)).toMatchObject({
    label: "Resume download",
    removePartial: true,
    progress: { completed: 1, total: 4 },
  });
  expect(view("paused", false).action).toBeUndefined();
  expect(view("error", false)).toMatchObject({ label: "Retry download", removePartial: true });
  expect(view("error", false).action).toBeUndefined();
  expect(view("paused").action).toBe("download");
  expect(view("error").action).toBe("download");
});

it("shows the estimated size online and disables actions during transitions", () => {
  expect(view("idle")).toMatchObject({ help: "Includes cards and the full catalog (~2 MB).", action: "download" });
  expect(view("idle", false).action).toBeUndefined();
  for (const state of ["checking", "removing", "waiting", "unavailable"] as const) {
    expect(view(state).action).toBeUndefined();
  }
});
