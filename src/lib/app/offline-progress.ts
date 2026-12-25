import { Schema } from "effect";

const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));

export const CardAction = Schema.Literals(["check", "automatic", "download", "cancel", "remove"]);
export type CardAction = typeof CardAction.Type;

export const OfflineProgress = Schema.Struct({
  state: Schema.Literals(["checking", "downloading", "paused", "ready", "idle", "error", "removing", "remove-error"]),
  completed: Count,
  total: Count,
  bytes: Count,
});
export type OfflineProgress = typeof OfflineProgress.Type;
