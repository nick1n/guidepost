import type { KdIconName } from "#lib/constants.ts";
import { armorBannerLabels } from "./armor-banners";

type RibbonArtwork = number | "portrait" | readonly ["injury", KdIconName] | readonly ["knowledge", string];
type RibbonDefinition = readonly [label: string, shareIndex: number, artwork: RibbonArtwork, quickIndex?: number];

// Share indices and quick indices keep their v1 assignments independently of picker order.
// Main-atlas slots 1 and 2 are empty because those ribbons are drawn separately.
const ribbonDefinitions = {
  Core: {
    Watcher: ["The Watcher", 1, 0, 1],
    PNIX: ["Phoenix", 2, 14, 2],
    SA: ["Screaming Antelope", 3, 16, 3],
    WL: ["White Lion", 4, 23, 4],
  },
  EOD1: {
    DBK: ["Dung Beetle Knight", 5, 5, 5],
    DK: ["Dragon King", 6, 6, 6],
    FK: ["Flower Knight", 7, 7, 7],
    GRM: ["Gorm", 8, 8],
    LG: ["Lion God", 9, 10],
    LK: ["Lion Knight", 10, 11],
    LT: ["Lonely Tree", 11, 12],
    MH: ["Manhunter", 12, 13],
    SM: ["Slenderman", 13, 18],
    SPID: ["Spidicules (green)", 14, 19],
    SPURK: ["Spidicules (orange)", 15, 20],
    SS: ["Sunstalker", 16, 21],
    Tyrant: ["The Tyrant", 17, 22],
    "SM plum": ["Slenderman (plum)", 18, 24],
    "GRM bronze": ["Gorm (bronze)", 19, 25],
    "Tyrant amber": ["The Tyrant (amber)", 20, 26],
  },
  EOD2: {
    "Black Knight": ["Black Knight", 21, 27],
    "Parasite Queen": ["Parasite Queen", 22, 30],
    Pariah: ["Pariah", 23, 31],
    "Red Witches": ["Red Witches", 24, 32],
    "Hollow Heart": ["Red Witches (Hollow Heart)", 25, 33],
    "Screaming God": ["Screaming God", 26, 34],
  },
  GCE: {
    "Crimson Crocodile": ["Crimson Crocodile", 27, 46, 9],
    "Smog Singers": ["Smog Singers", 28, 42, 8],
    "The Gambler": ["The Gambler", 29, 45],
    "The King": ["The King", 30, 28],
  },
  Other: {
    BL: ["Black Lion", 31, 4],
    Homebrew: ["Homebrew", 32, 9],
    RK: ["Rose Knight", 33, 15],
    "Screaming Nukealope": ["Screaming Nukealope", 34, 35],
    SK: ["Storm Knight", 35, 17],
    Strain: ["Strain", 36, 3, 10],
  },
  Wanderers: {
    Luck: ["Luck", 37, 29],
    Aeneas: ["Aeneas", 38, 36],
    "Aeneas (Screaming Antelope)": ["Aeneas (Screaming Antelope)", 39, 37],
    "Candy & Cola": ["Candy & Cola", 40, 38],
    "Death Drifter": ["Death Drifter", 41, 39],
    Goth: ["Goth", 42, 40],
    Preacher: ["Preacher", 43, 41],
  },
  Saviors: {
    "Morgan the Savior": ["Morgan the Savior", 44, 43],
    "Snow the Savior": ["Snow the Savior", 45, 44],
  },
  "Armor sets": {
    "Clothed & Satiated": ["Clothed & Satiated", 59, "portrait"],
  },
  Injuries: {
    "Injury Arms": ["Injury Arms", 46, ["injury", "hit-arms"]],
    "Injury Body": ["Injury Body", 47, ["injury", "hit-body"], 12],
    "Injury Head": ["Injury Head", 48, ["injury", "hit-head"], 11],
    "Injury Legs": ["Injury Legs", 49, ["injury", "hit-legs"]],
    "Injury Waist": ["Injury Waist", 50, ["injury", "hit-waist"]],
  },
  Knowledge: {
    "Knowledge 0": ["Knowledge (0)", 51, ["knowledge", "0"]],
    "Knowledge 1": ["Knowledge (1)", 52, ["knowledge", "1"]],
    "Knowledge 2": ["Knowledge (2)", 53, ["knowledge", "2"]],
    "Knowledge 3": ["Knowledge (3)", 54, ["knowledge", "3"]],
    "Knowledge 4": ["Knowledge (4)", 55, ["knowledge", "4"]],
    "Knowledge 5": ["Knowledge (5)", 56, ["knowledge", "5"]],
    "Knowledge 6": ["Knowledge (6)", 57, ["knowledge", "6"]],
    "Knowledge unranked": ["Knowledge (-)", 58, ["knowledge", "-"]],
  },
} satisfies Record<string, Record<string, RibbonDefinition>>;

type RibbonGroup = keyof typeof ribbonDefinitions;
type StandardRibbon = { [Group in RibbonGroup]: keyof (typeof ribbonDefinitions)[Group] }[RibbonGroup];
export type Ribbon = StandardRibbon | keyof typeof armorBannerLabels | "None";

const groups = Object.entries(ribbonDefinitions).map(([label, definitions]) => ({
  label,
  entries: Object.entries(definitions) as [StandardRibbon, RibbonDefinition][],
}));

const armorOptions = Object.entries(armorBannerLabels) as [keyof typeof armorBannerLabels, string][];
export const ribbonOptionGroups = groups.map(({ label, entries }) => ({
  label,
  options: [
    ...entries.map(([value, [label]]) => ({ value, label })),
    ...(label === "Armor sets" ? armorOptions.map(([value, label]) => ({ value, label })) : []),
  ].sort((a, b) => a.label.localeCompare(b.label, "en")),
}));
export const ribbonOptions = [{ value: "None", label: "None" } as const, ...ribbonOptionGroups.flatMap(({ options }) => options)];

const entries = groups.flatMap(({ entries }) => entries);
export const ribbonArtwork = new Map<Ribbon, RibbonArtwork>(entries.map(([name, [, , artwork]]) => [name, artwork]));
export const ribbonsByShareIndex: Ribbon[] = ["None"];
export const ribbonsByQuickIndex: Ribbon[] = ["None"];
for (const [name, [, shareIndex, , quickIndex]] of entries) {
  ribbonsByShareIndex[shareIndex] = name;
  if (quickIndex !== undefined) ribbonsByQuickIndex[quickIndex] = name;
}
