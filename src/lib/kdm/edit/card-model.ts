export const cardSize = 672;
export const cardTextLimits = { title: 90, subtitle: 90, content: 2500, footer: 90 } as const;

const ribbonLabels = {
  Watcher: "The Watcher",
  "Injury Head": "Injury Head",
  "Injury Body": "Injury Body",
  Strain: "Strain",
  BL: "Black Lion",
  "Crimson Crocodile": "Crimson Crocodile",
  DBK: "Dung Beetle Knight",
  DK: "Dragon King",
  FK: "Flower Knight",
  GRM: "Gorm",
  Homebrew: "Homebrew",
  LG: "Lion God",
  LK: "Lion Knight",
  LT: "Lonely Tree",
  MH: "Manhunter",
  PNIX: "Phoenix",
  RK: "Rose Knight",
  SA: "Screaming Antelope",
  SK: "Storm Knight",
  SM: "Slenderman",
  SPID: "Spidicules (green)",
  SPURK: "Spidicules (orange)",
  SS: "Sunstalker",
  Tyrant: "The Tyrant",
  WL: "White Lion",
  "SM plum": "Slenderman (plum)",
  "GRM bronze": "Gorm (bronze)",
  "Tyrant amber": "The Tyrant (amber)",
  "Black Knight": "Black Knight",
  "The King": "The King",
  "Luck wanderer": "Wanderer Luck",
  "Parasite Queen": "Parasite Queen",
  Pariah: "Pariah",
  "Red Witches": "Red Witches",
  "Hollow Heart": "Red Witches (Hollow Heart)",
  "Screaming God": "Screaming God",
  "Screaming Nukealope": "Screaming Nukealope",
  Aeneas: "Wanderer Aeneas",
  "Aeneas antelope": "Wanderer Aeneas (Screaming Antelope)",
  "Candy and Cola": "Wanderer Candy & Cola",
  "Death Drifter": "Wanderer Death Drifter",
  Goth: "Wanderer Goth",
  Preacher: "Wanderer Preacher",
  "Smog Singers": "Smog Singers",
  "Morgan the Savior": "Morgan the Savior",
  "Snow the Savior": "Snow the Savior",
  "The Gambler": "The Gambler",
  "Injury Arms": "Injury Arms",
  "Injury Legs": "Injury Legs",
  "Injury Waist": "Injury Waist",
  "Knowledge 0": "Knowledge (0)",
  "Knowledge 1": "Knowledge (1)",
  "Knowledge 2": "Knowledge (2)",
  "Knowledge 3": "Knowledge (3)",
  "Knowledge 4": "Knowledge (4)",
  "Knowledge 5": "Knowledge (5)",
  "Knowledge 6": "Knowledge (6)",
  "Knowledge unranked": "Knowledge (-)",
  None: "None",
};
export type Ribbon = keyof typeof ribbonLabels;
const ribbons = Object.keys(ribbonLabels) as Ribbon[];
export const ribbonOptions = ribbons
  .map((value) => ({ value, label: ribbonLabels[value] }))
  .sort((a, b) => a.label.localeCompare(b.label, "en"));
export const backgrounds = [
  "Paper",
  "White",
  "Black",
  "Disorder (Dark)",
  "Disorder (Light)",
  "Injury (Dark)",
  "Injury (Light)",
  "Custom",
] as const;
export const bodyTypefaces = ["Amplitude", "Nimbus", "Arial"] as const;
export const bodyTextColors = { auto: "Auto", light: "Light", dark: "Dark" } as const;
export const headerWatermarkLabels = {
  Ability: "Swords",
  "Fighting art": "Fists",
  Impairment: "Shadows",
  Strain: "Strain",
} as const;
type HeaderWatermark = keyof typeof headerWatermarkLabels;
export const headerWatermarks = Object.keys(headerWatermarkLabels) as HeaderWatermark[];
export type Background = (typeof backgrounds)[number];
type BodyTypeface = (typeof bodyTypefaces)[number];

type CardTypeStyle = {
  headerTop: string;
  headerBottom: string;
  background: Background;
  ribbon: Ribbon;
  headerWatermarks: readonly HeaderWatermark[];
};
const fightingArtStyle = {
  headerTop: "#f76b5d",
  headerBottom: "#9a302d",
  background: "Paper",
  ribbon: "Watcher",
  headerWatermarks: ["Fighting art"],
} as const;
export const cardTypes = {
  Ability: { headerTop: "#24acde", headerBottom: "#2365b8", background: "Paper", ribbon: "Watcher", headerWatermarks: ["Ability"] },
  Disorder: { headerTop: "#272727", headerBottom: "#2c2e3b", background: "Disorder (Dark)", ribbon: "Watcher", headerWatermarks: [] },
  "Fighting art": fightingArtStyle,
  Impairment: { headerTop: "#93bc58", headerBottom: "#3b4855", background: "White", ribbon: "Watcher", headerWatermarks: ["Impairment"] },
  "Secret fighting art": fightingArtStyle,
  "Severe injury": {
    headerTop: "#e74201",
    headerBottom: "#573845",
    background: "Injury (Dark)",
    ribbon: "Injury Head",
    headerWatermarks: ["Impairment"],
  },
  Strain: { ...fightingArtStyle, background: "White", ribbon: "Strain", headerWatermarks: ["Fighting art", "Strain"] },
  Custom: { headerTop: "#695984", headerBottom: "#302940", background: "Paper", ribbon: "None", headerWatermarks: [] },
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
export type Card = CardTypeStyle &
  Partial<Record<TypographyField, number>> & {
    type: CardType;
    title: string;
    subtitle: string;
    content: string;
    bodyColor: string;
    bodyTextColor: keyof typeof bodyTextColors;
    backgroundImage?: { bitmap: ImageBitmap; source: Blob; name: string; x: number; y: number; scale: number; opacity: number };
    typeface: BodyTypeface;
    bodySizeStep: BodySizeStep | "Autofit" | "Custom";
    fittedParagraphGap?: number;
    alignment: "balanced" | "pretty" | "center" | "left";
    edgeRules: boolean;
    textOutline: boolean;
    footer: string;
  };

export const cardDefaults = {
  ...bodyTypographyDefaults,
  bodyColor: "#ffffff",
  bodyTextColor: "auto",
  typeface: "Amplitude",
  bodySizeStep: "Medium",
  alignment: "balanced",
  edgeRules: false,
  textOutline: false,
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
  return Math.max(min, Math.min(max, value));
}

export function cardFilename(title: string, extension: "png" | "json" = "png") {
  const name = title
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
  return `${name || "reference-card"}.${extension}`;
}
