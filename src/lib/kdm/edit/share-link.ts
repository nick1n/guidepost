import { Option, Schema } from "effect";
import { cardTextLimits, type Card } from "./card-model";
import { ImportableCardFields } from "./card-snapshot";
import { createShareOptionCodec, type ShareOptions } from "./share-options";
import { cardFromTemplate, templateIds, templateShareArmorBonus } from "./templates";

const templateCodecs = new Map(
  templateIds.map((id) => {
    const { title, subtitle, content, footer, armorBonus, backgroundImage: _image, ...options } = cardFromTemplate(id);
    return [
      id as string,
      {
        ...createShareOptionCodec(options),
        defaultText: {
          title,
          subtitle,
          content,
          footer,
          armorBonus: templateShareArmorBonus(id) ?? armorBonus,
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

function encodeField(text: string, defaultText?: string) {
  if (!text.trim()) return "";
  return text === defaultText ? "+" : encodeText(text);
}

function decodeField(segment: string, defaultText = "") {
  const text = segment === "+" ? defaultText : decodeText(segment);
  return text.trim() ? text : "";
}

export function encodeCardSharePrefix(options: ShareOptions): string {
  let shortest = "";
  for (const [id, codec] of templateCodecs) {
    const prefix = id + codec.encode(options);
    if (!shortest || prefix.length < shortest.length) shortest = prefix;
    if (prefix.length === 1) break;
  }
  return shortest;
}

export function encodeCardShare(card: Card, prefix = encodeCardSharePrefix(card)): string {
  const defaults = templateCodecs.get(prefix[0])?.defaultText;
  const segments = [
    prefix,
    encodeField(card.title, defaults?.title),
    encodeField(card.subtitle, defaults?.subtitle),
    encodeField(card.content, defaults?.content),
    encodeField(card.footer, defaults?.footer),
  ];
  const armorBonus = card.armorBonus;
  if (armorBonus && card.layout === "armor-set") segments.push(encodeField(armorBonus, defaults?.armorBonus));
  while (segments.length > 1 && segments.at(-1) === "") segments.pop();
  return segments.join("/") + "/";
}

export function decodeCardShare(hash: string): Card | undefined {
  const encoded = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!encoded || encoded.length > maxFragmentLength) return;

  try {
    const segments = (encoded.endsWith("/") ? encoded.slice(0, -1) : encoded).split("/");
    if (segments.length > 6 || (segments.length > 1 && segments.at(-1) === "")) return;
    const [prefix, title = "", subtitle = "", content = "", footer = "", bonusSegment = ""] = segments;
    if (segments.slice(1).some((segment) => segment.includes("~"))) return;
    const codec = templateCodecs.get(prefix[0]);
    if (!codec) return;
    const options = codec.read(prefix.slice(1));
    if (!options) return;
    const defaults = codec.defaultText;
    const armorBonus = options.layout === "armor-set" ? decodeField(bonusSegment, defaults.armorBonus) : "";

    return Option.getOrUndefined(
      decodeFields({
        ...options,
        title: decodeField(title, defaults.title),
        subtitle: decodeField(subtitle, defaults.subtitle),
        content: decodeField(content, defaults.content),
        footer: decodeField(footer, defaults.footer),
        ...(armorBonus ? { armorBonus } : {}),
      }),
    );
  } catch {
    return;
  }
}
