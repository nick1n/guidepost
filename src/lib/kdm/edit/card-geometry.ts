import { cardSize, type Card } from "./card-model";
import { headerWatermarkDefinitions } from "./header-watermarks";

export const headerHeight = 209;
export const armorHeaderHeight = 207;
export const paperArtworkHeight = cardSize - headerHeight;
export const baseFooterHeight = 130;
export const baseFooterTop = cardSize - baseFooterHeight;
export const footerLineHeight = 43;
export const ribbonWidth = 102;
export const ribbonHeight = 202;
export const ribbonStrip = 2011;
export const armorPortrait = { width: 81, height: 205, left: 84 };
export const clothedSatiatedPortrait = { x: 5 * ribbonWidth, y: ribbonStrip + 7 * ribbonHeight };
const watcherWatermark = headerWatermarkDefinitions.Watcher;
export const armorShield = { top: watcherWatermark.top + watcherWatermark.height, width: 125, height: 123 };
export const armorBonusGeometry = {
  shieldTop: 264,
  shieldTopWithoutRules: 293,
  locationGap: 9,
  locationLineHeight: 43,
  rulesTopGap: 7,
  rulesFooterGap: 8,
  footerLiftAtBase: 46,
};
export const armorTexture = { top: armorShield.top + armorShield.height, height: cardSize - armorHeaderHeight };
export const armorWhiteTextureTop = armorTexture.top + armorTexture.height;
export const ribbonLeft = 95;
export const dividerMargin = 72;
export const dividerThickness = 2;
export const bodyPadding = 60;
export const bleedMargin = 60;
export const bottomBleedStart = cardSize - bleedMargin;
export const bodyOutlineScale = 0.16;

const referenceGeometry = { headerHeight, leftTextMargin: 68, bodyVerticalPadding: 12 };
const recipeGeometry = { headerHeight: 177, leftTextMargin: 90, bodyVerticalPadding: 3 };
const armorGeometry = {
  ...referenceGeometry,
  headerHeight: armorHeaderHeight,
  bodyVerticalPadding: 2,
};

export function cardGeometry(layout: Card["layout"]) {
  if (layout === "crafting-recipe") return recipeGeometry;
  if (layout === "armor-set") return armorGeometry;
  return referenceGeometry;
}
