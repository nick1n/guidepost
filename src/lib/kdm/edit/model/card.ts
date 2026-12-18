import { clamp } from "#lib/helpers.ts";
import type { Ribbon } from "./ribbons";
import type { HeaderWatermark } from "./header-watermarks";
import type { Background } from "./backgrounds";
export { backgrounds, type Background } from "./backgrounds";

export { ribbonOptionGroups, ribbonOptions } from "./ribbons";
export { headerWatermarks } from "./header-watermarks";

export const cardSize = 672;
export const cardTextLimits = { title: 90, subtitle: 90, content: 2500, footer: 90, additionalText: 90 } as const;

export const bodyTypefaces = ["Amplitude", "Nimbus", "Arial"] as const;
export const bodyTextColors = { auto: "Auto", light: "Light", dark: "Dark" } as const;
export const bodyAlignments = { balanced: "Balanced", center: "Centered", left: "Left", pretty: "Pretty" } as const;
export const alignmentValues = Object.keys(bodyAlignments) as (keyof typeof bodyAlignments)[];
export const textColorValues = Object.keys(bodyTextColors) as (keyof typeof bodyTextColors)[];
type BodyTypeface = (typeof bodyTypefaces)[number];

type CardTypeStyle = {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  background: Background;
  ribbon: Ribbon;
  headerWatermarks: readonly HeaderWatermark[];
};
const fightingArtStyle = {
  primaryColor: "#f76b5d",
  secondaryColor: "#9a302d",
  accentColor: "#000000",
  background: "Paper",
  ribbon: "The Watcher",
  headerWatermarks: ["Fists"],
} as const;
// Borderless layouts reuse the third color for the recipe footer or action requirements.
const recipeStyle = {
  accentColor: "#d2b52b",
  primaryColor: "#2b2b2b",
  background: "Beacon Shield",
  ribbon: "None",
  headerWatermarks: [],
} as const;
const recipeCardTypes = {
  Generic: { ...recipeStyle, secondaryColor: "#3d3d3d" },
  Require: { ...recipeStyle, secondaryColor: "#85662d" },
  Other: { ...recipeStyle, secondaryColor: "#2b47a3" },
} satisfies Record<string, CardTypeStyle>;
export const cardLayouts = ["crafting-recipe", "armor-set", "location-action", "innovation-action"] as const;

export function isActionLayout(layout: unknown) {
  return layout === "location-action" || layout === "innovation-action";
}

export function usesStackedHeader(layout: Card["layout"]) {
  return layout === "crafting-recipe" || isActionLayout(layout);
}

export function isRecipeCardType(type: CardType): type is keyof typeof recipeCardTypes | "Custom recipe" {
  return type === "Custom recipe" || Object.hasOwn(recipeCardTypes, type);
}

export function isCustomCardType(type: CardType) {
  return type === "Custom" || type === "Custom recipe";
}

export function cardTypeLayout(type: CardType): Card["layout"] {
  if (isRecipeCardType(type)) return "crafting-recipe";
  if (type === "Settlement Location Action") return "location-action";
  if (type === "Innovation Action") return "innovation-action";
  if (type === "Armor Set") return "armor-set";
}

export function customCardType(layout: Card["layout"]) {
  if (layout === "crafting-recipe") return "Custom recipe";
  if (layout === "location-action") return "Settlement Location Action";
  if (layout === "innovation-action") return "Innovation Action";
  if (layout === "armor-set") return "Armor Set";
  return "Custom";
}

export const cardTypes = {
  Ability: {
    primaryColor: "#24acde",
    secondaryColor: "#2365b8",
    accentColor: "#232323",
    background: "Paper",
    ribbon: "The Watcher",
    headerWatermarks: ["Swords"],
  },
  Disorder: {
    primaryColor: "#272727",
    secondaryColor: "#2c2e3b",
    accentColor: "#b3b3b3",
    background: "Disorder",
    ribbon: "The Watcher",
    headerWatermarks: [],
  },
  "Fighting Art": fightingArtStyle,
  Impairment: {
    primaryColor: "#93bc58",
    secondaryColor: "#3b4855",
    accentColor: "#232323",
    background: "White",
    ribbon: "The Watcher",
    headerWatermarks: ["Shadows"],
  },
  "Secret Fighting Art": fightingArtStyle,
  "Severe Injury": {
    primaryColor: "#e74201",
    secondaryColor: "#573845",
    accentColor: "#b3b3b3",
    background: "Injury",
    ribbon: "Injury Head",
    headerWatermarks: ["Shadows"],
  },
  Strain: { ...fightingArtStyle, background: "White", ribbon: "Strain", headerWatermarks: ["Fists", "Strain"] },
  "Armor Set": {
    primaryColor: "#aaaaaa",
    secondaryColor: "#565656",
    accentColor: "#000000",
    background: "Armor set",
    ribbon: "None",
    headerWatermarks: [],
  },
  ...recipeCardTypes,
  "Settlement Location Action": { ...recipeStyle, secondaryColor: "#46595e", accentColor: recipeCardTypes.Require.secondaryColor },
  "Innovation Action": {
    ...recipeStyle,
    background: "Innovation",
    primaryColor: "#d8c68c",
    secondaryColor: "#997c39",
    accentColor: recipeCardTypes.Require.secondaryColor,
  },
  Custom: {
    primaryColor: "#695984",
    secondaryColor: "#302940",
    accentColor: "#161419",
    background: "Paper",
    ribbon: "None",
    headerWatermarks: [],
  },
  "Custom recipe": recipeCardTypes.Generic,
} satisfies Record<string, CardTypeStyle>;

export const bodyTypography = {
  bodySize: { label: "Font size", min: 16, max: 42, step: 0.125 },
  lineHeight: { label: "Line height", min: 17.6, max: 64, step: 0.1 },
  bodyOffset: { label: "Vertical offset", min: -120, max: 120, step: 0.25 },
  horizontalOffset: { label: "Horizontal offset", min: -24, max: 24, step: 0.25 },
  letterSpacing: { label: "Letter spacing", min: -3, max: 3, step: 0.05 },
  paragraphGap: { label: "Paragraph gap", min: 0, max: 64, step: 0.25 },
  bleedMargin: { label: "Bleed margin", min: 0, max: 150, step: 1 },
};
type TypographyField = keyof typeof bodyTypography;
export const bodyTypographyDefaults = {
  bodySize: 30,
  lineHeight: 33,
  bodyOffset: 0,
  horizontalOffset: 0,
  letterSpacing: -1,
  paragraphGap: 29,
  bleedMargin: 60,
} satisfies Record<TypographyField, number>;

export const bodySizeSteps = [
  { label: "Small", offset: -6 },
  { label: "Medium", offset: 0 },
  { label: "Large", offset: 6 },
  { label: "Extra large", offset: 12 },
] as const;
export const bodySizeOptions = ["Autofit", ...bodySizeSteps.map(({ label }) => label), "Custom"] as const;

export type CardType = keyof typeof cardTypes;
export type Card = Omit<CardTypeStyle, "accentColor"> &
  Partial<Record<TypographyField, number>> & {
    type: CardType;
    title: string;
    subtitle: string;
    content: string;
    layout?: (typeof cardLayouts)[number];
    accentColor?: string;
    bodyColor: string;
    bodyTextColor: keyof typeof bodyTextColors;
    invertBody?: boolean;
    backgroundImage?: { bitmap: ImageBitmap; source: Blob; name: string; x: number; y: number; scale: number; opacity: number };
    typeface: BodyTypeface;
    bodySizeStep: (typeof bodySizeOptions)[number];
    fittedParagraphGap?: number;
    alignment: keyof typeof bodyAlignments;
    edgeRules: boolean;
    textOutline: boolean;
    reserveFooterSpace?: boolean;
    footer: string;
    additionalText?: string;
  };

export function isDark(hex: string) {
  const [red, green, blue] = (hex.slice(1).match(/../g) ?? []).map((channel) => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return red * 0.2126 + green * 0.7152 + blue * 0.0722 < 0.179;
}

export function cardAccentColor(card: Pick<Card, "type" | "accentColor">) {
  return card.accentColor ?? cardTypes[card.type].accentColor;
}

export type CardColorField = "primaryColor" | "secondaryColor" | "accentColor";

export function cardColor(card: Card, field: CardColorField) {
  if (field === "accentColor") return cardAccentColor(card);
  return card[field];
}

export function hasCardHeader({ title, subtitle }: Pick<Card, "title" | "subtitle">) {
  return !!(title.trim() || subtitle.trim());
}

export function cardHeaderPreset(type: CardType) {
  const { primaryColor, secondaryColor, headerWatermarks } = cardTypes[type];
  return { type, primaryColor, secondaryColor, accentColor: undefined, headerWatermarks, layout: cardTypeLayout(type) };
}

export const cardHeaderPresetFields = Object.keys(cardHeaderPreset("Ability")) as (keyof ReturnType<typeof cardHeaderPreset>)[];

function cardTypeChanges(card: Card, type: CardType) {
  if (isCustomCardType(type)) return { type, layout: cardTypeLayout(type), accentColor: cardAccentColor(card) };

  const subtitle =
    !isActionLayout(cardTypeLayout(type)) && !isRecipeCardType(type) && (!card.subtitle.trim() || card.subtitle === card.type.toLowerCase())
      ? type.toLowerCase()
      : card.subtitle;
  return { ...cardHeaderPreset(type), subtitle };
}

export function applyCardType(card: Card, type: CardType) {
  Object.assign(card, cardTypeChanges(card, type));
  if (card.layout === undefined) delete card.layout;
  if (card.accentColor === undefined) delete card.accentColor;
  return card;
}

export const cardDefaults = {
  ...bodyTypographyDefaults,
  bodyColor: "#ffffff",
  bodyTextColor: "auto",
  typeface: "Amplitude",
  bodySizeStep: "Medium",
  alignment: "balanced",
  edgeRules: false,
  textOutline: true,
} satisfies Partial<Card>;

export type BodySize = Pick<Card, "bodySize" | "bodySizeStep" | "lineHeight">;
export function bodySizeForPreset(
  card: BodySize,
  preset = bodySizeSteps.find(({ label }) => label === card.bodySizeStep) ?? bodySizeSteps[1],
) {
  if (card.bodySizeStep === "Custom") {
    return { size: typographyValue(card, "bodySize"), lineHeight: typographyValue(card, "lineHeight") };
  }
  const size = bodyTypographyDefaults.bodySize + preset.offset;
  return { size, lineHeight: bodyTypographyDefaults.lineHeight * (size / bodyTypographyDefaults.bodySize) };
}

export function bodyParagraphGap(card: Pick<Card, "bodySizeStep" | "paragraphGap" | "fittedParagraphGap">) {
  return card.bodySizeStep === "Custom" ? (card.fittedParagraphGap ?? card.paragraphGap) : card.paragraphGap;
}

export function setBodySizeStep(
  card: Card,
  step: Card["bodySizeStep"],
  preview?: { size: number; lineHeight: number; paragraphGap?: number },
) {
  if (step === card.bodySizeStep) return;
  if (step === "Custom") {
    const fitted = card.bodySizeStep === "Autofit" ? preview : undefined;
    if (fitted?.paragraphGap !== undefined && fitted.paragraphGap !== (card.paragraphGap ?? bodyTypographyDefaults.paragraphGap)) {
      card.fittedParagraphGap = fitted.paragraphGap;
    }
    const { size: bodySize, lineHeight } = fitted ?? bodySizeForPreset(card);
    Object.assign(card, { bodySize, lineHeight });
  } else if (card.bodySizeStep === "Custom") {
    const { bodySize, lineHeight } = bodyTypographyDefaults;
    Object.assign(card, { bodySize, lineHeight });
    delete card.fittedParagraphGap;
  }
  card.bodySizeStep = step;
}

export function setBodySpacing(card: Card, field: Exclude<TypographyField, "bodySize" | "lineHeight">, value: number | undefined) {
  if (field === "paragraphGap") delete card.fittedParagraphGap;
  card[field] = value;
}

export function typographyValue(card: Partial<Record<TypographyField, number>>, field: TypographyField) {
  const value = card[field];
  if (value === undefined || !Number.isFinite(value)) return bodyTypographyDefaults[field];
  const { min, max } = bodyTypography[field];
  return clamp(min, value, max);
}

export function cardFilename({ type, title }: Pick<Card, "type" | "title">, extension: "png" | "json") {
  if (extension === "png") {
    const name = title.replace(/[<>:"/\\|?*]/g, "-").trim();
    return `${[type, name].filter(Boolean).join(" - ")}.png`;
  }
  const name = title
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
  return `${name || "reference-card"}.json`;
}
