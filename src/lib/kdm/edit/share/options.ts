import { isArmorBanner, ribbons } from "../model/ribbons";
import { headerWatermarkDefinitions, watermarksByShareIndex } from "../model/header-watermarks";
import {
  alignmentValues,
  bodySizeOptions,
  bodyTypefaces,
  textColorValues,
  bodySizeForPreset,
  bodySizeSteps,
  cardHeaderBorder,
  cardHeaderPreset,
  cardHeaderPresetFields,
  customCardType,
  type Card,
} from "../model/card";
import { backgroundByName } from "../model/backgrounds";
import { BASE64URL_ALPHABET as alphabet } from "#lib/constants.ts";
import { encodeColors, isCompactColor, readColors } from "./colors";
import { encodeCustomSize, encodeNumbers, isNumericField, readCustomSize, readNumbers, steppedValue } from "./numbers";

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
  "bleedMargin",
] as const satisfies readonly (keyof Card)[];
type Field = (typeof optionFields)[number];
export type ShareOptions = Pick<Card, Field>;

const watermarkTag = "(";
const armorBannerTag = ")";
const packedWatermarkCount = Math.min(6, watermarksByShareIndex.length);
const typographyTags = "5678";

const ribbonCodes = new Map<Card["ribbon"], string>([["None", "-A"]]);
for (const [name, { artwork, shareIndex }] of ribbons) {
  const tag = isArmorBanner(artwork) ? armorBannerTag : "-";
  ribbonCodes.set(name, tag + alphabet[shareIndex]);
}
const ribbonsByCode = new Map(Array.from(ribbonCodes, ([name, code]) => [code, name]));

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

const backgroundsByShareIndex: Card["background"][] = [];
for (const [name, { shareIndex }] of backgroundByName) {
  if (shareIndex !== undefined) backgroundsByShareIndex[shareIndex] = name;
}

// The first four groups can also be packed together as a typography code.
const menus = [
  ["typeface", bodyTypefaces],
  ["bodySizeStep", bodySizeOptions],
  ["alignment", alignmentValues],
  ["bodyTextColor", textColorValues],
] as const;

// Each choice takes one character, in order. Other ribbons and backgrounds use tagged pairs.
const shortCodes = [
  ...menus,
  ["background", ["Paper", "White", "Black", "Disorder", "Injury"]],
  ["type", [...headerPresetTypes, "Custom", "Custom recipe"]],
  ["layout", ["crafting-recipe", null]],
  [
    "ribbon",
    [
      "None",
      "The Watcher",
      "Phoenix",
      "Screaming Antelope",
      "White Lion",
      "Dung Beetle Knight",
      "Dragon King",
      "Flower Knight",
      "Smog Singers",
      "Crimson Crocodile",
      "Strain",
      "Injury Head",
      "Injury Body",
    ],
  ],
  ["letterSpacing", [-1, 0]],
  ["paragraphGap", [29, 0]],
] as const satisfies readonly { [K in Field]: readonly [K, readonly (NonNullable<ShareOptions[K]> | null)[]] }[Field][];

type OptionValue = ShareOptions[Field] | null;
const quickOptions: [Field, OptionValue][] = [];
const codesByField = new Map<Field, Map<OptionValue, string>>();
for (const [field, choices] of shortCodes) {
  const codes = new Map<OptionValue, string>();
  for (const value of choices) {
    codes.set(value, alphabet[quickOptions.length]);
    quickOptions.push([field, value]);
  }
  codesByField.set(field, codes);
}

function encodeMenus(card: ShareOptions, baseline: ShareOptions) {
  let changed = 0;
  let packed = 0;
  for (const [field, choices] of menus) {
    if (card[field] !== baseline[field]) changed++;
    const choice = choices.findIndex((value) => value === card[field]);
    if (choice < 0) return "";
    packed = packed * choices.length + choice;
  }
  return changed > 2 ? typographyTags[packed >> 6] + alphabet[packed & 63] : "";
}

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

function sameOption(value: ShareOptions[Field], previous: ShareOptions[Field]) {
  return value === previous || (Array.isArray(value) && Array.isArray(previous) && value.join() === previous.join());
}

function encodeExtendedValue(value: ShareOptions[Field] | null) {
  if (value === null) return "!";
  if (typeof value === "number") return String(value);
  if (typeof value === "object") {
    const indices = value.map((item) => headerWatermarkDefinitions[item].shareIndex);
    if (indices.every((index) => index >= 0 && index < alphabet.length)) return indices.map((index) => alphabet[index]).join("");
  }
  return "!" + encodeBase64(utf8.encode(JSON.stringify(value)));
}

function readExtendedValue(field: Field, value: string): unknown {
  if (value.startsWith("!")) return value.length === 1 ? null : readBase64Json(value.slice(1));
  if (isNumericField(field)) {
    const number = Number(value);
    return Number.isFinite(number) && String(number) === value ? number : undefined;
  }
  if (field === "headerWatermarks") return Array.from(value, (char) => watermarksByShareIndex[alphabet.indexOf(char)]);
}

function readWatermarkMask(mask: number) {
  return watermarksByShareIndex.filter((_, index) => index < packedWatermarkCount && mask & (1 << index));
}

function encodeChanges(card: ShareOptions, baseline: ShareOptions) {
  const menuCode = encodeMenus(card, baseline);
  let compact = menuCode;
  const skipped = new Set<string>();
  let extended = "";
  for (const [index, field] of optionFields.entries()) {
    const value = field === "background" && card.background === "Custom" ? "Paper" : card[field];
    const previous = baseline[field];
    if (sameOption(value, previous)) continue;
    if (menuCode && menus.some(([key]) => key === field)) continue;

    const code = codesByField.get(field)?.get(value ?? null);
    if (code) {
      compact += code;
      if (isNumericField(field)) skipped.add(field);
      continue;
    }
    if (field === "ribbon") {
      const code = ribbonCodes.get(card.ribbon);
      if (code) {
        compact += code;
        continue;
      }
    }
    if (field === "background") {
      const choice = backgroundByName.get(card.background)?.shareIndex;
      if (choice !== undefined) {
        compact += "_" + alphabet[choice];
        continue;
      }
    }
    if (isCompactColor(field, value) || isNumericField(field)) continue;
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
    extended += "~" + alphabet[index] + encodeExtendedValue(value ?? null);
  }

  const numbers = encodeNumbers(card, baseline, skipped);
  for (const field of numbers.literals) {
    const index = optionFields.indexOf(field);
    extended += "~" + alphabet[index] + encodeExtendedValue(card[field] ?? null);
  }
  return encodeColors(card, baseline) + compact + numbers.compact + extended;
}

type Shortcut = Partial<ShareOptions>;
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
    customSize && { ...customSize, lineHeight: steppedValue("lineHeight", customSize.lineHeight, 1) },
    customSize && { ...customSize, lineHeight: steppedValue("lineHeight", customSize.lineHeight, -1) },
    { letterSpacing: steppedValue("letterSpacing", baseline.letterSpacing ?? 0, 1) },
    { paragraphGap: steppedValue("paragraphGap", baseline.paragraphGap ?? 0, 1) },
  ];

  // A quick option that matches the template is unused at the start of the suffix.
  // The same character later in the suffix still has its regular meaning.
  const unused = quickOptions.flatMap(([field, value], index) => ((baseline[field] ?? null) === value ? [alphabet[index]] : []));
  const leading = new Map<string, LeadingShortcut>();
  for (const [index, code] of unused.entries()) {
    const shortcut = shortcuts[index];
    if (!shortcut) continue;
    const origin = { ...baseline, ...shortcut };
    const fields = optionFields.filter((field) => !sameOption(baseline[field], origin[field]));
    leading.set(code, { origin, fields });
  }
  return { leading, customHeaderCode: unused[1] };
}

function forEachEncoding(
  card: ShareOptions,
  baseline: ShareOptions,
  shortcuts: ReadonlyMap<string, LeadingShortcut>,
  visit: (suffix: string) => void,
) {
  const presetIndex = headerPresets.findIndex((header) => cardHeaderPresetFields.every((field) => sameOption(card[field], header[field])));
  function emit(code: string, origin: ShareOptions) {
    const changes = encodeChanges(card, origin);
    visit(code + changes);
    if (presetIndex >= 0 && changes.length >= 2) {
      visit(code + "@" + alphabet[presetIndex] + encodeChanges(card, { ...origin, ...headerPresets[presetIndex] }));
    }
    return changes.length;
  }

  if (emit("", baseline) <= 1) return;
  for (const [code, { origin, fields }] of shortcuts) {
    if (!fields.some((field) => sameOption(card[field], origin[field]))) continue;
    if (emit(code, origin) === 0) return;
  }
  const size = encodeCustomSize(card, baseline);
  if (size) {
    emit(size, { ...baseline, bodySizeStep: card.bodySizeStep, bodySize: card.bodySize, lineHeight: card.lineHeight });
  }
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
  let origin = shortcut?.origin ?? baseline;
  if (suffix.startsWith("[")) {
    const custom = readCustomSize(suffix, baseline);
    if (!custom) return;
    origin = custom;
    suffix = suffix.slice(3);
  } else if (shortcut) suffix = suffix.slice(1);
  const [compact, ...extended] = suffix.split("~");

  const values: ChangesByField = {};
  for (let index = 0; index < compact.length; index++) {
    const char = compact[index];
    const group = readNumbers(compact, index, origin) ?? readColors(compact, index);
    if (group) {
      Object.assign(values, group.values);
      index = group.index;
    } else if (typographyTags.includes(char)) {
      const low = alphabet.indexOf(compact[++index]);
      if (low < 0) return;
      let packed = typographyTags.indexOf(char) * 64 + low;
      for (let i = menus.length - 1; i >= 0; i--) {
        const [field, choices] = menus[i];
        values[field] = choices[packed % choices.length];
        packed = Math.floor(packed / choices.length);
      }
      if (packed) return;
    } else if (char === "-" || char === armorBannerTag) {
      const ribbon = ribbonsByCode.get(char + compact[++index]);
      if (!ribbon) return;
      values.ribbon = ribbon;
    } else if (char === "_") {
      const value = backgroundsByShareIndex[alphabet.indexOf(compact[++index])];
      if (value === undefined) return;
      values.background = value;
    } else if (char === "@") {
      if (index !== 0) return;
      const header = headerPresets[alphabet.indexOf(compact[++index])];
      if (!header) return;
      for (const field of cardHeaderPresetFields) values[field] = header[field] ?? null;
    } else if (char === watermarkTag) {
      const choice = alphabet.indexOf(compact[++index]);
      if (choice < 0 || choice >= 1 << packedWatermarkCount) return;
      values.headerWatermarks = readWatermarkMask(choice);
    } else {
      const option = quickOptions[alphabet.indexOf(char)];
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
  const { leading: shortcuts, customHeaderCode } = leadingShortcuts(baseline);
  return {
    customHeaderCode,
    forEachEncoding: (card: ShareOptions, visit: (suffix: string) => void) => forEachEncoding(card, baseline, shortcuts, visit),
    read: (suffix: string) => readOptions(suffix, baseline, shortcuts),
  };
}
