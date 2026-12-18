import { cardSize, typographyValue, usesStackedHeader, type Card } from "../model/card";
import { watermarkSourceHeight, watermarkTop } from "../model/header-watermarks";

export const headerHeight = 208;
export const paperArtworkHeight = cardSize - headerHeight;
export const baseFooterHeight = 130;
export const baseFooterTop = cardSize - baseFooterHeight;
export const footerLineHeight = 43;
export const ribbonWidth = 102;
export const ribbonHeight = 202;
const ribbonStrip = 2011;
const ribbonColumns = 6;
export const armorPortrait = { width: 81, height: 205, left: 84 };
export function ribbonPosition(slot: number) {
  return { x: (slot % ribbonColumns) * ribbonWidth, y: ribbonStrip + Math.floor(slot / ribbonColumns) * ribbonHeight };
}

export const armorShield = { top: watermarkTop.Watcher + watermarkSourceHeight, width: 125, height: 123 };
export const armorBonusGeometry = {
  shieldTop: 264,
  shieldTopWithoutRules: 293,
  locationGap: 9,
  locationLineHeight: 43,
  rulesTopGap: 7,
  rulesFooterGap: 8,
  footerLiftAtBase: 46,
};
// The atlas uses the original 207 px Armor Set header to size its texture strips.
export const armorTexture = { top: armorShield.top + armorShield.height, height: cardSize - 207 };
export const armorWhiteTextureTop = armorTexture.top + armorTexture.height;
export const ribbonLeft = 95;
export const dividerThickness = 2;
export const bodyPadding = 60;
export const bleedMargin = 60;
export const bottomBleedStart = cardSize - bleedMargin;
export const bodyOutlineScale = 0.16;

export function horizontalTextMargin(card: Pick<Card, "layout" | "bleedMargin">) {
  return typographyValue(card, "bleedMargin") + cardGeometry(card.layout).horizontalInset;
}

const referenceGeometry = { headerHeight, bodyVerticalPadding: 12, horizontalInset: 0 };
const recipeGeometry = { headerHeight: 174, bodyVerticalPadding: 3, horizontalInset: 26 };
const armorGeometry = {
  ...referenceGeometry,
  bodyVerticalPadding: 2,
};

export function cardGeometry(layout: Card["layout"]) {
  if (usesStackedHeader(layout)) return recipeGeometry;
  if (layout === "armor-set") return armorGeometry;
  return referenceGeometry;
}
