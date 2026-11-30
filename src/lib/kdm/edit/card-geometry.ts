import { cardSize, type Card } from "./card-model";

export const headerHeight = 209;
export const paperArtworkHeight = cardSize - headerHeight;
export const baseFooterHeight = 130;
export const baseFooterTop = cardSize - baseFooterHeight;
export const footerLineHeight = 43;
export const ribbonWidth = 102;
export const ribbonHeight = 202;
export const ribbonStrip = 2011;
export const strainWatermark = ribbonStrip + 8 * ribbonHeight;
export const ribbonLeft = 95;
export const dividerMargin = 72;
export const dividerThickness = 2;
export const bodyPadding = 60;
export const bodyOutlineScale = 0.16;

const referenceGeometry = { headerHeight, leftTextMargin: 68, bodyVerticalPadding: 12, bodyBottomWithoutFooter: baseFooterTop };
const recipeGeometry = { headerHeight: 177, leftTextMargin: 90, bodyVerticalPadding: 3, bodyBottomWithoutFooter: cardSize };

export function cardGeometry(layout: Card["layout"]) {
  return layout === "crafting-recipe" ? recipeGeometry : referenceGeometry;
}
