// The atlas uses 672 × 495 px tiles, read left to right and top to bottom.
export const recipeBackgroundColumns = 6;
export const recipeBackgroundHeight = 495;

interface BackgroundDefinition {
  shareIndex?: number;
  recipeSlot?: number;
  artwork?: { top: number; height: number; center: number };
}

function crest(shareIndex: number, recipeSlot = shareIndex) {
  return { shareIndex, recipeSlot };
}

// Picker order is independent of share codes and atlas positions.
const definitions = {
  Basic: { White: {}, Black: {} },
  "Card textures": {
    Paper: {},
    // The skull's center is 201 px below the top of the disorder artwork.
    Disorder: { artwork: { top: 463, height: 466, center: 201 } },
    Injury: { artwork: { top: 929, height: 465, center: 232.5 } },
    "Armor set": { shareIndex: 41 },
    "Armor set (white)": { shareIndex: 42 },
  },
  Core: {
    "Beacon Shield": crest(0),
    "The Butcher": crest(1),
    "Gold Smoke Knight": crest(2),
    "King's Man": crest(3),
    Phoenix: crest(4),
    "Screaming Antelope": crest(5),
    "The Hand": crest(6),
    "The Watcher": crest(7),
    "White Lion": crest(8),
  },
  EOD1: {
    "Dragon King": crest(9),
    "Dung Beetle Knight": crest(10),
    "Flower Knight": crest(11),
    Gorm: crest(12),
    "Lion God": crest(13),
    "Lion Knight": crest(14),
    "Lonely Tree": crest(15),
    Manhunter: crest(16),
    Slenderman: crest(17),
    Spidicules: crest(18),
    Sunstalker: crest(19),
    "The Tyrant": crest(20),
  },
  EOD2: {
    "Black Knight": crest(21),
    Frogdog: crest(22),
    "Parasite Queen": crest(23),
    Pariah: crest(24),
    "Red Witches": crest(25),
    "Screaming God": crest(26),
  },
  GCE: {
    "Atnas the Child Eater": crest(27),
    "Crimson Crocodile": crest(28),
    "The Gambler": crest(29),
    Godhand: crest(30),
    "The King": crest(31),
    "Seed Pattern": crest(40, 32),
    "Smog Singers": crest(32, 33),
  },
  COD: {
    "Ancient Butcher": crest(33, 34),
    "Dung Beetle Baron": crest(34, 35),
    "Verdant Lord": crest(35, 36),
    "Wise One": crest(36, 37),
  },
  Vignettes: {
    "Infant Sunstalker": crest(37, 38),
    "Killennium Butcher": crest(38, 39),
    "Screaming Nukealope": crest(39, 40),
  },
} satisfies Record<string, Record<string, BackgroundDefinition>>;

type Group = keyof typeof definitions;
type BuiltIn = { [G in Group]: keyof (typeof definitions)[G] }[Group];
export type Background = BuiltIn | "Custom";

const groups = Object.entries(definitions).map(([label, group]) => ({
  label,
  entries: Object.entries(group) as [BuiltIn, BackgroundDefinition][],
}));

export const backgroundByName: ReadonlyMap<Background, BackgroundDefinition> = new Map(groups.flatMap(({ entries }) => entries));
export const backgroundOptionGroups = groups.map(({ label, entries }) => ({
  label,
  options: entries.map(([name]) => name),
}));
export const backgrounds = [...backgroundOptionGroups.flatMap(({ options }) => options), "Custom"] as const;
