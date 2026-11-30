// The artwork grid uses four columns of 672 × 495 px tiles, one per distinct illustration.
export const recipeBackgroundColumns = 4;
export const recipeBackgroundHeight = 495;
export const recipeArtworkPath = "kdm/edit/recipe-backgrounds.png";
const recipeBackgroundSlots = {
  Bloodcrafter: 1,
  Bronzesmith: 2,
  Catarium: 3,
  "Dark Catarium": 6,
  "Dragon Armory": 7,
  Gormery: 5,
  "Light Forging": 8,
  Plumery: 9,
  "Regal Armor": 10,
  Settlement: 0,
  "Silk Mill": 11,
  "Skyreef Sanctuary": 12,
  "Stone Circle": 4,
  "Wet Resin Crafter": 13,
} as const;

export const recipeBackgrounds = Object.keys(recipeBackgroundSlots) as (keyof typeof recipeBackgroundSlots)[];

const backgroundSlots: Readonly<Partial<Record<string, number>>> = recipeBackgroundSlots;
export function recipeBackgroundSlot(background: string) {
  return Object.hasOwn(backgroundSlots, background) ? backgroundSlots[background] : undefined;
}
