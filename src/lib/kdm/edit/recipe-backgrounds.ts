// The atlas uses 672 × 495 px tiles, read left to right and top to bottom.
export const recipeBackgroundColumns = 6;
export const recipeBackgroundHeight = 495;

type CrestDefinition = readonly [label: string, shareIndex: number, atlasSlot?: number];

// Share indices are permanent. Indices 41 and 42 belong to the Armor Set textures.
// When the atlas slot differs from the share index, list it explicitly.
const crestDefinitions = {
  Core: {
    "beacon-shield": ["Beacon Shield", 0],
    butcher: ["The Butcher", 1],
    "gold-smoke-knight": ["Gold Smoke Knight", 2],
    "kings-man": ["King's Man", 3],
    phoenix: ["Phoenix", 4],
    "screaming-antelope": ["Screaming Antelope", 5],
    "the-hand": ["The Hand", 6],
    watcher: ["The Watcher", 7],
    "white-lion": ["White Lion", 8],
  },
  EOD1: {
    "dragon-king": ["Dragon King", 9],
    "dung-beetle-knight": ["Dung Beetle Knight", 10],
    "flower-knight": ["Flower Knight", 11],
    gorm: ["Gorm", 12],
    "lion-god": ["Lion God", 13],
    "lion-knight": ["Lion Knight", 14],
    "lonely-tree": ["Lonely Tree", 15],
    manhunter: ["Manhunter", 16],
    slenderman: ["Slenderman", 17],
    spidicules: ["Spidicules", 18],
    sunstalker: ["Sunstalker", 19],
    "the-tyrant": ["The Tyrant", 20],
  },
  EOD2: {
    "black-knight": ["Black Knight", 21],
    frogdog: ["Frogdog", 22],
    "parasite-queen": ["Parasite Queen", 23],
    pariah: ["Pariah", 24],
    "red-witches": ["Red Witches", 25],
    "screaming-god": ["Screaming God", 26],
  },
  GCE: {
    "atnas-the-child-eater": ["Atnas the Child Eater", 27],
    "crimson-crocodile": ["Crimson Crocodile", 28],
    gambler: ["The Gambler", 29],
    godhand: ["Godhand", 30],
    king: ["The King", 31],
    "seed-pattern": ["Seed Pattern", 40, 32],
    "smog-singers": ["Smog Singers", 32, 33],
  },
  COD: {
    "ancient-butcher": ["Ancient Butcher", 33, 34],
    "dung-beetle-baron": ["Dung Beetle Baron", 34, 35],
    "verdant-lord": ["Verdant Lord", 35, 36],
    "wise-one": ["Wise One", 36, 37],
  },
  Vignettes: {
    "infant-sunstalker": ["Infant Sunstalker", 37, 38],
    "killennium-butcher": ["Killennium Butcher", 38, 39],
    "screaming-nukealope": ["Screaming Nukealope", 39, 40],
  },
} satisfies Record<string, Record<string, CrestDefinition>>;

type CrestGroup = keyof typeof crestDefinitions;
type Crest = { [Group in CrestGroup]: keyof (typeof crestDefinitions)[Group] }[CrestGroup];

const crestGroups = Object.entries(crestDefinitions).map(([label, crests]) => ({
  label,
  options: (Object.entries(crests) as [Crest, CrestDefinition][]).map(([value, [label, shareIndex, atlasSlot = shareIndex]]) => ({
    value,
    label,
    shareIndex,
    atlasSlot,
  })),
}));

export const recipeBackgroundOptionGroups = crestGroups.map(({ label, options }) => ({
  label,
  options: options.map(({ value, label }) => ({ value, label })),
}));

const crests = crestGroups.flatMap(({ options }) => options);
const slots = new Map<string, number>(crests.map(({ value, atlasSlot }) => [value, atlasSlot]));
export const recipeBackgroundShareEntries = crests.map(({ value, shareIndex }) => [shareIndex, value] as const);

export function recipeBackgroundSlot(background: string) {
  return slots.get(background);
}
