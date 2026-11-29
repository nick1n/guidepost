import { Schema } from "effect";
import { backgrounds, bodySizeSteps, bodyTextColors, bodyTypefaces, cardTypes, headerWatermarks, ribbonOptions, type Card } from "./card";
import { templateOptions } from "./templates";

const optionalNumber = Schema.optional(Schema.Finite);
const color = Schema.String.check(Schema.isPattern(/^#[\da-f]{6}$/i));
const CardFields = Schema.Struct({
  title: Schema.String,
  subtitle: Schema.String,
  content: Schema.String,
  footer: Schema.String,
  type: Schema.Literals(Object.keys(cardTypes) as Card["type"][]),
  headerTop: color,
  headerBottom: color,
  headerWatermarks: Schema.Array(Schema.Literals(headerWatermarks)),
  ribbon: Schema.Literals(ribbonOptions.map(({ value }) => value)),
  background: Schema.Literals(backgrounds),
  bodyColor: color,
  bodyTextColor: Schema.Literals(Object.keys(bodyTextColors) as Card["bodyTextColor"][]),
  typeface: Schema.Literals(bodyTypefaces),
  bodySizeStep: Schema.Literals([...bodySizeSteps.map(({ label }) => label), "Autofit", "Custom"]),
  alignment: Schema.Literals(["balanced", "pretty", "center", "left"]),
  edgeRules: Schema.Boolean,
  textOutline: Schema.Boolean,
  bodySize: optionalNumber,
  lineHeight: optionalNumber,
  bodyOffset: optionalNumber,
  horizontalOffset: optionalNumber,
  letterSpacing: optionalNumber,
  paragraphGap: optionalNumber,
  fittedParagraphGap: optionalNumber,
});

export const Draft = Schema.Struct({
  card: CardFields,
  baseline: CardFields,
  template: Schema.Literals([...templateOptions.map(({ id }) => id), ""]),
  image: Schema.optionalKey(
    Schema.Struct({
      source: Schema.instanceOf(Blob),
      name: Schema.String,
      x: Schema.Finite,
      y: Schema.Finite,
      scale: Schema.Finite,
      opacity: Schema.Finite,
    }),
  ),
});
export interface Draft extends Schema.Schema.Type<typeof Draft> {}

export const DraftRecord = Schema.Struct({ version: Schema.Literal(1), revision: Schema.String, draft: Draft });

export class DraftError extends Schema.TaggedError<DraftError>()("ReferenceCardDraftError", {
  message: Schema.String,
  cause: Schema.optionalKey(Schema.Defect()),
  conflict: Schema.optionalKey(Schema.Boolean),
}) {}
