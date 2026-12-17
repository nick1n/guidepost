import type { KdIconName } from "#lib/constants.ts";

type ArmorBanner = readonly ["armor", number];
type RibbonArtwork = number | "portrait" | ArmorBanner | readonly ["injury", KdIconName] | readonly ["knowledge", string];
interface RibbonDefinition {
  shareIndex: number;
  artwork: RibbonArtwork;
}

// Armor banners use their slot in the separate atlas as the share index.
function armorBanner(slot: number): RibbonDefinition {
  return { shareIndex: slot, artwork: ["armor", slot] };
}

export function isArmorBanner(artwork: RibbonArtwork | undefined): artwork is ArmorBanner {
  return typeof artwork === "object" && artwork[0] === "armor";
}

// Share indices are independent of picker order.
// Main-atlas slots 1 and 2 are empty because those ribbons are drawn separately.
const ribbonDefinitions = {
  Core: {
    "The Watcher": { shareIndex: 1, artwork: 0 },
    Phoenix: { shareIndex: 2, artwork: 14 },
    "Screaming Antelope": { shareIndex: 3, artwork: 16 },
    "White Lion": { shareIndex: 4, artwork: 23 },
  },
  EOD1: {
    "Dung Beetle Knight": { shareIndex: 5, artwork: 5 },
    "Dragon King": { shareIndex: 6, artwork: 6 },
    "Flower Knight": { shareIndex: 7, artwork: 7 },
    Gorm: { shareIndex: 8, artwork: 8 },
    "Lion God": { shareIndex: 9, artwork: 10 },
    "Lion Knight": { shareIndex: 10, artwork: 11 },
    "Lonely Tree": { shareIndex: 11, artwork: 12 },
    Manhunter: { shareIndex: 12, artwork: 13 },
    Slenderman: { shareIndex: 13, artwork: 18 },
    "Spidicules (green)": { shareIndex: 14, artwork: 19 },
    "Spidicules (orange)": { shareIndex: 15, artwork: 20 },
    Sunstalker: { shareIndex: 16, artwork: 21 },
    "The Tyrant": { shareIndex: 17, artwork: 22 },
    "Slenderman (plum)": { shareIndex: 18, artwork: 24 },
    "Gorm (bronze)": { shareIndex: 19, artwork: 25 },
    "The Tyrant (amber)": { shareIndex: 20, artwork: 26 },
  },
  EOD2: {
    "Black Knight": { shareIndex: 21, artwork: 27 },
    "Parasite Queen": { shareIndex: 22, artwork: 30 },
    Pariah: { shareIndex: 23, artwork: 31 },
    "Red Witches": { shareIndex: 24, artwork: 32 },
    "Red Witches (Hollow Heart)": { shareIndex: 25, artwork: 33 },
    "Screaming God": { shareIndex: 26, artwork: 34 },
  },
  GCE: {
    "Crimson Crocodile": { shareIndex: 27, artwork: 46 },
    "Smog Singers": { shareIndex: 28, artwork: 42 },
    "The Gambler": { shareIndex: 29, artwork: 45 },
    "The King": { shareIndex: 30, artwork: 28 },
  },
  Other: {
    "Black Lion": { shareIndex: 31, artwork: 4 },
    Homebrew: { shareIndex: 32, artwork: 9 },
    "Rose Knight": { shareIndex: 33, artwork: 15 },
    "Screaming Nukealope": { shareIndex: 34, artwork: 35 },
    "Storm Knight": { shareIndex: 35, artwork: 17 },
    Strain: { shareIndex: 36, artwork: 3 },
  },
  Wanderers: {
    Luck: { shareIndex: 37, artwork: 29 },
    Aeneas: { shareIndex: 38, artwork: 36 },
    "Aeneas (Screaming Antelope)": { shareIndex: 39, artwork: 37 },
    "Candy & Cola": { shareIndex: 40, artwork: 38 },
    "Death Drifter": { shareIndex: 41, artwork: 39 },
    Goth: { shareIndex: 42, artwork: 40 },
    Preacher: { shareIndex: 43, artwork: 41 },
  },
  Saviors: {
    "Morgan the Savior": { shareIndex: 44, artwork: 43 },
    "Snow the Savior": { shareIndex: 45, artwork: 44 },
  },
  "Armor sets": {
    // Retired slots 3 through 6 and 36 remain unused.
    "Black Lion Armor (female)": armorBanner(0),
    "Black Lion Armor (male)": armorBanner(1),
    "Brawler Armor": armorBanner(2),
    "Cycloid Armor (female)": armorBanner(7),
    "Cycloid Armor (male)": armorBanner(8),
    "Dancer Armor": armorBanner(9),
    "Dragon Armor (female)": armorBanner(10),
    "Dragon Armor (male)": armorBanner(11),
    "Fur Armor (female)": armorBanner(12),
    "Fur Armor (male)": armorBanner(13),
    "Gardener Armor (female)": armorBanner(14),
    "Gardener Armor (male)": armorBanner(15),
    "Gorment Armor (female)": armorBanner(16),
    "Gorment Armor (male)": armorBanner(17),
    "Green Armor (female)": armorBanner(18),
    "Green Armor (male)": armorBanner(19),
    "Lantern Armor (female)": armorBanner(20),
    "Lantern Armor (male)": armorBanner(21),
    "Leather Armor (female)": armorBanner(22),
    "Leather Armor (male)": armorBanner(23),
    "Lion Tamer Armor": armorBanner(24),
    "Phoenix Armor (female)": armorBanner(25),
    "Phoenix Armor (male)": armorBanner(26),
    "Vagabond Armor": armorBanner(27),
    "Rawhide Armor (female)": armorBanner(28),
    "Rawhide Armor (male)": armorBanner(29),
    "Screaming Armor (female)": armorBanner(30),
    "Screaming Armor (male)": armorBanner(31),
    "Silk Armor (female)": armorBanner(32),
    "Warlord Armor": armorBanner(33),
    "White Lion Armor (female)": armorBanner(34),
    "White Lion Armor (male)": armorBanner(35),
    "Rolling Armor": armorBanner(37),
    "Silk Armor (male)": armorBanner(38),
    "Clothed & Satiated": { shareIndex: 59, artwork: "portrait" },
  },
  Injuries: {
    "Injury Arms": { shareIndex: 46, artwork: ["injury", "hit-arms"] },
    "Injury Body": { shareIndex: 47, artwork: ["injury", "hit-body"] },
    "Injury Head": { shareIndex: 48, artwork: ["injury", "hit-head"] },
    "Injury Legs": { shareIndex: 49, artwork: ["injury", "hit-legs"] },
    "Injury Waist": { shareIndex: 50, artwork: ["injury", "hit-waist"] },
  },
  Knowledge: {
    "Knowledge (0)": { shareIndex: 51, artwork: ["knowledge", "0"] },
    "Knowledge (1)": { shareIndex: 52, artwork: ["knowledge", "1"] },
    "Knowledge (2)": { shareIndex: 53, artwork: ["knowledge", "2"] },
    "Knowledge (3)": { shareIndex: 54, artwork: ["knowledge", "3"] },
    "Knowledge (4)": { shareIndex: 55, artwork: ["knowledge", "4"] },
    "Knowledge (5)": { shareIndex: 56, artwork: ["knowledge", "5"] },
    "Knowledge (6)": { shareIndex: 57, artwork: ["knowledge", "6"] },
    "Knowledge (-)": { shareIndex: 58, artwork: ["knowledge", "-"] },
  },
} satisfies Record<string, Record<string, RibbonDefinition>>;

type RibbonGroup = keyof typeof ribbonDefinitions;
type RibbonName = { [Group in RibbonGroup]: keyof (typeof ribbonDefinitions)[Group] }[RibbonGroup];
export type Ribbon = RibbonName | "None";

const groups = Object.entries(ribbonDefinitions).map(([label, definitions]) => ({
  label,
  entries: Object.entries(definitions) as [RibbonName, RibbonDefinition][],
}));

export const ribbons: ReadonlyMap<Ribbon, RibbonDefinition> = new Map(groups.flatMap(({ entries }) => entries));
export const ribbonOptionGroups = groups.map(({ label, entries }) => ({
  label,
  options: entries.map(([name]) => name).sort((a, b) => a.localeCompare(b, "en")),
}));
export const ribbonOptions = ["None", ...ribbonOptionGroups.flatMap(({ options }) => options)] as const;
