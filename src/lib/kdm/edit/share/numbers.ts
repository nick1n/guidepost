import { bodySizeForPreset, bodyTypography } from "../model/card";
import { BASE64URL_ALPHABET as alphabet } from "#lib/constants.ts";
import type { ShareOptions } from "./options";

const numericOptions = [
  [".", "bodySize"],
  [":", "lineHeight"],
  [";", "bodyOffset"],
  ["=", "horizontalOffset"],
  ["?", "letterSpacing"],
  ["&", "paragraphGap"],
  ["$", "fittedParagraphGap"],
  ["^", "bleedMargin"],
] as const;

const numericFields = new Set<string>(numericOptions.map(([, field]) => field));
// The first four nonzero zigzag values represent one or two steps in either direction.
export const smallDeltas = numericOptions.flatMap(([tag]) => [1, 2, 3, 4].map((delta) => tag + alphabet[delta]));
const groupedCount = 6;
const numericGroupTag = "4";
const fixedGroupTag = "|";
const verticalOffset = { bodyOffset: 2 };
const horizontalOffset = { horizontalOffset: -2 };
const offsets = [{ ...verticalOffset, ...horizontalOffset }, verticalOffset, horizontalOffset];
type NumericField = (typeof numericOptions)[number][1];

// Use integer ticks so decimal inputs survive a round trip without rounding imported values.
function ticksPerUnit(field: NumericField) {
  return 1 / bodyTypography[field === "fittedParagraphGap" ? "paragraphGap" : field].step;
}

export function steppedValue(field: NumericField, origin: number, steps: number) {
  const scale = ticksPerUnit(field);
  return (Math.round(origin * scale) + steps) / scale;
}

export function isNumericField(field: string) {
  return numericFields.has(field);
}

// Zigzag the signed delta, then store five bits per character with a continuation bit.
const deltaDigits = 3;
const maxDelta = (32 ** deltaDigits - 2) / 2;

function packDelta(field: NumericField, value: number, origin: number) {
  const scale = ticksPerUnit(field);
  const delta = Math.round(value * scale) - Math.round(origin * scale);
  if (Math.abs(delta) > maxDelta || steppedValue(field, origin, delta) !== value) return;
  return delta < 0 ? -delta * 2 - 1 : delta * 2;
}

function encodeDelta(remaining: number) {
  let encoded = "";
  while (remaining >= 32) {
    encoded += alphabet[(remaining & 31) | 32];
    remaining >>= 5;
  }
  return encoded + alphabet[remaining];
}

function unpackDelta(packed: number) {
  return packed & 1 ? -((packed + 1) >> 1) : packed >> 1;
}

// Custom sizes near a template's displayed preset fit in two signed six-bit deltas.
export function encodeCustomSize(card: ShareOptions, baseline: ShareOptions) {
  if (card.bodySizeStep !== "Custom" || card.bodySize === undefined || card.lineHeight === undefined) return;
  const preset = bodySizeForPreset(baseline);
  const size = packDelta("bodySize", card.bodySize, preset.size);
  const height = packDelta("lineHeight", card.lineHeight, preset.lineHeight);
  if (size === undefined || height === undefined || size >= 64 || height >= 64) return;
  return "[" + alphabet[size] + alphabet[height];
}

export function readCustomSize(suffix: string, baseline: ShareOptions): ShareOptions | undefined {
  const size = alphabet.indexOf(suffix[1]);
  const height = alphabet.indexOf(suffix[2]);
  if (size < 0 || height < 0) return;
  const preset = bodySizeForPreset(baseline);
  return {
    ...baseline,
    bodySizeStep: "Custom",
    bodySize: steppedValue("bodySize", preset.size, unpackDelta(size)),
    lineHeight: steppedValue("lineHeight", preset.lineHeight, unpackDelta(height)),
  };
}

function readDelta(compact: string, start: number) {
  let packed = 0;
  for (let digit = 0; digit < deltaDigits; digit++) {
    const index = start + digit;
    const part = alphabet.indexOf(compact[index]);
    if (part < 0) return;
    packed |= (part & 31) << (digit * 5);
    if (part < 32) return { index, delta: unpackDelta(packed) };
  }
}

export function encodeNumbers(card: ShareOptions, baseline: ShareOptions, skip: ReadonlySet<string>) {
  let compact = "";
  let tagged = "";
  let mask = 0;
  let digits = "";
  let fixedMask = 0;
  let fixedDigits = "";
  let outliers = "";
  const literals: NumericField[] = [];
  const vertical = card.bodyOffset === verticalOffset.bodyOffset && baseline.bodyOffset !== card.bodyOffset;
  const horizontal = card.horizontalOffset === horizontalOffset.horizontalOffset && baseline.horizontalOffset !== card.horizontalOffset;
  if (vertical && horizontal) compact += "0";
  else if (vertical) compact += "1";
  else if (horizontal) compact += "2";

  for (const [bit, [tag, field]] of numericOptions.entries()) {
    const value = card[field];
    if (value === baseline[field] || skip.has(field)) continue;
    if ((vertical && field === "bodyOffset") || (horizontal && field === "horizontalOffset")) continue;
    if (typeof value !== "number") {
      literals.push(field);
      continue;
    }

    const origin = baseline[field] ?? 0;
    const packed = packDelta(field, value, origin);
    if (packed === undefined) {
      literals.push(field);
      continue;
    }

    const delta = encodeDelta(packed);
    if (bit >= groupedCount) {
      compact += tag + delta;
      continue;
    }
    mask |= 1 << bit;
    digits += delta;
    tagged += tag + delta;
    if (packed < alphabet.length) {
      fixedMask |= 1 << bit;
      fixedDigits += alphabet[packed];
    } else outliers += tag + delta;
  }

  // A dedicated tag replaces the mask when only the two offset bits are present.
  const fixed = (fixedMask === 0b001100 ? "]" : fixedGroupTag + alphabet[fixedMask]) + fixedDigits + outliers;
  const variable = numericGroupTag + alphabet[mask] + digits;
  let group = tagged;
  if (fixed.length < group.length) group = fixed;
  if (variable.length < group.length) group = variable;
  return { compact: compact + group, literals };
}

export function readNumbers(compact: string, index: number, origin: ShareOptions) {
  const tag = compact[index];
  const offset = offsets["012".indexOf(tag)];
  if (offset) return { index, values: offset };
  const values: Partial<ShareOptions> = {};
  if (tag === numericGroupTag || tag === fixedGroupTag || tag === "]") {
    const mask = tag === "]" ? 0b001100 : alphabet.indexOf(compact[++index]);
    if (mask <= 0) return;
    for (let bit = 0; bit < groupedCount; bit++) {
      if (!(mask & (1 << bit))) continue;
      const [, field] = numericOptions[bit];
      if (tag !== numericGroupTag) {
        const packed = alphabet.indexOf(compact[++index]);
        if (packed < 0) return;
        values[field] = steppedValue(field, origin[field] ?? 0, unpackDelta(packed));
      } else {
        const parsed = readDelta(compact, index + 1);
        if (!parsed) return;
        values[field] = steppedValue(field, origin[field] ?? 0, parsed.delta);
        index = parsed.index;
      }
    }
    return { index, values };
  }

  const option = numericOptions.find(([marker]) => marker === tag);
  if (!option) return;
  const [, field] = option;
  const parsed = readDelta(compact, index + 1);
  if (!parsed) return;
  values[field] = steppedValue(field, origin[field] ?? 0, parsed.delta);
  return { index: parsed.index, values };
}
