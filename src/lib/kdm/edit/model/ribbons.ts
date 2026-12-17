import type { KdIconName } from "#lib/constants.ts";

type ArmorBanner = readonly ["armor", number];
type RibbonArtwork = number | "portrait" | ArmorBanner | readonly ["injury", KdIconName] | readonly ["knowledge", string];

export function isArmorBanner(artwork: RibbonArtwork | undefined): artwork is ArmorBanner {
  return typeof artwork === "object" && artwork[0] === "armor";
}

const mainGroups = [
  { label: "Core", options: ["Phoenix", "Screaming Antelope", "The Watcher", "White Lion"] },
  {
    label: "EOD1",
    options: [
      "Dragon King",
      "Dung Beetle Knight",
      "Flower Knight",
      "Gorm",
      "Gorm (bronze)",
      "Lion God",
      "Lion Knight",
      "Lonely Tree",
      "Manhunter",
      "Slenderman",
      "Slenderman (plum)",
      "Spidicules (green)",
      "Spidicules (orange)",
      "Sunstalker",
      "The Tyrant",
      "The Tyrant (amber)",
    ],
  },
  { label: "GCE", options: ["Crimson Crocodile", "Smog Singers", "The Gambler", "The King"] },
  { label: "EOD2", options: ["Black Knight", "Parasite Queen", "Pariah", "Red Witches", "Red Witches (Hollow Heart)", "Screaming God"] },
  { label: "Saviors", options: ["Morgan the Savior", "Snow the Savior"] },
  { label: "Wanderers", options: ["Aeneas", "Aeneas (Screaming Antelope)", "Candy & Cola", "Death Drifter", "Goth", "Luck", "Preacher"] },
  { label: "Other", options: ["Black Lion", "Homebrew", "Rose Knight", "Screaming Nukealope", "Storm Knight", "Strain"] },
] as const;

// Definition order matches the artwork sheets and assigns share codes.
const atlasNames = mainGroups.flatMap(({ options }) => options);
export const portraitSlot = atlasNames.length;

function armorPair<const Name extends string>(name: Name) {
  return [`${name} Armor (female)`, `${name} Armor (male)`] as const;
}

const portrait = "Clothed & Satiated";
const armorSets = [
  ...armorPair("Black Lion"),
  "Brawler Armor",
  portrait,
  ...armorPair("Cycloid"),
  "Dancer Armor",
  ...armorPair("Dragon"),
  ...armorPair("Fur"),
  ...armorPair("Gardener"),
  ...armorPair("Gorment"),
  ...armorPair("Green"),
  ...armorPair("Lantern"),
  ...armorPair("Leather"),
  "Lion Tamer Armor",
  ...armorPair("Phoenix"),
  ...armorPair("Rawhide"),
  "Rolling Armor",
  ...armorPair("Screaming"),
  ...armorPair("Silk"),
  "Vagabond Armor",
  "Warlord Armor",
  ...armorPair("White Lion"),
] as const;
// The portrait is on the main sheet.
export const armorBanners = armorSets.filter((name) => name !== portrait);

const injuries = {
  "Injury Arms": "hit-arms",
  "Injury Body": "hit-body",
  "Injury Head": "hit-head",
  "Injury Legs": "hit-legs",
  "Injury Waist": "hit-waist",
} as const satisfies Record<string, KdIconName>;
const injuryNames = Object.keys(injuries) as (keyof typeof injuries)[];
const ranks = ["-", "0", "1", "2", "3", "4", "5", "6"] as const;
const knowledge = ranks.map((rank) => `Knowledge (${rank})` as const);

// Drawn ribbons follow the main sheet in share links.
export const mainRibbons = [...atlasNames, portrait, ...injuryNames, ...knowledge] as const;
export type Ribbon = (typeof mainRibbons)[number] | (typeof armorBanners)[number] | "None";

const artwork = new Map<Ribbon, RibbonArtwork>();
atlasNames.forEach((name, slot) => artwork.set(name, slot));
armorBanners.forEach((name, slot) => artwork.set(name, ["armor", slot]));
artwork.set(portrait, "portrait");
for (const name of injuryNames) artwork.set(name, ["injury", injuries[name]]);
knowledge.forEach((name, index) => artwork.set(name, ["knowledge", ranks[index]]));
export const ribbons: ReadonlyMap<Ribbon, RibbonArtwork> = artwork;

export const ribbonOptionGroups = [
  ...mainGroups,
  { label: "Armor sets", options: armorSets },
  { label: "Injuries", options: injuryNames },
  { label: "Knowledge", options: knowledge },
] as const;
export const ribbonOptions = ["None", ...ribbonOptionGroups.flatMap(({ options }) => options)] as const;
