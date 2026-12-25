import type { OfflineDownloadsStatus } from "#lib/app/offline-downloads.ts";
import type { UserDownloadAction } from "#lib/app/offline-progress.ts";

interface DownloadView {
  label: string;
  help: string;
  action?: UserDownloadAction;
  removePartial?: boolean;
  progress?: { completed: number; total: number; percent?: number };
}

const label = "Download for offline use";
export const removeDownloadsLabel = "Remove offline downloads";

export function offlineDownloadsView(status: OfflineDownloadsStatus, online: boolean): DownloadView {
  switch (status.state) {
    case "idle": {
      const size = status.bytes ? ` (~${Math.round(status.bytes / 1_000_000)} MB)` : "";
      return {
        label,
        help: online ? `Includes cards and the full catalog${size}.` : "Reconnect to download.",
        action: online ? "download" : undefined,
      };
    }
    case "waiting":
      return { label, help: "Waiting for Guidepost to start…" };
    case "checking":
      return { label, help: "Checking saved files…" };
    case "unavailable":
      return { label, help: "Offline downloads are unavailable." };
    case "downloading": {
      const { completed, total } = status;
      return {
        label: "Cancel download",
        help: "Downloading…",
        action: "cancel",
        progress: { completed, total, percent: total ? (100 * completed) / total : 0 },
      };
    }
    case "paused": {
      const { completed, total } = status;
      return {
        label: "Resume download",
        help: online ? "Download paused." : "Reconnect to resume.",
        action: online ? "download" : undefined,
        removePartial: true,
        progress: { completed, total },
      };
    }
    case "error":
      return {
        label: "Retry download",
        help: online ? "Download interrupted. Try again." : "Reconnect to finish downloading.",
        action: online ? "download" : undefined,
        removePartial: true,
      };
    case "ready":
      return { label: removeDownloadsLabel, help: "Ready for offline use.", action: "remove" };
    case "removing":
      return { label: removeDownloadsLabel, help: "Removing offline downloads…" };
    case "remove-error":
      return { label: removeDownloadsLabel, help: "Could not remove downloads. Try again.", action: "remove" };
  }
}
