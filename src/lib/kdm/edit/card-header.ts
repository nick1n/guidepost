import { KD_ICONS, type KdIconName } from "#lib/constants.ts";
import { parseInline } from "#lib/inline-markdown.ts";
import { armorBannerColumns, armorBannerSlot } from "./armor-banners";
import type { CardArtwork } from "./card-assets";
import { cardHeaderBorder, cardSize, type Card, type Ribbon } from "./card-model";
import {
  armorPortrait,
  bodyPadding,
  cardGeometry,
  clothedSatiatedPortrait,
  headerHeight,
  ribbonHeight,
  ribbonLeft,
  ribbonStrip,
  ribbonWidth,
  strainWatermark,
  watcherWatermark,
} from "./card-geometry";
import { drawInlineIconLabel, formatInlineRun, headingFont, setFont, withTypographicQuotes, type Run } from "./body-layout";

const injuryIcons: Partial<Record<Ribbon, KdIconName>> = {
  "Injury Head": "hit-head",
  "Injury Body": "hit-body",
  "Injury Arms": "hit-arms",
  "Injury Legs": "hit-legs",
  "Injury Waist": "hit-waist",
};
// Slots 1 and 2 are empty because those ribbons are drawn separately.
const rasterRibbonSlots: Partial<Record<Ribbon, number>> = {
  Watcher: 0,
  Strain: 3,
  BL: 4,
  DBK: 5,
  DK: 6,
  FK: 7,
  GRM: 8,
  Homebrew: 9,
  LG: 10,
  LK: 11,
  LT: 12,
  MH: 13,
  PNIX: 14,
  RK: 15,
  SA: 16,
  SK: 17,
  SM: 18,
  SPID: 19,
  SPURK: 20,
  SS: 21,
  Tyrant: 22,
  WL: 23,
  "SM plum": 24,
  "GRM bronze": 25,
  "Tyrant amber": 26,
  "Black Knight": 27,
  "The King": 28,
  Luck: 29,
  "Parasite Queen": 30,
  Pariah: 31,
  "Red Witches": 32,
  "Hollow Heart": 33,
  "Screaming God": 34,
  "Screaming Nukealope": 35,
  Aeneas: 36,
  "Aeneas (Screaming Antelope)": 37,
  "Candy & Cola": 38,
  "Death Drifter": 39,
  Goth: 40,
  Preacher: 41,
  "Smog Singers": 42,
  "Morgan the Savior": 43,
  "Snow the Savior": 44,
  "The Gambler": 45,
  "Crimson Crocodile": 46,
};
const recipeSubtitleTop = 127;
const headerBorderHeight = 4;
const headerWatermarkOpacity = 26 / 255;
const headerWatermarkArtwork = {
  "Fighting art": { top: 1394, height: 205 },
  Ability: { top: 1603, height: 203 },
  Impairment: { top: 1808, height: 203 },
  Strain: { top: strainWatermark, height: 206 },
  Watcher: watcherWatermark,
} satisfies Record<Card["headerWatermarks"][number], { top: number; height: number }>;

function drawPointedRibbon(ctx: CanvasRenderingContext2D, color: string) {
  const ribbon = new Path2D("M107 -1H162V170L134.5 197L107 170Z");
  ctx.fillStyle = color;
  ctx.fill(ribbon);
  ctx.strokeStyle = "#a9b7bb";
  ctx.lineWidth = 1.5;
  ctx.stroke(ribbon);
}

function fillGlyphInterior({ data, width, height }: ImageData) {
  // Trace the exterior up to the glyph's half-opacity contour, preserving the outer antialiasing.
  const exterior = new Uint8Array(width * height);
  const pending = [0];
  exterior[0] = 1;
  const visit = (pixel: number) => {
    if (exterior[pixel]) return;
    exterior[pixel] = 1;
    if (data[pixel * 4 + 3] < 128) pending.push(pixel);
  };
  while (pending.length) {
    const pixel = pending.pop()!;
    const x = pixel % width;
    if (x > 0) visit(pixel - 1);
    if (x < width - 1) visit(pixel + 1);
    if (pixel >= width) visit(pixel - width);
    if (pixel < exterior.length - width) visit(pixel + width);
  }

  // Composite the white foreground over black only in the enclosed areas.
  for (let pixel = 0; pixel < exterior.length; pixel++) {
    if (exterior[pixel]) continue;
    const offset = pixel * 4;
    const alpha = data[offset + 3];
    data[offset] = alpha;
    data[offset + 1] = alpha;
    data[offset + 2] = alpha;
    data[offset + 3] = 255;
  }
}

type RibbonGlyphLayer = { canvas: HTMLCanvasElement; left: number; top: number };
const backedRibbonGlyphs = new WeakMap<CanvasRenderingContext2D, Map<string, RibbonGlyphLayer>>();

function drawRibbonGlyph(ctx: CanvasRenderingContext2D, glyph: string, backing?: "black") {
  const layers = backing ? backedRibbonGlyphs.get(ctx) : undefined;
  const cached = layers?.get(glyph);
  if (cached) {
    ctx.drawImage(cached.canvas, cached.left, cached.top);
    return;
  }

  ctx.letterSpacing = "0px";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const {
    actualBoundingBoxAscent: ascent,
    actualBoundingBoxDescent: descent,
    actualBoundingBoxLeft,
    actualBoundingBoxRight,
  } = ctx.measureText(glyph);
  const x = 134.5;
  const y = 132 + (ascent - descent) / 2;
  if (!backing) {
    ctx.fillText(glyph, x, y);
    return;
  }

  const left = Math.floor(x - actualBoundingBoxLeft) - 2;
  const top = Math.floor(y - ascent) - 2;
  const canvas = ctx.canvas.ownerDocument.createElement("canvas");
  canvas.width = Math.ceil(x + actualBoundingBoxRight) + 2 - left;
  canvas.height = Math.ceil(y + descent) + 2 - top;
  const layer = canvas.getContext("2d");
  if (!layer) {
    ctx.fillText(glyph, x, y);
    return;
  }

  layer.font = ctx.font;
  layer.textAlign = ctx.textAlign;
  layer.textBaseline = ctx.textBaseline;
  layer.fillStyle = "#fff";
  layer.fillText(glyph, x - left, y - top);
  const pixels = layer.getImageData(0, 0, canvas.width, canvas.height);
  fillGlyphInterior(pixels);
  layer.putImageData(pixels, 0, 0);
  const backedGlyph = { canvas, left, top };
  if (layers) layers.set(glyph, backedGlyph);
  else backedRibbonGlyphs.set(ctx, new Map([[glyph, backedGlyph]]));
  ctx.drawImage(canvas, left, top);
}

function drawKnowledgeRibbon(ctx: CanvasRenderingContext2D, rank: string) {
  ctx.save();
  drawPointedRibbon(ctx, "#283c43");
  ctx.fillStyle = "#fff";
  ctx.fill(new Path2D("M123.5 113H145.5L156.5 132L145.5 151H123.5L112.5 132Z"));
  ctx.fillStyle = "#141a1d";
  ctx.font = "bold 25px Arial, sans-serif";
  drawRibbonGlyph(ctx, rank === "unranked" ? "-" : rank);
  ctx.restore();
}

function drawInjuryRibbon(ctx: CanvasRenderingContext2D, icon: KdIconName) {
  ctx.save();
  drawPointedRibbon(ctx, "#641c1e");
  ctx.font = '40px "KD Icons"';
  ctx.fillStyle = "#fff";
  drawRibbonGlyph(ctx, KD_ICONS[icon], "black");
  ctx.restore();
}

const titleOutline = { stroke: "rgba(0, 0, 0, 0.72)", width: 1.6, shadow: "rgba(0, 0, 0, 0.85)", blur: 4.1, offset: 1 };
const subtitleOutline = { stroke: "rgba(0, 0, 0, 0.71)", width: 1.5, shadow: "rgba(0, 0, 0, 0.6)", blur: 2, offset: 0.7 };

type HeaderTextRun = Run & { width: number; badge?: { radius: number; xOffset: number; yOffset: number; centerY: number } };
type HeaderTextLine = {
  runs: HeaderTextRun[];
  width: number;
  x: number;
  y: number;
  maxWidth: number;
  align: CanvasTextAlign;
  overflow: boolean;
};

function measureBadge(ctx: CanvasRenderingContext2D, run: Run, radius: number, centerY: number): HeaderTextRun {
  setFont(ctx, run);
  const metrics = ctx.measureText(run.text);
  return {
    ...run,
    width: radius * 2,
    badge: {
      radius,
      xOffset: radius - (metrics.actualBoundingBoxRight - metrics.actualBoundingBoxLeft) / 2,
      yOffset: (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2,
      centerY,
    },
  };
}

export function layoutHeader(ctx: CanvasRenderingContext2D, card: Card) {
  const geometry = cardGeometry(card.layout);
  const { leftTextMargin } = geometry;
  const hasRibbon = card.ribbon !== "None";
  const centered = !hasRibbon && card.alignment !== "left";
  const x = centered ? cardSize / 2 : hasRibbon ? 181 : leftTextMargin;
  const line = (runs: HeaderTextRun[], left: number, y: number): HeaderTextLine => {
    const maxWidth = centered ? cardSize - 2 * bodyPadding : cardSize - left - 38;
    const width = runs.reduce((total, run) => total + run.width, 0);
    return { runs, width, x: left, y, maxWidth, align: centered ? "center" : "left", overflow: width > maxWidth };
  };
  const recipe = card.layout === "crafting-recipe";
  const armor = card.layout === "armor-set";
  const size = 24;
  const typeface = "Amplitude";
  const spacing = -1;
  const iconSize = recipe ? 30 : size;
  const titleY = recipe ? 105 : 138;
  const titleSize = armor ? 55 : 52;
  const titleFont = { font: `${titleSize}px ${headingFont}`, spacing: "0px" };
  ctx.save();
  ctx.textBaseline = "alphabetic";
  setFont(ctx, titleFont);
  const titleBadgeCenter = titleY - ctx.measureText("H").actualBoundingBoxAscent / 2;
  const title = parseInline(withTypographicQuotes(card.title)).map((segment) => {
    if (segment.kind === "icon") {
      return measureBadge(ctx, formatInlineRun(segment, titleSize * 0.67, "Silverado", 0), titleSize / 2, titleBadgeCenter);
    }
    const run = formatInlineRun(segment, titleSize, "Silverado", 0);
    setFont(ctx, run);
    return { ...run, width: ctx.measureText(run.text).width };
  });
  setFont(ctx, formatInlineRun({ kind: "text", value: "H" }, size, typeface, spacing));
  const capCenter = ctx.measureText("H").actualBoundingBoxAscent / 2;
  const badgeCenter = recipe ? (recipeSubtitleTop + geometry.headerHeight - headerBorderHeight) / 2 : 171 - capCenter;
  let textAscent = -Infinity;
  let textDescent = -Infinity;
  const subtitle = parseInline(card.subtitle).map((segment) => {
    const icon = segment.kind === "icon";
    let glyphSize = icon ? iconSize : size;
    if (icon) glyphSize *= recipe && segment.value === "lantern" ? 1.1 : 0.67;
    const run = formatInlineRun(segment, glyphSize, typeface, spacing);
    if (icon) return measureBadge(ctx, run, iconSize * (recipe ? 0.58 : 0.5), badgeCenter);

    setFont(ctx, run);
    const metrics = ctx.measureText(run.text);
    if (recipe && run.text.trim()) {
      textAscent = Math.max(textAscent, metrics.actualBoundingBoxAscent);
      textDescent = Math.max(textDescent, metrics.actualBoundingBoxDescent);
    }
    return { ...run, width: metrics.width };
  });
  ctx.restore();
  const subtitleY = recipe ? badgeCenter + (Number.isFinite(textAscent) ? (textAscent - textDescent) / 2 : capCenter) + 2 : 171;
  return {
    title: line(title, x, titleY),
    subtitle: line(subtitle, x + (!recipe && hasRibbon ? 1 : 0), subtitleY),
  };
}

function drawHeaderText(ctx: CanvasRenderingContext2D, line: HeaderTextLine, outline: typeof titleOutline) {
  const { runs, x, y, width, maxWidth, align } = line;
  if (!runs.length) return;
  const positioned = runs.length > 1 || !!runs[0].badge;
  ctx.save();
  ctx.textAlign = positioned ? "left" : align;
  ctx.textBaseline = "alphabetic";
  if (positioned) {
    const fittedWidth = Math.min(width, maxWidth);
    ctx.translate(align === "center" ? x - fittedWidth / 2 : x, 0);
    if (line.overflow) ctx.scale(fittedWidth / width, 1);
  }
  let badgeLeft = 0;
  ctx.save();
  ctx.fillStyle = "#000";
  for (const { badge, width } of runs) {
    if (badge) {
      ctx.beginPath();
      ctx.arc(badgeLeft + badge.radius, badge.centerY, badge.radius, 0, 2 * Math.PI);
      ctx.fill();
    }
    badgeLeft += width;
  }
  ctx.restore();
  const paint = (draw: typeof ctx.fillText) => {
    let left = positioned ? 0 : x;
    for (const run of runs) {
      setFont(ctx, run);
      if (run.badge) {
        const glyphX = left + run.badge.xOffset;
        const glyphY = run.badge.centerY + run.badge.yOffset;
        draw.call(ctx, run.text, glyphX, glyphY);
        if (draw === ctx.fillText) drawInlineIconLabel(ctx, run, glyphX, glyphY, "#000");
      } else if (positioned) draw.call(ctx, run.text, left, y);
      else draw.call(ctx, run.text, left, y, maxWidth);
      left += run.width;
    }
  };
  ctx.save();
  ctx.strokeStyle = outline.stroke;
  ctx.lineWidth = outline.width;
  ctx.lineJoin = "round";
  ctx.shadowColor = outline.shadow;
  ctx.shadowBlur = outline.blur;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = outline.offset;
  paint(ctx.strokeText);
  ctx.restore();
  paint(ctx.fillText);
  ctx.restore();
}

export function drawHeader(
  ctx: CanvasRenderingContext2D,
  card: Card,
  { atlas, armorBanners }: CardArtwork,
  text: ReturnType<typeof layoutHeader>,
) {
  const geometry = cardGeometry(card.layout);
  const recipe = card.layout === "crafting-recipe";
  const armor = card.layout === "armor-set";
  const paintHeight = armor ? geometry.headerHeight : headerHeight;
  const borderHeight = armor ? 2 : headerBorderHeight;
  const watermarkHeight = paintHeight - borderHeight;
  ctx.save();
  ctx.scale(1, geometry.headerHeight / paintHeight);
  if (recipe) {
    const subtitleTop = (recipeSubtitleTop * headerHeight) / geometry.headerHeight;
    ctx.fillStyle = card.headerTop;
    ctx.fillRect(0, 0, cardSize, subtitleTop);
    ctx.fillStyle = card.headerBottom;
    ctx.fillRect(0, subtitleTop, cardSize, headerHeight - subtitleTop);
  } else {
    const gradient = ctx.createLinearGradient(0, armor ? 0 : 25, 0, watermarkHeight);
    gradient.addColorStop(0, card.headerTop);
    if (armor) gradient.addColorStop(0.42, `color-mix(in srgb, ${card.headerTop}, ${card.headerBottom})`);
    gradient.addColorStop(1, card.headerBottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, cardSize, paintHeight);
  }
  ctx.save();
  ctx.globalAlpha = headerWatermarkOpacity;
  for (const name of card.headerWatermarks) {
    const { top, height } = headerWatermarkArtwork[name];
    ctx.drawImage(atlas, 0, top, cardSize, height, 0, 0, cardSize, watermarkHeight);
  }
  ctx.restore();
  if (!recipe) {
    ctx.fillStyle = cardHeaderBorder(card);
    ctx.fillRect(0, watermarkHeight, cardSize, borderHeight);
  }

  const injuryIcon = injuryIcons[card.ribbon];
  const bannerSlot = armorBannerSlot(card.ribbon);
  const banner = bannerSlot !== undefined && armorBanners ? { image: armorBanners, slot: bannerSlot } : undefined;
  if (banner || card.ribbon === "Clothed & Satiated") {
    const { left, width, height } = armorPortrait;
    const { x, y } = banner
      ? { x: (banner.slot % armorBannerColumns) * width, y: Math.floor(banner.slot / armorBannerColumns) * height }
      : clothedSatiatedPortrait;
    ctx.drawImage(banner?.image ?? atlas, x, y, width, height, left, 0, width, Math.min(height, watermarkHeight));
  } else if (injuryIcon) {
    drawInjuryRibbon(ctx, injuryIcon);
  } else if (card.ribbon.startsWith("Knowledge ")) {
    drawKnowledgeRibbon(ctx, card.ribbon.slice("Knowledge ".length));
  } else {
    const slot = rasterRibbonSlots[card.ribbon];
    if (slot !== undefined) {
      const sourceX = (slot % 6) * ribbonWidth;
      const sourceY = ribbonStrip + Math.floor(slot / 6) * ribbonHeight;
      const strain = card.ribbon === "Strain";
      const offset = strain ? 12 : 0;
      const height = strain ? headerHeight - 3 - offset : ribbonHeight;
      ctx.drawImage(atlas, sourceX, sourceY, ribbonWidth, height, ribbonLeft, offset, ribbonWidth, height);
      if (strain) {
        const artworkTop = 94;
        const fill = ctx.createLinearGradient(0, 76, 0, artworkTop);
        fill.addColorStop(0, "#121115");
        fill.addColorStop(1, "#12111500");
        ctx.fillStyle = fill;
        ctx.fillRect(ribbonLeft + 11, 0, 67, artworkTop);
      }
    }
  }

  ctx.restore();
  if (recipe) {
    ctx.fillStyle = cardHeaderBorder(card);
    ctx.fillRect(0, geometry.headerHeight - headerBorderHeight, cardSize, headerBorderHeight);
  }
  ctx.fillStyle = "#fff";
  drawHeaderText(ctx, text.subtitle, subtitleOutline);
  drawHeaderText(ctx, text.title, titleOutline);
  ctx.letterSpacing = "0px";
}
