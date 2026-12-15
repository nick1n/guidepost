import { Option, Schema } from "effect";
import { cardTextLimits, type Card } from "./card-model";
import { ImportableCardFields } from "./card-snapshot";
import { alphabet, createShareOptionCodec, type ShareOptions } from "./share-options";
import { cardFromTemplate, templateIds } from "./templates";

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

// The optional Armor Set field occupies the last slot in the URL.
const shareTextFields = ["title", "subtitle", "content", "footer", "armorBonus"] as const;
const standardShareTextFields = shareTextFields.slice(0, -1);

function textFieldsFor(layout: unknown) {
  return layout === "armor-set" ? shareTextFields : standardShareTextFields;
}

const templateCodecs = new Map(
  templateIds.map((id) => {
    const { title, subtitle, content, footer, armorBonus, backgroundImage: _image, ...options } = cardFromTemplate(id);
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
          armorBonus: armorBonus?.replace(/\*(:hit-[a-z]+:)\*/g, "$1"),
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

export function encodeCardSharePrefix(options: ShareOptions & CheckboxOptions): string {
  let shortest: { id: string; suffix: string; baseline: CheckboxOptions } | undefined;
  for (const [id, codec] of templateCodecs) {
    const suffix = codec.encode(options);
    if (!shortest || suffix.length < shortest.suffix.length) shortest = { id, suffix, baseline: codec.baseline };
    if (!suffix) break;
  }
  if (!shortest) return "";
  const { id, suffix, baseline } = shortest;
  const mask = encodeCheckboxMask(options, baseline);
  // An uppercase template ID reserves the next character for the checkbox mask.
  return mask ? id.toUpperCase() + alphabet[mask] + suffix : id + suffix;
}

export function encodeCardShare(card: Card, prefix = encodeCardSharePrefix(card)): string {
  const defaults = templateCodecs.get(prefix.charAt(0).toLowerCase())?.defaultText;
  const fields = textFieldsFor(card.armorBonus ? card.layout : undefined);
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
    const templateId = prefix.charAt(0).toLowerCase();
    const codec = templateCodecs.get(templateId);
    if (!codec) return;
    const hasCheckboxes = prefix[0] !== templateId;
    const mask = hasCheckboxes ? alphabet.indexOf(prefix.charAt(1)) : 0;
    // Zero is implicit. Its character, A, is available for a longer mask.
    if (hasCheckboxes && (mask <= 0 || mask >= 2 ** checkboxFields.length)) return;
    const options = codec.read(prefix.slice(hasCheckboxes ? 2 : 1));
    if (!options) return;
    const text: Partial<Record<(typeof shareTextFields)[number], string>> = {};
    for (const [index, field] of textFieldsFor(options.layout).entries()) {
      const value = decodeField(segments[index] ?? "", codec.defaultText[field]);
      if (field !== "armorBonus" || value) text[field] = value;
    }
    const checkboxes = readCheckboxes(codec.baseline, mask);
    return Option.getOrUndefined(decodeFields({ ...options, ...checkboxes, ...text }));
  } catch {
    return;
  }
}
