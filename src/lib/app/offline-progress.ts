import { Schema } from "effect";

const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

export const DownloadAction = Schema.Literals(["check", "automatic", "download", "cancel", "remove"]);
export type DownloadAction = typeof DownloadAction.Type;
export type UserDownloadAction = Exclude<DownloadAction, "check" | "automatic">;

export const OfflineProgress = Schema.Struct({
  state: Schema.Literals(["checking", "downloading", "paused", "ready", "idle", "error", "removing", "remove-error"]),
  completed: Count,
  total: Count,
  bytes: Count,
});
export type OfflineProgress = typeof OfflineProgress.Type;
