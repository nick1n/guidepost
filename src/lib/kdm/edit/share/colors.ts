import { BASE64URL_ALPHABET as alphabet } from "#lib/constants.ts";
import type { ShareOptions } from "./options";

const colorFields = ["primaryColor", "secondaryColor", "accentColor", "bodyColor"] as const;
const rawTags = "!*+,";
const paletteTag = "9";
const groupTag = "3";
const repeatedTag = "'";
const grayTag = "{";
const shorthandTag = "}";

// The palette index occupies four bits of the published field and color code.
const palette = [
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

export function isCompactColor(field: keyof ShareOptions, value: ShareOptions[keyof ShareOptions]): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/.test(value) && colorFields.some((colorField) => field === colorField);
}

function pack(value: number, digits: number) {
  let encoded = "";
  for (let digit = 0; digit < digits; digit++) {
    encoded = alphabet[value & 63] + encoded;
    value >>>= 6;
  }
  return encoded;
}

function unpack(compact: string, start: number, digits: number) {
  let value = 0;
  for (let index = start; index < start + digits; index++) {
    const digit = alphabet.indexOf(compact[index]);
    if (digit < 0) return;
    value = (value << 6) | digit;
  }
  return value;
}

function rgb(value: number) {
  return "#" + value.toString(16).padStart(6, "0");
}

function fieldsInMask(mask: number) {
  return colorFields.filter((_, index) => mask & (1 << index));
}

function grayLevel(color: number) {
  const level = color & 255;
  return color === level * 0x010101 ? level : undefined;
}

function paletteExtension(code: number, variant = 0) {
  return paletteTag + alphabet[(variant << 4) | code];
}

// Codes 12 to 14 extend the palette. The high bits select the layout.
function encodePackedColors(colors: number[], mask: number) {
  const levels = colors.map(grayLevel);
  const [first, second] = levels;
  if (first !== undefined && second !== undefined && levels.every((level) => level !== undefined)) {
    if (colors.length >= 3) {
      const packed = colors.reduce((packed, color) => (packed << 8) | (color & 255), colors.length === 4 ? 0 : mask);
      return paletteExtension(13, colors.length - 3) + pack(packed, colors.length + 2);
    }
    if (mask === 3) return paletteExtension(12) + pack((first << 8) | second, 3);
    const delta = second - first;
    if (delta >= -16 && delta <= 15) {
      return paletteExtension(12, 1) + pack((mask << 13) | (first << 5) | (delta + 16), 3);
    }
  }
  if (mask === 3) {
    let deltas = 0;
    for (const shift of [16, 8, 0]) {
      const delta = ((colors[1] >> shift) & 255) - ((colors[0] >> shift) & 255);
      if (delta < -8 || delta > 7) return;
      deltas = (deltas << 4) | (delta + 8);
    }
    return paletteExtension(14) + pack(colors[0], 4) + pack(deltas, 2);
  }
}

export function encodeColors(card: ShareOptions, baseline: ShareOptions) {
  const changed = colorFields.map((field) => {
    const value = card[field];
    return isCompactColor(field, value) && value !== baseline[field] ? value : undefined;
  });
  let compact = encodeColorFields(changed);
  if (compact.length <= 5) return compact;
  const changedMask = changed.reduce((bits, value, index) => (value === undefined ? bits : bits | (1 << index)), 0);
  // Visit only subsets of fields that actually changed.
  for (let mask = changedMask; mask; mask = (mask - 1) & changedMask) {
    if (!(mask & (mask - 1))) continue;
    const chosen = changed.filter((_, index) => mask & (1 << index));
    if (!chosen.every((value) => value !== undefined)) continue;
    const packed = encodePackedColors(
      chosen.map((value) => Number.parseInt(value.slice(1), 16)),
      mask,
    );
    if (!packed || packed.length >= compact.length) continue;
    const combined = packed + encodeColorFields(changed.map((value, index) => (mask & (1 << index) ? undefined : value)));
    if (combined.length < compact.length) compact = combined;
  }
  return compact;
}

function encodeColorFields(changed: (string | undefined)[]) {
  const masks = new Map<string, number>();
  for (const [index, value] of changed.entries()) {
    if (value === undefined) continue;
    masks.set(value, (masks.get(value) ?? 0) | (1 << index));
  }

  let compact = "";
  let raw = "";
  let tagged = "";
  for (const [value, mask] of masks) {
    const common = palette.findIndex((color) => color === value);
    const paletteCode =
      common < 0 ? "" : colorFields.map((_, index) => (mask & (1 << index) ? paletteTag + alphabet[(index << 4) | common] : "")).join("");
    const [red, green, blue] = [value.slice(1, 3), value.slice(3, 5), value.slice(5, 7)];
    const gray = red === green && green === blue;
    const shorthand = red[0] === red[1] && green[0] === green[1] && blue[0] === blue[1];
    let length = 6;
    if (gray) length = 3;
    else if (shorthand) length = 4;
    if (paletteCode && paletteCode.length <= length) {
      compact += paletteCode;
    } else if (gray) {
      compact += grayTag + pack((mask << 8) | Number.parseInt(red, 16), 2);
    } else if (shorthand) {
      compact += shorthandTag + pack((mask << 12) | Number.parseInt(red[0] + green[0] + blue[0], 16), 3);
    } else {
      const encoded = pack(Number.parseInt(value.slice(1), 16), 4);
      const fieldIndex = Math.log2(mask);
      if (Number.isInteger(fieldIndex)) {
        raw += encoded;
        tagged += rawTags[fieldIndex] + encoded;
      } else compact += repeatedTag + alphabet[mask] + encoded;
    }
  }
  return compact + (raw.length === colorFields.length * 4 ? groupTag + raw : tagged);
}

function readPackedColors(compact: string, index: number, choice: number): ReturnType<typeof readColors> {
  const code = choice & 15;
  const variant = choice >> 4;
  const values: Partial<ShareOptions> = {};
  if (code === 14 && variant === 0) {
    const first = unpack(compact, index + 1, 4);
    const deltas = unpack(compact, index + 5, 2);
    if (first === undefined || deltas === undefined) return;
    let second = 0;
    for (const shift of [16, 8, 0]) {
      const channel = ((first >> shift) & 255) + ((deltas >> (shift / 2)) & 15) - 8;
      if (channel < 0 || channel > 255) return;
      second = (second << 8) | channel;
    }
    values.primaryColor = rgb(first);
    values.secondaryColor = rgb(second);
    return { index: index + 6, values };
  }

  let fields: readonly (typeof colorFields)[number][];
  let levels: number[];
  let digits: number;
  if (code === 12 && variant <= 1) {
    digits = 3;
    const packed = unpack(compact, index + 1, digits);
    if (packed === undefined) return;
    if (variant === 0) {
      if (packed >> 16) return;
      fields = fieldsInMask(3);
      levels = [packed >> 8, packed & 255];
    } else {
      const first = (packed >> 5) & 255;
      const second = first + (packed & 31) - 16;
      if (packed >> 17 || second < 0 || second > 255) return;
      fields = fieldsInMask(packed >> 13);
      if (fields.length !== 2) return;
      levels = [first, second];
    }
  } else if (code === 13 && variant <= 1) {
    const count = variant + 3;
    digits = count + 2;
    const packed = unpack(compact, index + 1, digits);
    if (packed === undefined) return;
    if (count === 4) {
      if (alphabet.indexOf(compact[index + 1]) > 3) return;
      fields = colorFields;
    } else {
      if (packed >>> 28) return;
      fields = fieldsInMask(packed >>> 24);
    }
    if (fields.length !== count) return;
    levels = fields.map((_, index) => (packed >>> ((count - index - 1) * 8)) & 255);
  } else return;

  for (const [index, field] of fields.entries()) values[field] = rgb(levels[index] * 0x010101);
  return { index: index + digits, values };
}

export function readColors(compact: string, index: number): { index: number; values: Partial<ShareOptions> } | undefined {
  const tag = compact[index];
  const values: Partial<ShareOptions> = {};
  const rawField = colorFields[rawTags.indexOf(tag)];
  if (tag === paletteTag) {
    const choice = unpack(compact, index + 1, 1);
    if (choice === undefined) return;
    const value = palette[choice & 15];
    if (!value) return readPackedColors(compact, index + 1, choice);
    values[colorFields[choice >> 4]] = value;
    index++;
  } else if (tag === groupTag || rawField) {
    for (const field of rawField ? [rawField] : colorFields) {
      const value = unpack(compact, index + 1, 4);
      if (value === undefined) return;
      values[field] = rgb(value);
      index += 4;
    }
  } else if (tag === repeatedTag || tag === grayTag || tag === shorthandTag) {
    let mask: number;
    let value: string;
    if (tag === repeatedTag) {
      mask = alphabet.indexOf(compact[index + 1]);
      const packed = unpack(compact, index + 2, 4);
      if (packed === undefined) return;
      value = rgb(packed);
      index += 5;
    } else if (tag === grayTag) {
      const packed = unpack(compact, index + 1, 2);
      if (packed === undefined) return;
      mask = packed >> 8;
      value = rgb((packed & 255) * 0x010101);
      index += 2;
    } else {
      const packed = unpack(compact, index + 1, 3);
      if (packed === undefined) return;
      mask = packed >> 12;
      const hex = (packed & 0xfff).toString(16).padStart(3, "0");
      value = "#" + hex.replaceAll(/./g, "$&$&");
      index += 3;
    }
    if (mask <= 0 || mask >= 1 << colorFields.length) return;
    for (const [bit, field] of colorFields.entries()) {
      if (mask & (1 << bit)) values[field] = value;
    }
  } else return;

  return { index, values };
}
