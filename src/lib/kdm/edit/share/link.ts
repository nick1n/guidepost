import { Option, Schema } from "effect";
import { cardTextLimits, isActionLayout, type Card } from "../model/card";
import { ImportableCardFields } from "../model/snapshot";
import { BASE64URL_ALPHABET as alphabet } from "#lib/constants.ts";
import { smallDeltas } from "./numbers";
import { createShareOptionCodec, type ShareOptions } from "./options";
import { cardFromTemplate, templateIds } from "../model/templates";

// Each position assigns a checkbox bit. Append new checkboxes after the existing ones.
const checkboxFields = [
  ["edgeRules", false],
  ["textOutline", false],
  ["invertBody", undefined],
  ["reserveFooterSpace", undefined],
] as const;
type CheckboxOptions = Pick<Card, (typeof checkboxFields)[number][0]>;

function encodeCheckboxMask(options: CheckboxOptions, baseline: CheckboxOptions) {
  let mask = 0;
  for (const [index, [field]] of checkboxFields.entries()) {
    if (!!options[field] !== !!baseline[field]) mask |= 1 << index;
  }
  return mask;
}

function readCheckboxes(baseline: CheckboxOptions, mask: number) {
  const checkboxes: Partial<CheckboxOptions> = {};
  for (const [index, [field, unchecked]] of checkboxFields.entries()) {
    const checked = mask & (1 << index) ? !baseline[field] : !!baseline[field];
    const value = checked ? true : unchecked;
    if (value !== undefined) checkboxes[field] = value;
  }
  return checkboxes;
}

// The optional action tag or armor bonus occupies the last slot in the URL.
const shareTextFields = ["title", "subtitle", "content", "footer", "additionalText"] as const;
const standardShareTextFields = shareTextFields.slice(0, -1);

function textFieldsFor(layout: unknown) {
  return layout === "armor-set" || isActionLayout(layout) ? shareTextFields : standardShareTextFields;
}

const templateCodecs = new Map(
  templateIds.map((id) => {
    const { title, subtitle, content, footer, additionalText, backgroundImage: _image, ...options } = cardFromTemplate(id);
    return [
      id as string,
      {
        baseline: options,
        ...createShareOptionCodec(options),
        defaultText: {
          title,
          subtitle,
          content,
          footer,
          // The plus marker uses the template's armor bonus with every location active.
          additionalText: additionalText?.replace(/\*(:hit-[a-z]+:)\*/g, "$1"),
        },
      },
    ];
  }),
);

const decodeFields = Schema.decodeUnknownOption(ImportableCardFields);
// A BMP character can use three percent-escaped UTF-8 bytes. Allow room for the options.
const maxTextLength = Object.values(cardTextLimits).reduce((total, limit) => total + limit, 0);
const maxFragmentLength = maxTextLength * 9 + 2048;

function encodeText(text: string) {
  // Editable card files can contain isolated UTF-16 surrogates. Preserve those code units as %uXXXX.
  return text
    .split(/([\ud800-\udfff])/u)
    .map((part, index) => {
      if (index % 2) return "%u" + part.charCodeAt(0).toString(16);
      // Keep icon colons literal. Escape tildes so card text cannot form a browser fragment directive.
      return encodeURIComponent(part).replaceAll("%20", "+").replaceAll("~", "%7E").replaceAll("%3A", ":");
    })
    .join("");
}

function decodeText(segment: string) {
  return segment
    .split(/(%u[dD][89a-fA-F][0-9a-fA-F]{2})/)
    .map((part, index) => {
      if (index % 2) return String.fromCharCode(Number.parseInt(part.slice(2), 16));
      return decodeURIComponent(part.replaceAll("+", " "));
    })
    .join("");
}

function encodeField(text: string | undefined, defaultText?: string) {
  if (!text?.trim()) return "";
  return text === defaultText ? "+" : encodeText(text);
}

function decodeField(segment: string, defaultText = "") {
  const text = segment === "+" ? defaultText : decodeText(segment);
  return text.trim() ? text : "";
}

// Each row folds a frequent checkbox or leading option into the template character.
const prefixes = new Map<string, { id: string; mask: number; suffix: string }>();
const aliases = new Map<string, string>();
for (const [index, id] of templateIds.entries()) {
  const codec = templateCodecs.get(id);
  if (!codec) continue;
  for (const [codes, mask, suffix] of [
    ["0123456789-_OPQZ~", 2, ""],
    ["eglopqEGHKL.", 0, codec.customHeaderCode],
  ] as const) {
    const code = codes[index];
    if (!code || suffix === undefined || templateCodecs.has(code.toLowerCase())) continue;
    prefixes.set(code, { id, mask, suffix });
    aliases.set(id + mask + suffix, code);
  }
}

function prefixTemplate(prefix: string) {
  return prefixes.get(prefix[0])?.id ?? prefix.charAt(0).toLowerCase();
}

// Only the option prefix uses this wire format. A dot introduces a punctuation
// code, including for a literal dot. Tildes already separate extended fields.
const punctuation = "!*+,'{}.:;=?&$^|[]@()";
const escapes = [...punctuation, ...smallDeltas];
const escapeCodes = new Map(escapes.map((token, index) => [token, "." + alphabet[index]]));
const maskLimit = 1 << checkboxFields.length;
const sizeStart = maskLimit + 2 * punctuation.length;
// The final six codes combine the two size digits with both, vertical or
// horizontal offsets (0, 1, 2), optionally preceded by zero letter spacing (x).
const sizeExtras = ["0", "1", "2", "x0", "x1", "x2"];

function encodePrefix(id: string, mask: number, suffix: string) {
  const alias = aliases.get(id + mask + (mask ? "" : suffix.charAt(0)));
  // A lone uppercase template code toggles edge rules. Longer uppercase prefixes carry a mask or escape.
  if (mask === 1 && !suffix) return id.toUpperCase();
  let head = alias ?? id;
  if (mask) {
    head = alias ?? id.toUpperCase() + alphabet[mask];
  } else {
    // The two blocks after the masks cover a leading escape with or without a custom header.
    const custom = !!alias;
    if (custom) suffix = suffix.slice(1);
    const first = punctuation.indexOf(suffix[0]);
    const extra = !custom && suffix.startsWith("[") ? sizeExtras.findIndex((code) => suffix.startsWith(code, 3)) : -1;
    if (extra >= 0) {
      head = id.toUpperCase() + alphabet[sizeStart + extra] + suffix.slice(1, 3);
      suffix = suffix.slice(3 + sizeExtras[extra].length);
    } else if (first >= 0) {
      head = id.toUpperCase() + alphabet[maskLimit + first + (custom ? punctuation.length : 0)];
      suffix = suffix.slice(1);
    }
  }
  // A tagged small adjustment fits in the same two characters as a lone escape.
  let prefix = head;
  for (let index = 0; index < suffix.length; index++) {
    const char = suffix[index];
    if (/[A-Za-z0-9_~-]/.test(char)) {
      prefix += char;
      continue;
    }
    const pair = index + 1 < suffix.length ? escapeCodes.get(char + suffix[index + 1]) : undefined;
    const escape = pair ?? escapeCodes.get(char);
    if (!escape) throw new Error("Unknown share option character");
    prefix += escape;
    if (pair) index++;
  }
  return prefix;
}

function readPrefix(prefix: string) {
  if (!/^[A-Za-z0-9._~-]+$/.test(prefix)) return;
  const id = prefixTemplate(prefix);
  const codec = templateCodecs.get(id);
  if (!codec) return;
  const alias = prefixes.get(prefix[0]);
  let mask = alias?.mask ?? 0;
  let suffix = alias?.suffix ?? "";
  let index = 1;
  if (!alias && prefix[0] !== id && prefix.length === 1) mask = 1;
  else if (!alias && prefix[0] !== id) {
    const code = alphabet.indexOf(prefix[index++]);
    if (code <= 0) return;
    if (code < maskLimit) mask = code;
    else if (code >= sizeStart) {
      const digits = prefix.slice(index, index + 2);
      if (!/^[A-Za-z0-9_-]{2}$/.test(digits)) return;
      suffix = "[" + digits + sizeExtras[code - sizeStart];
      index += 2;
    } else {
      const escape = code - maskLimit;
      if (escape >= punctuation.length) suffix = codec.customHeaderCode;
      suffix += punctuation[escape % punctuation.length];
    }
  }
  for (; index < prefix.length; index++) {
    const char = prefix[index];
    if (char !== ".") suffix += char;
    else {
      const escaped = escapes[alphabet.indexOf(prefix[++index])];
      if (!escaped) return;
      suffix += escaped;
    }
  }
  return { codec, mask, suffix };
}

export function encodeCardSharePrefix(options: ShareOptions & CheckboxOptions & Partial<Pick<Card, "subtitle">>): string {
  const actionLayout = isActionLayout(options.layout);
  let shortest = "";
  for (const [id, codec] of templateCodecs) {
    const matchingAction = actionLayout && options.layout === codec.baseline.layout && options.subtitle === codec.defaultText.subtitle;
    const mask = encodeCheckboxMask(options, codec.baseline);
    // Escaping and template aliases can change which representation is shortest.
    codec.forEachEncoding(options, (suffix) => {
      const prefix = encodePrefix(id, mask, suffix);
      if (!shortest || prefix.length < shortest.length || (matchingAction && prefix.length === shortest.length)) shortest = prefix;
    });
    if (shortest.length === 1 && (matchingAction || !actionLayout)) break;
  }
  return shortest;
}

export function encodeCardShare(card: Card, prefix = encodeCardSharePrefix(card)): string {
  const defaults = templateCodecs.get(prefixTemplate(prefix))?.defaultText;
  const fields = textFieldsFor(card.additionalText ? card.layout : undefined);
  const segments = [prefix, ...fields.map((field) => encodeField(card[field], defaults?.[field]))];
  while (segments.length > 1 && segments.at(-1) === "") segments.pop();
  return segments.join("/") + "/";
}

export function decodeCardShare(hash: string): Card | undefined {
  const encoded = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!encoded || encoded.length > maxFragmentLength) return;

  try {
    const [prefix, ...segments] = (encoded.endsWith("/") ? encoded.slice(0, -1) : encoded).split("/");
    if (segments.length > shareTextFields.length || segments.at(-1) === "") return;
    if (segments.some((segment) => segment.includes("~"))) return;
    const parsed = readPrefix(prefix);
    if (!parsed) return;
    const { codec, mask, suffix } = parsed;
    const options = codec.read(suffix);
    if (!options) return;
    const text: Partial<Record<(typeof shareTextFields)[number], string>> = {};
    for (const [index, field] of textFieldsFor(options.layout).entries()) {
      const value = decodeField(segments[index] ?? "", codec.defaultText[field]);
      if (field !== "additionalText" || value) text[field] = value;
    }
    const checkboxes = readCheckboxes(codec.baseline, mask);
    return Option.getOrUndefined(decodeFields({ ...options, ...checkboxes, ...text }));
  } catch {
    return;
  }
}
