import { Option, Schema } from "effect";
import { cardTextLimits, type Card } from "./card-model";
import { ImportableCardFields } from "./card-snapshot";
import { createShareOptionCodec, type ShareOptions } from "./share-options";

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
  h: {
    type: "Armor Set",
    layout: "armor-set",
    headerTop: "#aaaaaa",
    headerBottom: "#565656",
    headerWatermarks: [],
    background: "Armor set",
    bodySizeStep: "Medium",
    alignment: "center",
    edgeRules: false,
    textOutline: false,
    letterSpacing: -0.5,
    ribbon: "Clothed & Satiated",
  },
} satisfies Record<string, Partial<ShareOptions>>;
const templateCodecs = new Map(
  Object.entries(templateOverrides).map(([id, overrides]) => [id, createShareOptionCodec({ ...analyzeOptions, ...overrides })]),
);

// Freeze published subtitle defaults independently of the current editor templates.
const templateSubtitles = new Map([
  ["a", "ability"],
  ["c", ":require: Paint required"],
  ["d", "disorder"],
  ["f", "fighting art"],
  ["i", "impairment"],
  ["s", "secret fighting art"],
  ["j", "severe body injury"],
  ["t", "fighting art, strain"],
  ["r", "(During Survivors' Turn)"],
  ["m", "(During Monster's Turn)"],
  ["h", "Hybrid Armor Set"],
]);
const subtitleTemplates = new Map(Array.from(templateSubtitles, ([id, subtitle]) => [subtitle, id]));
const templateArmorBonuses = new Map([["h", "+1\n:hit-head: :hit-arms: :hit-body: :hit-waist: :hit-legs:"]]);
// The last field can be omitted for the preset default. Keep blank and unset bonuses explicit.
const blankArmorBonus = "!";
const unsetArmorBonus = "!!";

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
  const subtitleTemplate = subtitleTemplates.get(card.subtitle);
  // Reserve a leading + for template shortcuts, including future subtitle IDs.
  const subtitle = subtitleTemplate
    ? `+${subtitleTemplate === prefix[0] ? "" : subtitleTemplate}`
    : encodeText(card.subtitle).replace(/^\+/, "%20");
  let bonus = card.armorBonus;
  if (bonus !== undefined && card.layout !== "armor-set") bonus = undefined;
  let encodedBonus = "";
  if (bonus !== templateArmorBonuses.get(prefix[0])) {
    if (bonus === undefined) encodedBonus = unsetArmorBonus;
    else if (bonus === "") encodedBonus = blankArmorBonus;
    else encodedBonus = encodeText(bonus).replace(/^!/, "%21");
  }
  const segments = [prefix, encodeText(card.title), subtitle, encodeText(card.content), encodeText(card.footer), encodedBonus];
  while (segments.length > 1 && segments.at(-1) === "") segments.pop();
  return segments.join("/") + "/";
}

export function decodeCardShare(hash: string): Card | undefined {
  const encoded = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!encoded || encoded.length > maxFragmentLength) return;

  try {
    const segments = (encoded.endsWith("/") ? encoded.slice(0, -1) : encoded).split("/");
    if (segments.length > 6 || (segments.length > 1 && segments.at(-1) === "")) return;
    const [prefix, title = "", subtitle = "", content = "", footer = "", bonusSegment] = segments;
    if ([title, subtitle, content, footer, bonusSegment].some((segment) => segment?.includes("~"))) return;
    const options = templateCodecs.get(prefix[0])?.read(prefix.slice(1));
    if (!options) return;
    const templateSubtitle = subtitle.startsWith("+") ? templateSubtitles.get(subtitle.slice(1) || prefix[0]) : undefined;
    let armorBonus = templateArmorBonuses.get(prefix[0]);
    if (bonusSegment === unsetArmorBonus) armorBonus = undefined;
    else if (bonusSegment === blankArmorBonus) armorBonus = "";
    else if (bonusSegment !== undefined) armorBonus = decodeText(bonusSegment);

    return Option.getOrUndefined(
      decodeFields({
        ...options,
        title: decodeText(title),
        subtitle: templateSubtitle ?? decodeText(subtitle),
        content: decodeText(content),
        footer: decodeText(footer),
        ...(armorBonus === undefined ? {} : { armorBonus }),
      }),
    );
  } catch {
    return;
  }
}
