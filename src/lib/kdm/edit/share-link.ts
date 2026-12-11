import { Option, Schema } from "effect";
import { cardTextLimits, type Card } from "./card-model";
import { ImportableCardFields } from "./card-snapshot";
import { createShareOptionCodec, type ShareOptions } from "./share-options";

const textFields = ["title", "subtitle", "content", "footer"] as const;

// Freeze the options and single-character IDs so published links outlive template changes.
const analyzeOptions: ShareOptions = {
  type: "Ability",
  headerTop: "#24acde",
  headerBottom: "#2365b8",
  headerWatermarks: ["Ability"],
  background: "Paper",
  ribbon: "Watcher",
  bodyColor: "#ffffff",
  bodyTextColor: "auto",
  typeface: "Amplitude",
  bodySizeStep: "Large",
  alignment: "balanced",
  edgeRules: true,
  textOutline: true,
  bodySize: 30,
  lineHeight: 33,
  bodyOffset: 0,
  horizontalOffset: 0,
  letterSpacing: -1,
  paragraphGap: 29,
};
const fightingArt = {
  headerTop: "#f76b5d",
  headerBottom: "#9a302d",
  headerWatermarks: ["Fighting art"],
  bodySizeStep: "Medium",
} as const satisfies Partial<ShareOptions>;
const templateOverrides = {
  a: {},
  c: {
    type: "Require",
    layout: "crafting-recipe",
    headerTop: "#2b2b2b",
    headerBottom: "#85662d",
    headerWatermarks: [],
    background: "beacon-shield",
    ribbon: "None",
    bodyColor: "#000000",
    bodySizeStep: "Medium",
    alignment: "left",
    edgeRules: false,
    letterSpacing: 0,
  },
  d: {
    type: "Disorder",
    headerTop: "#272727",
    headerBottom: "#2c2e3b",
    headerWatermarks: [],
    background: "Disorder",
    bodySizeStep: "Medium",
    edgeRules: false,
  },
  f: { ...fightingArt, type: "Fighting Art", ribbon: "Crimson Crocodile", edgeRules: false },
  i: {
    type: "Impairment",
    headerTop: "#93bc58",
    headerBottom: "#3b4855",
    headerWatermarks: ["Impairment"],
    background: "White",
    bodySizeStep: "Extra large",
  },
  s: { ...fightingArt, type: "Secret Fighting Art", ribbon: "Smog Singers", edgeRules: false },
  j: {
    type: "Severe Injury",
    headerTop: "#e74201",
    headerBottom: "#573845",
    headerWatermarks: ["Impairment"],
    background: "Injury",
    ribbon: "Injury Body",
    edgeRules: false,
  },
  t: { ...fightingArt, type: "Strain", headerWatermarks: ["Fighting art", "Strain"], background: "White", ribbon: "Strain" },
  r: {
    type: "Custom",
    headerTop: "#ffb200",
    headerBottom: "#ffb200",
    headerWatermarks: [],
    background: "Injury",
    ribbon: "None",
    invertBody: true,
    bodySizeStep: "Medium",
    edgeRules: false,
  },
} satisfies Record<string, Partial<ShareOptions>>;
const templateCodecs = new Map(
  Object.entries(templateOverrides).map(([id, overrides]) => [id, createShareOptionCodec({ ...analyzeOptions, ...overrides })]),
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
  return [prefix, ...textFields.map((field) => encodeText(card[field])), ""].join("/");
}

export function decodeCardShare(hash: string): Card | undefined {
  const encoded = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!encoded || encoded.length > maxFragmentLength) return;

  try {
    const segments = encoded.split("/");
    if (segments.length === 6 && segments[5] === "") segments.pop();
    if (segments.length !== 5) return;
    const [prefix, title, subtitle, content, footer] = segments;
    const options = templateCodecs.get(prefix[0])?.read(prefix.slice(1));
    if (!options) return;

    return Option.getOrUndefined(
      decodeFields({
        ...options,
        title: decodeText(title),
        subtitle: decodeText(subtitle),
        content: decodeText(content),
        footer: decodeText(footer),
      }),
    );
  } catch {
    return;
  }
}
