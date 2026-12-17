import { Schema } from "effect";
import { CardSnapshot } from "../model/snapshot";

export { CardSnapshot as Draft };

export const DraftRecord = Schema.Struct({ version: Schema.Literal(1), revision: Schema.String, draft: CardSnapshot });

export class DraftError extends Schema.TaggedError<DraftError>()("ReferenceCardDraftError", {
  message: Schema.String,
  cause: Schema.optionalKey(Schema.Defect()),
  conflict: Schema.optionalKey(Schema.Boolean),
  unreadable: Schema.optionalKey(Schema.Boolean),
}) {}
