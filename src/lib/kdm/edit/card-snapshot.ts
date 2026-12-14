import { Schema } from "effect";
import {
  backgrounds,
  bodySizeSteps,
  bodyTextColors,
  bodyTypefaces,
  cardLayouts,
  cardTextLimits,
  cardTypes,
  headerWatermarks,
  ribbonOptions,
  type Card,
} from "./card-model";
import { templateIds, type TemplateId } from "./templates";

const optionalNumber = Schema.optional(Schema.Finite);
const color = Schema.String.check(Schema.isPattern(/^#[\da-f]{6}$/i));
const CardFields = Schema.Struct({
  title: Schema.String,
  subtitle: Schema.String,
  content: Schema.String,
  footer: Schema.String,
  armorBonus: Schema.optional(Schema.String),
  background: Schema.Literals(backgrounds),
  layout: Schema.optional(Schema.Literals(cardLayouts)),
  type: Schema.Literals(Object.keys(cardTypes) as Card["type"][]),
  headerTop: color,
  headerBottom: color,
  headerBorder: Schema.optional(color),
  headerWatermarks: Schema.Array(Schema.Literals(headerWatermarks)),
  ribbon: Schema.Literals(ribbonOptions.map(({ value }) => value)),
  bodyColor: color,
  bodyTextColor: Schema.Literals(Object.keys(bodyTextColors) as Card["bodyTextColor"][]),
  invertBody: Schema.optional(Schema.Boolean),
  typeface: Schema.Literals(bodyTypefaces),
  bodySizeStep: Schema.Literals([...bodySizeSteps.map(({ label }) => label), "Autofit", "Custom"]),
  alignment: Schema.Literals(["balanced", "pretty", "center", "left"]),
  edgeRules: Schema.Boolean,
  textOutline: Schema.Boolean,
  reserveFooterSpace: Schema.optional(Schema.Boolean),
  bodySize: optionalNumber,
  lineHeight: optionalNumber,
  bodyOffset: optionalNumber,
  horizontalOffset: optionalNumber,
  letterSpacing: optionalNumber,
  paragraphGap: optionalNumber,
  fittedParagraphGap: optionalNumber,
});

export const ImportableCardFields = Schema.Struct({
  ...CardFields.fields,
  title: Schema.String.check(Schema.isMaxLength(cardTextLimits.title)),
  subtitle: Schema.String.check(Schema.isMaxLength(cardTextLimits.subtitle)),
  content: Schema.String.check(Schema.isMaxLength(cardTextLimits.content)),
  footer: Schema.String.check(Schema.isMaxLength(cardTextLimits.footer)),
  armorBonus: Schema.optional(Schema.String.check(Schema.isMaxLength(cardTextLimits.armorBonus))),
});

export const SnapshotImage = Schema.Struct({
  source: Schema.instanceOf(Blob),
  name: Schema.String,
  x: Schema.Finite,
  y: Schema.Finite,
  scale: Schema.Finite,
  opacity: Schema.Finite,
});
export interface SnapshotImage extends Schema.Schema.Type<typeof SnapshotImage> {}

export const CardSnapshot = Schema.Struct({
  card: CardFields,
  baseline: CardFields,
  template: Schema.Literals([...templateIds, ""]),
  image: Schema.optionalKey(SnapshotImage),
});
export interface CardSnapshot extends Schema.Schema.Type<typeof CardSnapshot> {}

function captureCardFields({ backgroundImage: _image, headerWatermarks, ...fields }: Card) {
  return { ...fields, headerWatermarks: [...headerWatermarks] };
}

export function captureCardSnapshot(
  card: Card,
  baseline: Card,
  template: TemplateId | "",
  retainedImage?: CardSnapshot["image"],
): CardSnapshot {
  const { backgroundImage } = card;
  const fields = { card: captureCardFields(card), baseline: captureCardFields(baseline), template };
  if (backgroundImage) {
    const { bitmap: _bitmap, ...image } = backgroundImage;
    return { ...fields, image };
  }
  return retainedImage ? { ...fields, image: { ...retainedImage } } : fields;
}

export function restoreSnapshotImage(image: SnapshotImage, bitmap: ImageBitmap) {
  return { ...image, bitmap };
}

export function restoreCardSnapshot(snapshot: CardSnapshot) {
  const { image, template } = snapshot;
  const card: Card = captureCardFields(snapshot.card);
  return { card, baseline: captureCardFields(snapshot.baseline), template, image };
}
