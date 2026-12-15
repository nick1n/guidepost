import { armorBannerNames, armorBannerSlot } from "./armor-banners";
import { ribbonsByQuickIndex, ribbonsByShareIndex } from "./card-ribbons";
import { watermarksByShareIndex } from "./header-watermarks";
import {
  bodySizeForPreset,
  bodySizeSteps,
  cardHeaderBorder,
  cardHeaderPreset,
  cardHeaderPresetFields,
  customCardType,
  type Card,
} from "./card-model";
import { recipeBackgroundShareEntries } from "./recipe-backgrounds";

export const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

// Table positions assign link codes. Add new fields at the end.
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
export type ShareOptions = Pick<Card, Field>;

const packedChoiceTag = "9";
const watermarkTag = "(";
const armorBannerTag = ")";
const packedWatermarkCount = Math.min(6, watermarksByShareIndex.length);
const quickCharacters = alphabet.slice(0, alphabet.indexOf(packedChoiceTag));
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
  // Keep the published ribbon block at 13 slots so later style codes retain their positions.
  ...ribbonsByQuickIndex.slice(0, 13).map((ribbon) => ["ribbon", ribbon] as const),
  ["letterSpacing", -1],
  ["letterSpacing", 0],
  ["letterSpacing", 1],
  ["paragraphGap", 0],
  ["paragraphGap", 29],
] as const satisfies readonly { [K in Field]: readonly [K, NonNullable<ShareOptions[K]> | null] }[Field][];

// Crests use a marker followed by a six-bit choice index.
const backgrounds: Card["background"][] = [];
for (const [index, background] of recipeBackgroundShareEntries) backgrounds[index] = background;
backgrounds[41] = "Armor set";
backgrounds[42] = "Armor set (white)";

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

// This order assigns link codes. Preset values come from the card model.
const headerPresetTypes = [
  "Ability",
  "Disorder",
  "Fighting Art",
  "Impairment",
  "Secret Fighting Art",
  "Severe Injury",
  "Strain",
  "Generic",
  "Require",
  "Other",
] as const;
const headerPresets = headerPresetTypes.map(cardHeaderPreset);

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
    const indices = value.map((item) => watermarksByShareIndex.findIndex((mark) => mark === item));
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
  if (field === "headerWatermarks") return Array.from(value, (char) => watermarksByShareIndex[alphabet.indexOf(char)]);
}

function readWatermarkMask(mask: number) {
  return watermarksByShareIndex.filter((_, index) => index < packedWatermarkCount && mask & (1 << index));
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
      const choices = field === "ribbon" ? ribbonsByShareIndex : backgrounds;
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
      const mask = watermarksByShareIndex.reduce(
        (bits, watermark, index) => bits | (index < packedWatermarkCount && value.includes(watermark) ? 1 << index : 0),
        0,
      );
      if (sameOption(value, readWatermarkMask(mask))) {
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

  return compact + extended;
}

function encodePresetChanges(card: ShareOptions, baseline: ShareOptions) {
  const direct = encodeChanges(card, baseline);
  if (direct.length <= 2) return direct;
  const presetIndex = headerPresets.findIndex((header) => cardHeaderPresetFields.every((field) => sameOption(card[field], header[field])));
  if (presetIndex < 0 || presetIndex >= alphabet.length) return direct;
  const header = headerPresets[presetIndex];
  const preset = "@" + alphabet[presetIndex] + encodeChanges(card, { ...baseline, ...header });
  return preset.length < direct.length ? preset : direct;
}

type Shortcut = Partial<Pick<ShareOptions, Field>>;
type LeadingShortcut = { origin: ShareOptions; fields: readonly Field[] };

function leadingShortcuts(baseline: ShareOptions) {
  const preset = bodySizeSteps.find(({ label }) => label === baseline.bodySizeStep);
  const size = preset && bodySizeForPreset(baseline, preset);
  const customSize = size && ({ bodySizeStep: "Custom", bodySize: size.size, lineHeight: size.lineHeight } as const);
  // Reserve these positions even when a particular template does not fill them.
  const shortcuts: (Shortcut | undefined)[] = [
    customSize,
    { type: customCardType(baseline.layout), headerBorder: cardHeaderBorder(baseline) },
    customSize && { ...customSize, bodySize: customSize.bodySize + 2 },
    customSize && { ...customSize, bodySize: customSize.bodySize - 2 },
    customSize && { ...customSize, lineHeight: customSize.lineHeight + 0.25 },
    customSize && { ...customSize, lineHeight: customSize.lineHeight - 0.25 },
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

function applyChanges(baseline: ShareOptions, values: ChangesByField) {
  const card: Record<string, unknown> = { ...baseline, headerWatermarks: [...baseline.headerWatermarks] };
  for (const [field, value] of Object.entries(values)) {
    if (value === null) delete card[field];
    else card[field] = value;
  }
  if (card.background === "Custom") return;
  return card;
}

function readOptions(suffix: string, baseline: ShareOptions, shortcuts: ReadonlyMap<string, LeadingShortcut>) {
  const shortcut = shortcuts.get(suffix[0]);
  const origin = shortcut?.origin ?? baseline;
  const [compact, ...extended] = (shortcut ? suffix.slice(1) : suffix).split("~");

  const values: ChangesByField = {};
  for (let index = 0; index < compact.length; index++) {
    const char = compact[index];
    const color = colorByTag.get(char);
    const number = numberByTag.get(char);
    if (char === "-" || char === "_") {
      const field = char === "-" ? "ribbon" : "background";
      const choices = char === "-" ? ribbonsByShareIndex : backgrounds;
      const value = choices[alphabet.indexOf(compact[++index])];
      if (value === undefined) return;
      values[field] = value;
    } else if (char === "@") {
      if (index !== 0) return;
      const header = headerPresets[alphabet.indexOf(compact[++index])];
      if (!header) return;
      for (const field of cardHeaderPresetFields) values[field] = header[field] ?? null;
    } else if (char === armorBannerTag) {
      const ribbon = armorBannerNames.get(alphabet.indexOf(compact[++index]));
      if (!ribbon) return;
      values.ribbon = ribbon;
    } else if (char === watermarkTag) {
      const choice = alphabet.indexOf(compact[++index]);
      if (choice < 0 || choice >= 1 << packedWatermarkCount) return;
      values.headerWatermarks = readWatermarkMask(choice);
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

  return applyChanges(origin, values);
}

export function createShareOptionCodec(template: ShareOptions) {
  const baseline = Object.fromEntries(
    optionFields.filter((field) => Object.hasOwn(template, field)).map((field) => [field, template[field]]),
  ) as ShareOptions;
  const shortcuts = leadingShortcuts(baseline);
  return {
    encode: (card: ShareOptions) => encodeOptions(card, baseline, shortcuts),
    read: (suffix: string) => readOptions(suffix, baseline, shortcuts),
  };
}
