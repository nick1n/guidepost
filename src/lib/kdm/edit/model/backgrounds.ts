// Recipe groups follow the atlas from left to right, top to bottom.
// Their combined order also assigns share codes.
export const recipeBackgroundColumns = 6;
export const recipeBackgroundHeight = 495;
const recipeGroups = {
  Core: [
    "Beacon Shield",
    "The Butcher",
    "Gold Smoke Knight",
    "King's Man",
    "Phoenix",
    "Screaming Antelope",
    "The Hand",
    "The Watcher",
    "White Lion",
  ],
  EOD1: [
    "Dragon King",
    "Dung Beetle Knight",
    "Flower Knight",
    "Gorm",
    "Lion God",
    "Lion Knight",
    "Lonely Tree",
    "Manhunter",
    "Slenderman",
    "Spidicules",
    "Sunstalker",
    "The Tyrant",
  ],
  GCE: ["Atnas the Child Eater", "Crimson Crocodile", "The Gambler", "Godhand", "The King", "Seed Pattern", "Smog Singers"],
  EOD2: ["Black Knight", "Frogdog", "Parasite Queen", "Pariah", "Red Witches", "Screaming God"],
  COD: ["Ancient Butcher", "Dung Beetle Baron", "Verdant Lord", "Wise One"],
  Vignettes: ["Infant Sunstalker", "Killennium Butcher", "Screaming Nukealope"],
} as const;

export const recipeBackgrounds = Object.values(recipeGroups).flat();
export const armorBackgrounds = ["Armor set", "Armor set (white)"] as const;
export const backgroundOptionGroups = [
  { label: "Basic", options: ["White", "Black"] },
  { label: "Card textures", options: ["Paper", "Innovation", "Disorder", "Injury", ...armorBackgrounds] },
  ...Object.entries(recipeGroups).map(([label, options]) => ({ label, options })),
] as const;
export const backgrounds = [...backgroundOptionGroups.flatMap(({ options }) => options), "Custom"] as const;
export type Background = (typeof backgrounds)[number];

export const recipeIndex: ReadonlyMap<Background, number> = new Map(recipeBackgrounds.map((name, index) => [name, index]));

export const backgroundArtworkHeight = 466;
export const backgroundArtwork: Partial<Record<Background, { top: number; center: number }>> = {
  // The skull's center is 201 px below the top of the disorder artwork.
  Disorder: { top: 463, center: 201 },
  Injury: { top: 928, center: backgroundArtworkHeight / 2 },
};
