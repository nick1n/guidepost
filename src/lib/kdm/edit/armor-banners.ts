export const armorBannerColumns = 8;

// These atlas slots also define permanent v1 share codes.
// Leave retired slots 3-6 and 36 empty so their codes stay invalid.
const banners = [
  [0, "Black Lion Armor (female)"],
  [1, "Black Lion Armor (male)"],
  [2, "Brawler Armor"],
  [7, "Cycloid Armor (female)"],
  [8, "Cycloid Armor (male)"],
  [9, "Dancer Armor"],
  [10, "Dragon Armor (female)"],
  [11, "Dragon Armor (male)"],
  [12, "Fur Armor (female)"],
  [13, "Fur Armor (male)"],
  [14, "Gardener Armor (female)"],
  [15, "Gardener Armor (male)"],
  [16, "Gorment Armor (female)"],
  [17, "Gorment Armor (male)"],
  [18, "Green Armor (female)"],
  [19, "Green Armor (male)"],
  [20, "Lantern Armor (female)"],
  [21, "Lantern Armor (male)"],
  [22, "Leather Armor (female)"],
  [23, "Leather Armor (male)"],
  [24, "Lion Tamer Armor"],
  [25, "Phoenix Armor (female)"],
  [26, "Phoenix Armor (male)"],
  [27, "Vagabond Armor"],
  [28, "Rawhide Armor (female)"],
  [29, "Rawhide Armor (male)"],
  [30, "Screaming Armor (female)"],
  [31, "Screaming Armor (male)"],
  [32, "Silk Armor (female)"],
  [33, "Warlord Armor"],
  [34, "White Lion Armor (female)"],
  [35, "White Lion Armor (male)"],
  [37, "Rolling Armor"],
  [38, "Silk Armor (male)"],
] as const;

type ArmorBanner = (typeof banners)[number][1];
export const armorBannerLabels = Object.fromEntries(banners.map(([, name]) => [name, name])) as Record<ArmorBanner, ArmorBanner>;
const slotsByName = new Map<string, number>(banners.map(([slot, name]) => [name, slot]));
export const armorBannerNames: ReadonlyMap<number, ArmorBanner> = new Map(banners);

export function armorBannerSlot(name: string) {
  return slotsByName.get(name);
}
