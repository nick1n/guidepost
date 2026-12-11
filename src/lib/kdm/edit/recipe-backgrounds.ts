// The atlas uses 672 × 495 px tiles in group order, read left to right and top to bottom.
export const recipeBackgroundColumns = 6;
export const recipeBackgroundHeight = 495;
export const recipeArtworkPath = "kdm/edit/recipe-crests.png";

const crestLabelsByGroup = {
  Core: {
    "beacon-shield": "Beacon Shield",
    butcher: "The Butcher",
    "gold-smoke-knight": "Gold Smoke Knight",
    "kings-man": "King's Man",
    phoenix: "Phoenix",
    "screaming-antelope": "Screaming Antelope",
    "the-hand": "The Hand",
    watcher: "The Watcher",
    "white-lion": "White Lion",
  },
  EOD1: {
    "dragon-king": "Dragon King",
    "dung-beetle-knight": "Dung Beetle Knight",
    "flower-knight": "Flower Knight",
    gorm: "Gorm",
    "lion-god": "Lion God",
    "lion-knight": "Lion Knight",
    "lonely-tree": "Lonely Tree",
    manhunter: "Manhunter",
    slenderman: "Slenderman",
    spidicules: "Spidicules",
    sunstalker: "Sunstalker",
    "the-tyrant": "The Tyrant",
  },
  EOD2: {
    "black-knight": "Black Knight",
    frogdog: "Frogdog",
    "parasite-queen": "Parasite Queen",
    pariah: "Pariah",
    "red-witches": "Red Witches",
    "screaming-god": "Screaming God",
  },
  GCE: {
    "atnas-the-child-eater": "Atnas the Child Eater",
    "crimson-crocodile": "Crimson Crocodile",
    gambler: "The Gambler",
    godhand: "Godhand",
    king: "The King",
    "seed-pattern": "Seed Pattern",
    "smog-singers": "Smog Singers",
  },
  COD: {
    "ancient-butcher": "Ancient Butcher",
    "dung-beetle-baron": "Dung Beetle Baron",
    "verdant-lord": "Verdant Lord",
    "wise-one": "Wise One",
  },
  Vignettes: {
    "infant-sunstalker": "Infant Sunstalker",
    "killennium-butcher": "Killennium Butcher",
    "screaming-nukealope": "Screaming Nukealope",
  },
};

type CrestLabels = typeof crestLabelsByGroup;
type CrestGroup = keyof CrestLabels;
type Crest = { [Group in CrestGroup]: keyof CrestLabels[Group] }[CrestGroup];

export const recipeBackgroundOptionGroups = Object.entries(crestLabelsByGroup).map(([label, crests]) => ({
  label,
  options: (Object.entries(crests) as [Crest, string][]).map(([value, label]) => ({ value, label })),
}));

const crests = recipeBackgroundOptionGroups.flatMap(({ options }) => options);
const slots = new Map<string, number>(crests.map(({ value }, slot) => [value, slot]));

export function recipeBackgroundSlot(background: string) {
  return slots.get(background);
}
