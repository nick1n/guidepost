import { armorBannerNames, armorBannerSlot } from "./armor-banners";
import type { Card } from "./card-model";

const flags = { edgeRules: 1, textOutline: 2, invertBody: 4 };
const flagCharacters = "ABCDEFGH";
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

// Unversioned links are v1. Append to these tables only. Reserve a new prefix
// for incompatible changes so the v1 decoder can still read published links.
const optionFields = [
  "type",
  "headerTop",
  "headerBottom",
  "headerBorder",
  "headerWatermarks",
  "background",
  "ribbon",
  "bodyColor",
  "bodyTextColor",
  "typeface",
  "bodySizeStep",
  "alignment",
  "layout",
  "bodySize",
  "lineHeight",
  "bodyOffset",
  "horizontalOffset",
  "letterSpacing",
  "paragraphGap",
  "fittedParagraphGap",
] as const satisfies readonly (keyof Card)[];
type Field = (typeof optionFields)[number];
export type ShareOptions = Pick<Card, Field | keyof typeof flags>;

const packedChoiceTag = "9";
const watermarkTag = "(";
const armorBannerTag = ")";
// These bits are independent of picker order. Unlisted marks use the extended encoding.
const watermarks = ["Ability", "Fighting art", "Impairment", "Strain", "Watcher"] as const satisfies Card["headerWatermarks"];
const packedWatermarks = watermarks.slice(0, 6);
const quickCharacters = alphabet.slice(flagCharacters.length, alphabet.indexOf(packedChoiceTag));
const quickOptions = [
  ["typeface", "Amplitude"],
  ["typeface", "Nimbus"],
  ["typeface", "Arial"],
  ["bodySizeStep", "Autofit"],
  ["bodySizeStep", "Small"],
  ["bodySizeStep", "Medium"],
  ["bodySizeStep", "Large"],
  ["bodySizeStep", "Extra large"],
  ["bodySizeStep", "Custom"],
  ["alignment", "balanced"],
  ["alignment", "center"],
  ["alignment", "left"],
  ["alignment", "pretty"],
  ["bodyTextColor", "auto"],
  ["bodyTextColor", "light"],
  ["bodyTextColor", "dark"],
  ["background", "Paper"],
  ["background", "White"],
  ["background", "Black"],
  ["background", "Disorder"],
  ["background", "Injury"],
  ["type", "Ability"],
  ["type", "Disorder"],
  ["type", "Fighting Art"],
  ["type", "Impairment"],
  ["type", "Secret Fighting Art"],
  ["type", "Severe Injury"],
  ["type", "Strain"],
  ["type", "Generic"],
  ["type", "Require"],
  ["type", "Other"],
  ["type", "Custom"],
  ["type", "Custom recipe"],
  ["layout", "crafting-recipe"],
  ["layout", null],
  ["ribbon", "None"],
  ["ribbon", "Watcher"],
  ["ribbon", "PNIX"],
  ["ribbon", "SA"],
  ["ribbon", "WL"],
  ["ribbon", "DBK"],
  ["ribbon", "DK"],
  ["ribbon", "FK"],
  ["ribbon", "Smog Singers"],
  ["ribbon", "Crimson Crocodile"],
  ["ribbon", "Strain"],
  ["ribbon", "Injury Head"],
  ["ribbon", "Injury Body"],
  ["letterSpacing", -1],
  ["letterSpacing", 0],
  ["letterSpacing", 1],
  ["paragraphGap", 0],
  ["paragraphGap", 29],
] as const satisfies readonly { [K in Field]: readonly [K, NonNullable<ShareOptions[K]> | null] }[Field][];

// The remaining ribbons and crests use a marker followed by a six-bit choice index.
const ribbons = [
  "None",
  "Watcher",
  "PNIX",
  "SA",
  "WL",
  "DBK",
  "DK",
  "FK",
  "GRM",
  "LG",
  "LK",
  "LT",
  "MH",
  "SM",
  "SPID",
  "SPURK",
  "SS",
  "Tyrant",
  "SM plum",
  "GRM bronze",
  "Tyrant amber",
  "Black Knight",
  "Parasite Queen",
  "Pariah",
  "Red Witches",
  "Hollow Heart",
  "Screaming God",
  "Crimson Crocodile",
  "Smog Singers",
  "The Gambler",
  "The King",
  "BL",
  "Homebrew",
  "RK",
  "Screaming Nukealope",
  "SK",
  "Strain",
  "Luck",
  "Aeneas",
  "Aeneas (Screaming Antelope)",
  "Candy & Cola",
  "Death Drifter",
  "Goth",
  "Preacher",
  "Morgan the Savior",
  "Snow the Savior",
  "Injury Arms",
  "Injury Body",
  "Injury Head",
  "Injury Legs",
  "Injury Waist",
  "Knowledge 0",
  "Knowledge 1",
  "Knowledge 2",
  "Knowledge 3",
  "Knowledge 4",
  "Knowledge 5",
  "Knowledge 6",
  "Knowledge unranked",
  "Clothed & Satiated",
] as const satisfies readonly Card["ribbon"][];
const backgrounds = [
  "beacon-shield",
  "butcher",
  "gold-smoke-knight",
  "kings-man",
  "phoenix",
  "screaming-antelope",
  "the-hand",
  "watcher",
  "white-lion",
  "dragon-king",
  "dung-beetle-knight",
  "flower-knight",
  "gorm",
  "lion-god",
  "lion-knight",
  "lonely-tree",
  "manhunter",
  "slenderman",
  "spidicules",
  "sunstalker",
  "the-tyrant",
  "black-knight",
  "frogdog",
  "parasite-queen",
  "pariah",
  "red-witches",
  "screaming-god",
  "atnas-the-child-eater",
  "crimson-crocodile",
  "gambler",
  "godhand",
  "king",
  "smog-singers",
  "ancient-butcher",
  "dung-beetle-baron",
  "verdant-lord",
  "wise-one",
  "infant-sunstalker",
  "killennium-butcher",
  "screaming-nukealope",
  "seed-pattern",
  "Armor set",
  "Armor set (white)",
] as const satisfies readonly Card["background"][];

const utf8 = new TextEncoder();
const decodeUtf8 = new TextDecoder("utf-8", { fatal: true });

function encodeBase64(bytes: Iterable<number>) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function readBase64(encoded: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(encoded) || encoded.length % 4 === 1) return;
  return atob(encoded.replaceAll("-", "+").replaceAll("_", "/"));
}

function readBase64Json(encoded: string): unknown {
  const binary = readBase64(encoded);
  if (binary === undefined) return;
  return JSON.parse(decodeUtf8.decode(Uint8Array.from(binary, (char) => char.charCodeAt(0))));
}

// The punctuation tags distinguish these values from the single-character choices.
const colorOptions = [
  ["!", "headerTop"],
  ["*", "headerBottom"],
  ["+", "headerBorder"],
  [",", "bodyColor"],
] as const satisfies readonly (readonly [string, Field])[];
// A six-bit choice reserves two bits for the field and four for the palette index.
const colorsPerField = 16;
const commonColors = [
  "#000000",
  "#ffffff",
  "#232323",
  "#b3b3b3",
  "#2b2b2b",
  "#6b5224",
  "#223988",
  "#161419",
  "#24acde",
  "#2365b8",
  "#f76b5d",
  "#9a302d",
] as const;
const numericOptions = [
  [".", "bodySize", 0.125],
  [":", "lineHeight", 0.25],
  [";", "bodyOffset", 0.25],
  ["=", "horizontalOffset", 0.25],
  ["?", "letterSpacing", 0.0625],
  ["&", "paragraphGap", 0.25],
  ["$", "fittedParagraphGap", 0.25],
] as const satisfies readonly (readonly [string, Field, number])[];
const colorByTag = new Map<string, Field>(colorOptions);
type NumericField = (typeof numericOptions)[number][1];
const numberByTag = new Map<string, { field: NumericField; step: number }>(
  numericOptions.map(([tag, field, step]) => [tag, { field, step }]),
);
const numericFields = new Set<Field>(numericOptions.map(([, field]) => field));

const headerFields = ["type", "headerTop", "headerBottom", "headerBorder", "headerWatermarks", "layout"] as const;
type Header = Pick<ShareOptions, (typeof headerFields)[number]>;
function headerPreset(
  type: Card["type"],
  headerTop: string,
  headerBottom: string,
  headerWatermarks: Card["headerWatermarks"],
  layout?: Card["layout"],
): Header {
  return { type, headerTop, headerBottom, headerWatermarks, layout };
}

// Freeze the original named headers instead of reading the editor's current presets.
const headerPresets = [
  headerPreset("Ability", "#24acde", "#2365b8", ["Ability"]),
  headerPreset("Disorder", "#272727", "#2c2e3b", []),
  headerPreset("Fighting Art", "#f76b5d", "#9a302d", ["Fighting art"]),
  headerPreset("Impairment", "#93bc58", "#3b4855", ["Impairment"]),
  headerPreset("Secret Fighting Art", "#f76b5d", "#9a302d", ["Fighting art"]),
  headerPreset("Severe Injury", "#e74201", "#573845", ["Impairment"]),
  headerPreset("Strain", "#f76b5d", "#9a302d", ["Fighting art", "Strain"]),
  headerPreset("Generic", "#2b2b2b", "#3d3d3d", [], "crafting-recipe"),
  headerPreset("Require", "#2b2b2b", "#85662d", [], "crafting-recipe"),
  headerPreset("Other", "#2b2b2b", "#2b47a3", [], "crafting-recipe"),
];

function sameOption(value: ShareOptions[Field], previous: ShareOptions[Field]) {
  return value === previous || (Array.isArray(value) && Array.isArray(previous) && value.join() === previous.join());
}

function encodeColor(value: string) {
  const color = Number.parseInt(value.slice(1), 16);
  return encodeBase64([color >> 16, (color >> 8) & 255, color & 255]);
}

function readColor(value: string) {
  if (value.length !== 4) return;
  const binary = readBase64(value);
  if (binary !== undefined) return "#" + Array.from(binary, (byte) => byte.charCodeAt(0).toString(16).padStart(2, "0")).join("");
}

// Zigzag the signed step delta, then store five bits per character with one continuation bit.
const deltaDigits = 3;
const maxDelta = (32 ** deltaDigits - 2) / 2;
function encodeDelta(value: number, origin: number, step: number) {
  const delta = (value - origin) / step;
  if (!Number.isInteger(delta) || Math.abs(delta) > maxDelta || origin + delta * step !== value) return;
  let remaining = delta < 0 ? -delta * 2 - 1 : delta * 2;
  let encoded = "";
  while (remaining >= 32) {
    encoded += alphabet[(remaining & 31) | 32];
    remaining >>= 5;
  }
  return encoded + alphabet[remaining];
}

function readDelta(compact: string, start: number) {
  let packed = 0;
  for (let digit = 0; digit < deltaDigits; digit++) {
    const index = start + digit;
    const part = alphabet.indexOf(compact[index]);
    if (part < 0) return;
    packed |= (part & 31) << (digit * 5);
    if (part < 32) return { index, delta: packed & 1 ? -((packed + 1) >> 1) : packed >> 1 };
  }
}

function encodeExtendedValue(value: ShareOptions[Field] | null) {
  if (value === null) return "!";
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    const indices = value.map((item) => watermarks.findIndex((mark) => mark === item));
    if (indices.every((index) => index >= 0 && index < alphabet.length)) return indices.map((index) => alphabet[index]).join("");
  }
  return "!" + encodeBase64(utf8.encode(JSON.stringify(value)));
}

function readExtendedValue(field: Field, value: string): unknown {
  if (value.startsWith("!")) return value.length === 1 ? null : readBase64Json(value.slice(1));
  if (numericFields.has(field)) {
    const number = Number(value);
    return Number.isFinite(number) && String(number) === value ? number : undefined;
  }
  if (field === "headerWatermarks") return Array.from(value, (char) => watermarks[alphabet.indexOf(char)]);
}

function encodeChanges(card: ShareOptions, baseline: ShareOptions) {
  let compact = "";
  let extended = "";
  for (const [index, field] of optionFields.entries()) {
    const value = field === "background" && card.background === "Custom" ? "Paper" : card[field];
    const previous = baseline[field];
    if (sameOption(value, previous)) continue;

    const quickIndex = quickOptions.findIndex(([key, preset]) => key === field && preset === (value ?? null));
    if (quickIndex >= 0 && quickIndex < quickCharacters.length) {
      compact += quickCharacters[quickIndex];
      continue;
    }
    if (field === "ribbon" || field === "background") {
      const marker = field === "ribbon" ? "-" : "_";
      const choices = field === "ribbon" ? ribbons : backgrounds;
      const choice = choices.findIndex((option) => option === value);
      if (choice >= 0 && choice < alphabet.length) {
        compact += marker + alphabet[choice];
        continue;
      }
      if (field === "ribbon" && typeof value === "string") {
        const slot = armorBannerSlot(value);
        const code = slot === undefined ? undefined : alphabet[slot];
        if (code !== undefined) {
          compact += armorBannerTag + code;
          continue;
        }
      }
    }
    const colorIndex = colorOptions.findIndex(([, key]) => key === field);
    if (colorIndex >= 0 && typeof value === "string" && /^#[\da-f]{6}$/.test(value)) {
      const common = commonColors.findIndex((color) => color === value);
      const code = alphabet[colorIndex * colorsPerField + common];
      if (common >= 0 && common < colorsPerField && code) compact += packedChoiceTag + code;
      else compact += colorOptions[colorIndex][0] + encodeColor(value);
      continue;
    }
    if (field === "headerWatermarks" && Array.isArray(value)) {
      const mask = packedWatermarks.reduce((bits, watermark, index) => bits | (value.includes(watermark) ? 1 << index : 0), 0);
      if (
        sameOption(
          value,
          packedWatermarks.filter((_, index) => mask & (1 << index)),
        )
      ) {
        compact += watermarkTag + alphabet[mask];
        continue;
      }
    }
    const number = numericOptions.find(([, key]) => key === field);
    if (number && typeof value === "number") {
      const delta = encodeDelta(value, baseline[number[1]] ?? 0, number[2]);
      if (delta && delta.length <= String(value).length) {
        compact += number[0] + delta;
        continue;
      }
    }
    extended += "~" + alphabet[index] + encodeExtendedValue(value ?? null);
  }

  const changedFlags =
    (card.edgeRules !== baseline.edgeRules ? flags.edgeRules : 0) |
    (card.textOutline !== baseline.textOutline ? flags.textOutline : 0) |
    (!!card.invertBody !== !!baseline.invertBody ? flags.invertBody : 0);
  return compact + (changedFlags ? flagCharacters[changedFlags] : "") + extended;
}

function encodePresetChanges(card: ShareOptions, baseline: ShareOptions) {
  const direct = encodeChanges(card, baseline);
  if (direct.length <= 2) return direct;
  const presetIndex = headerPresets.findIndex((header) => headerFields.every((field) => sameOption(card[field], header[field])));
  if (presetIndex < 0 || presetIndex >= alphabet.length) return direct;
  const header = headerPresets[presetIndex];
  const preset = "@" + alphabet[presetIndex] + encodeChanges(card, { ...baseline, ...header, headerBorder: undefined });
  return preset.length < direct.length ? preset : direct;
}

const presetBodySizes: Partial<Record<Card["bodySizeStep"], number>> = { Small: 24, Medium: 30, Large: 36, "Extra large": 42 };
const customTypes = { "crafting-recipe": "Custom recipe", "armor-set": "Armor Set" } satisfies Record<
  NonNullable<Card["layout"]>,
  Card["type"]
>;
const templateBorderColors: Partial<Record<Card["type"], string>> = {
  Ability: "#232323",
  Require: "#6b5224",
  Disorder: "#b3b3b3",
  "Fighting Art": "#000000",
  Impairment: "#232323",
  "Secret Fighting Art": "#000000",
  "Severe Injury": "#b3b3b3",
  Strain: "#000000",
  "Armor Set": "#000000",
  Custom: "#161419",
};

type Shortcut = Partial<Pick<ShareOptions, Field>>;
type LeadingShortcut = { origin: ShareOptions; fields: readonly Field[] };

function leadingShortcuts(baseline: ShareOptions) {
  const bodySize = presetBodySizes[baseline.bodySizeStep];
  const lineHeight = bodySize === undefined ? undefined : 33 * (bodySize / 30);
  const customSize = { bodySizeStep: "Custom", bodySize, lineHeight } as const;
  const headerBorder = baseline.headerBorder ?? templateBorderColors[baseline.type];
  const customType = baseline.layout ? customTypes[baseline.layout] : "Custom";
  // Reserve these positions even when a particular template does not fill them.
  const shortcuts: (Shortcut | undefined)[] = [
    lineHeight === undefined ? undefined : customSize,
    headerBorder === undefined ? undefined : { type: customType, headerBorder },
    bodySize === undefined ? undefined : { ...customSize, bodySize: bodySize + 2 },
    bodySize === undefined ? undefined : { ...customSize, bodySize: bodySize - 2 },
    lineHeight === undefined ? undefined : { ...customSize, lineHeight: lineHeight + 0.25 },
    lineHeight === undefined ? undefined : { ...customSize, lineHeight: lineHeight - 0.25 },
    { bodyOffset: (baseline.bodyOffset ?? 0) + 2 },
    { horizontalOffset: (baseline.horizontalOffset ?? 0) - 2 },
    { letterSpacing: (baseline.letterSpacing ?? 0) + 0.0625 },
    { paragraphGap: (baseline.paragraphGap ?? 0) + 0.25 },
  ];

  // A quick option that matches the template is unused at the start of the suffix.
  // The same character later in the suffix still has its regular meaning.
  const unused = quickOptions.flatMap(([field, value], index) => ((baseline[field] ?? null) === value ? [quickCharacters[index]] : []));
  const leading = new Map<string, LeadingShortcut>();
  for (const [index, code] of unused.entries()) {
    const shortcut = shortcuts[index];
    if (!shortcut) continue;
    const origin = { ...baseline, ...shortcut };
    const fields = optionFields.filter((field) => !sameOption(baseline[field], origin[field]));
    leading.set(code, { origin, fields });
  }
  return leading;
}

function encodeOptions(card: ShareOptions, baseline: ShareOptions, shortcuts: ReadonlyMap<string, LeadingShortcut>) {
  let shortest = encodePresetChanges(card, baseline);
  if (shortest.length <= 1) return shortest;
  for (const [code, { origin, fields }] of shortcuts) {
    if (!fields.some((field) => sameOption(card[field], origin[field]))) continue;
    const candidate = code + encodePresetChanges(card, origin);
    if (candidate.length < shortest.length) shortest = candidate;
    if (shortest.length === 1) break;
  }
  return shortest;
}

type ChangesByField = Partial<Record<Field, unknown>>;

function applyChanges(baseline: ShareOptions, changedFlags: number, values: ChangesByField) {
  const card: Record<string, unknown> = { ...baseline, headerWatermarks: [...baseline.headerWatermarks] };
  for (const [field, value] of Object.entries(values)) {
    if (value === null) delete card[field];
    else card[field] = value;
  }
  if (card.background === "Custom") return;
  if (changedFlags & flags.edgeRules) card.edgeRules = !baseline.edgeRules;
  if (changedFlags & flags.textOutline) card.textOutline = !baseline.textOutline;
  if (changedFlags & flags.invertBody) {
    if (baseline.invertBody) delete card.invertBody;
    else card.invertBody = true;
  }
  return card;
}

function readOptions(suffix: string, baseline: ShareOptions, shortcuts: ReadonlyMap<string, LeadingShortcut>) {
  const shortcut = shortcuts.get(suffix[0]);
  const origin = shortcut?.origin ?? baseline;
  const [compact, ...extended] = (shortcut ? suffix.slice(1) : suffix).split("~");

  const values: ChangesByField = {};
  let changedFlags = 0;
  for (let index = 0; index < compact.length; index++) {
    const char = compact[index];
    const flag = flagCharacters.indexOf(char);
    const color = colorByTag.get(char);
    const number = numberByTag.get(char);
    if (flag >= 0) {
      if (index !== compact.length - 1) return;
      changedFlags = flag;
    } else if (char === "-" || char === "_") {
      const field = char === "-" ? "ribbon" : "background";
      const choices = char === "-" ? ribbons : backgrounds;
      const value = choices[alphabet.indexOf(compact[++index])];
      if (value === undefined) return;
      values[field] = value;
    } else if (char === "@") {
      if (index !== 0) return;
      const header = headerPresets[alphabet.indexOf(compact[++index])];
      if (!header) return;
      for (const field of headerFields) values[field] = header[field] ?? null;
    } else if (char === armorBannerTag) {
      const ribbon = armorBannerNames.get(alphabet.indexOf(compact[++index]));
      if (!ribbon) return;
      values.ribbon = ribbon;
    } else if (char === watermarkTag) {
      const choice = alphabet.indexOf(compact[++index]);
      if (choice < 0 || choice >= 1 << packedWatermarks.length) return;
      values.headerWatermarks = packedWatermarks.filter((_, bit) => choice & (1 << bit));
    } else if (char === packedChoiceTag) {
      const choice = alphabet.indexOf(compact[++index]);
      const field = colorOptions[Math.floor(choice / colorsPerField)]?.[1];
      const value = commonColors[choice % colorsPerField];
      if (!field || !value) return;
      values[field] = value;
    } else if (color) {
      const value = readColor(compact.slice(index + 1, index + 5));
      if (value === undefined) return;
      values[color] = value;
      index += 4;
    } else if (number) {
      const parsed = readDelta(compact, index + 1);
      if (!parsed) return;
      values[number.field] = (origin[number.field] ?? 0) + parsed.delta * number.step;
      index = parsed.index;
    } else {
      const option = quickOptions[quickCharacters.indexOf(char)];
      if (!option) return;
      const [field, value] = option;
      values[field] = value;
    }
  }

  for (const entry of extended) {
    const field = optionFields[alphabet.indexOf(entry[0])];
    if (!field || Object.hasOwn(values, field)) return;
    const value = readExtendedValue(field, entry.slice(1));
    if (value === undefined) return;
    values[field] = value;
  }

  return applyChanges(origin, changedFlags, values);
}

export function createShareOptionCodec(baseline: ShareOptions) {
  const shortcuts = leadingShortcuts(baseline);
  return {
    encode: (card: ShareOptions) => encodeOptions(card, baseline, shortcuts),
    read: (suffix: string) => readOptions(suffix, baseline, shortcuts),
  };
}
