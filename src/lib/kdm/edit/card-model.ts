import { clamp } from "#lib/helpers.ts";
import { armorBannerLabels } from "./armor-banners";
import { recipeBackgroundOptionGroups } from "./recipe-backgrounds";

export const cardSize = 672;
export const cardTextLimits = { title: 90, subtitle: 90, content: 2500, footer: 90, armorBonus: 90 } as const;

const ribbonLabelsByGroup = {
  Core: {
    Watcher: "The Watcher",
    PNIX: "Phoenix",
    SA: "Screaming Antelope",
    WL: "White Lion",
  },
  EOD1: {
    DBK: "Dung Beetle Knight",
    DK: "Dragon King",
    FK: "Flower Knight",
    GRM: "Gorm",
    LG: "Lion God",
    LK: "Lion Knight",
    LT: "Lonely Tree",
    MH: "Manhunter",
    SM: "Slenderman",
    SPID: "Spidicules (green)",
    SPURK: "Spidicules (orange)",
    SS: "Sunstalker",
    Tyrant: "The Tyrant",
    "SM plum": "Slenderman (plum)",
    "GRM bronze": "Gorm (bronze)",
    "Tyrant amber": "The Tyrant (amber)",
  },
  EOD2: {
    "Black Knight": "Black Knight",
    "Parasite Queen": "Parasite Queen",
    Pariah: "Pariah",
    "Red Witches": "Red Witches",
    "Hollow Heart": "Red Witches (Hollow Heart)",
    "Screaming God": "Screaming God",
  },
  GCE: {
    "Crimson Crocodile": "Crimson Crocodile",
    "Smog Singers": "Smog Singers",
    "The Gambler": "The Gambler",
    "The King": "The King",
  },
  Other: {
    BL: "Black Lion",
    Homebrew: "Homebrew",
    RK: "Rose Knight",
    "Screaming Nukealope": "Screaming Nukealope",
    SK: "Storm Knight",
    Strain: "Strain",
  },
  Wanderers: {
    Luck: "Luck",
    Aeneas: "Aeneas",
    "Aeneas (Screaming Antelope)": "Aeneas (Screaming Antelope)",
    "Candy & Cola": "Candy & Cola",
    "Death Drifter": "Death Drifter",
    Goth: "Goth",
    Preacher: "Preacher",
  },
  Saviors: {
    "Morgan the Savior": "Morgan the Savior",
    "Snow the Savior": "Snow the Savior",
  },
  "Armor sets": {
    ...armorBannerLabels,
    "Clothed & Satiated": "Clothed & Satiated",
  },
  Injuries: {
    "Injury Arms": "Injury Arms",
    "Injury Body": "Injury Body",
    "Injury Head": "Injury Head",
    "Injury Legs": "Injury Legs",
    "Injury Waist": "Injury Waist",
  },
  Knowledge: {
    "Knowledge 0": "Knowledge (0)",
    "Knowledge 1": "Knowledge (1)",
    "Knowledge 2": "Knowledge (2)",
    "Knowledge 3": "Knowledge (3)",
    "Knowledge 4": "Knowledge (4)",
    "Knowledge 5": "Knowledge (5)",
    "Knowledge 6": "Knowledge (6)",
    "Knowledge unranked": "Knowledge (-)",
  },
};
type RibbonLabels = typeof ribbonLabelsByGroup;
type RibbonGroup = keyof RibbonLabels;
type GroupedRibbon = { [Group in RibbonGroup]: keyof RibbonLabels[Group] }[RibbonGroup];
export type Ribbon = GroupedRibbon | "None";

export const ribbonOptionGroups = Object.entries(ribbonLabelsByGroup).map(([label, labels]) => ({
  label,
  options: (Object.entries(labels) as [GroupedRibbon, string][])
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, "en")),
}));
export const ribbonOptions = [{ value: "None", label: "None" } as const, ...ribbonOptionGroups.flatMap(({ options }) => options)];

const standardBackgroundGroups = {
  Basic: ["White", "Black"],
  "Card textures": ["Paper", "Disorder", "Injury", "Armor set", "Armor set (white)"],
} as const;
export const backgroundOptionGroups = [
  ...Object.entries(standardBackgroundGroups).map(([label, backgrounds]) => ({
    label,
    options: backgrounds.map((value) => ({ value, label: value })),
  })),
  ...recipeBackgroundOptionGroups,
];
const backgroundOptions = backgroundOptionGroups.flatMap(({ options }) => [...options]);
export const backgrounds = [...backgroundOptions.map(({ value }) => value), "Custom"] as const;

export function backgroundLabel(background: Background) {
  return backgroundOptions.find(({ value }) => value === background)?.label ?? background;
}
export const bodyTypefaces = ["Amplitude", "Nimbus", "Arial"] as const;
export const bodyTextColors = { auto: "Auto", light: "Light", dark: "Dark" } as const;
export const headerWatermarkLabels = {
  Ability: "Swords",
  "Fighting art": "Fists",
  Impairment: "Shadows",
  Strain: "Strain",
  Watcher: "Watcher",
} as const;
type HeaderWatermark = keyof typeof headerWatermarkLabels;
export const headerWatermarks = Object.keys(headerWatermarkLabels) as HeaderWatermark[];
export type Background = (typeof backgrounds)[number];
type BodyTypeface = (typeof bodyTypefaces)[number];

type CardTypeStyle = {
  headerTop: string;
  headerBottom: string;
  headerBorder: string;
  background: Background;
  ribbon: Ribbon;
  headerWatermarks: readonly HeaderWatermark[];
};
const fightingArtStyle = {
  headerTop: "#f76b5d",
  headerBottom: "#9a302d",
  headerBorder: "#000000",
  background: "Paper",
  ribbon: "Watcher",
  headerWatermarks: ["Fighting art"],
} as const;
const recipeStyle = { headerTop: "#2b2b2b", background: "beacon-shield", ribbon: "None", headerWatermarks: [] } as const;
const recipeCardTypes = {
  Generic: { ...recipeStyle, headerBottom: "#3d3d3d", headerBorder: "#2b2b2b" },
  Require: { ...recipeStyle, headerBottom: "#85662d", headerBorder: "#6b5224" },
  Other: { ...recipeStyle, headerBottom: "#2b47a3", headerBorder: "#223988" },
} satisfies Record<string, CardTypeStyle>;
export const cardLayouts = ["crafting-recipe", "armor-set"] as const;

export function isRecipeCardType(type: CardType): type is keyof typeof recipeCardTypes | "Custom recipe" {
  return type === "Custom recipe" || Object.hasOwn(recipeCardTypes, type);
}

export function isCustomCardType(type: CardType) {
  return type === "Custom" || type === "Custom recipe";
}

export function cardTypeLayout(type: CardType): Card["layout"] {
  if (isRecipeCardType(type)) return "crafting-recipe";
  if (type === "Armor Set") return "armor-set";
}

export function customCardType(layout: Card["layout"]) {
  if (layout === "crafting-recipe") return "Custom recipe";
  if (layout === "armor-set") return "Armor Set";
  return "Custom";
}

export const cardTypes = {
  Ability: {
    headerTop: "#24acde",
    headerBottom: "#2365b8",
    headerBorder: "#232323",
    background: "Paper",
    ribbon: "Watcher",
    headerWatermarks: ["Ability"],
  },
  Disorder: {
    headerTop: "#272727",
    headerBottom: "#2c2e3b",
    headerBorder: "#b3b3b3",
    background: "Disorder",
    ribbon: "Watcher",
    headerWatermarks: [],
  },
  "Fighting Art": fightingArtStyle,
  Impairment: {
    headerTop: "#93bc58",
    headerBottom: "#3b4855",
    headerBorder: "#232323",
    background: "White",
    ribbon: "Watcher",
    headerWatermarks: ["Impairment"],
  },
  "Secret Fighting Art": fightingArtStyle,
  "Severe Injury": {
    headerTop: "#e74201",
    headerBottom: "#573845",
    headerBorder: "#b3b3b3",
    background: "Injury",
    ribbon: "Injury Head",
    headerWatermarks: ["Impairment"],
  },
  Strain: { ...fightingArtStyle, background: "White", ribbon: "Strain", headerWatermarks: ["Fighting art", "Strain"] },
  "Armor Set": {
    headerTop: "#aaaaaa",
    headerBottom: "#565656",
    headerBorder: "#000000",
    background: "Armor set",
    ribbon: "None",
    headerWatermarks: [],
  },
  ...recipeCardTypes,
  Custom: {
    headerTop: "#695984",
    headerBottom: "#302940",
    headerBorder: "#161419",
    background: "Paper",
    ribbon: "None",
    headerWatermarks: [],
  },
  "Custom recipe": recipeCardTypes.Generic,
} satisfies Record<string, CardTypeStyle>;

export const bodyTypography = {
  bodySize: { label: "Font size", min: 16, max: 42, step: 0.125 },
  lineHeight: { label: "Line height", min: 17.6, max: 64, step: 0.25 },
  bodyOffset: { label: "Vertical offset", min: -120, max: 120, step: 0.25 },
  horizontalOffset: { label: "Horizontal offset", min: -24, max: 24, step: 0.25 },
  letterSpacing: { label: "Letter spacing", min: -3, max: 3, step: 0.0625 },
  paragraphGap: { label: "Paragraph gap", min: 0, max: 64, step: 0.25 },
};
type TypographyField = keyof typeof bodyTypography;
export const bodyTypographyDefaults = {
  bodySize: 30,
  lineHeight: 33,
  bodyOffset: 0,
  horizontalOffset: 0,
  letterSpacing: -1,
  paragraphGap: 29,
} satisfies Record<TypographyField, number>;

export const bodySizeSteps = [
  { label: "Small", offset: -6 },
  { label: "Medium", offset: 0 },
  { label: "Large", offset: 6 },
  { label: "Extra large", offset: 12 },
] as const;
type BodySizeStep = (typeof bodySizeSteps)[number]["label"];

export type CardType = keyof typeof cardTypes;
export type Card = Omit<CardTypeStyle, "headerBorder"> &
  Partial<Record<TypographyField, number>> & {
    type: CardType;
    title: string;
    subtitle: string;
    content: string;
    layout?: (typeof cardLayouts)[number];
    headerBorder?: string;
    bodyColor: string;
    bodyTextColor: keyof typeof bodyTextColors;
    invertBody?: boolean;
    backgroundImage?: { bitmap: ImageBitmap; source: Blob; name: string; x: number; y: number; scale: number; opacity: number };
    typeface: BodyTypeface;
    bodySizeStep: BodySizeStep | "Autofit" | "Custom";
    fittedParagraphGap?: number;
    alignment: "balanced" | "pretty" | "center" | "left";
    edgeRules: boolean;
    textOutline: boolean;
    footer: string;
    armorBonus?: string;
  };

export function cardHeaderBorder(card: Pick<Card, "type" | "headerBorder">) {
  return card.headerBorder ?? cardTypes[card.type].headerBorder;
}

function cardTypeChanges(card: Card, type: CardType) {
  const layout = cardTypeLayout(type);
  if (isCustomCardType(type)) return { type, layout, headerBorder: cardHeaderBorder(card) };

  const subtitle =
    !isRecipeCardType(type) && (!card.subtitle.trim() || card.subtitle === card.type.toLowerCase()) ? type.toLowerCase() : card.subtitle;
  const { headerTop, headerBottom, headerWatermarks } = cardTypes[type];
  return { type, layout, subtitle, headerTop, headerBottom, headerWatermarks, headerBorder: undefined };
}

export function applyCardType(card: Card, type: CardType) {
  Object.assign(card, cardTypeChanges(card, type));
  if (card.layout === undefined) delete card.layout;
  if (card.headerBorder === undefined) delete card.headerBorder;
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

export function typographyValue(card: Partial<Record<TypographyField, number>>, field: TypographyField) {
  const value = card[field];
  if (value === undefined || !Number.isFinite(value)) return bodyTypographyDefaults[field];
  const { min, max } = bodyTypography[field];
  return clamp(min, value, max);
}

export function cardFilename(title: string, extension: "png" | "json" = "png") {
  const name = title
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
  return `${name || "reference-card"}.${extension}`;
}
