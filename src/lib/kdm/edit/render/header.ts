import { KD_ICONS, type KdIconName } from "#lib/constants.ts";
import { parseInline, parseInlineSpans, type InlineSegment } from "#lib/inline-markdown.ts";
import { parseRule } from "#lib/markdown.ts";
import type { CardArtwork } from "./assets";
import {
  cardAccentColor,
  cardColor,
  cardSize,
  cardTypes,
  isDark,
  isActionLayout,
  usesStackedHeader,
  typographyValue,
  type Card,
  type CardColorField,
} from "../model/card";
import { isArmorBanner, portraitSlot, ribbons } from "../model/ribbons";
import { watermarkSourceHeight, watermarkTop } from "../model/header-watermarks";
import {
  armorPortrait,
  cardGeometry,
  headerHeight,
  horizontalTextMargin,
  ribbonHeight,
  ribbonLeft,
  ribbonPosition,
  ribbonWidth,
} from "./geometry";
import {
  amplitudeFont,
  drawInlineHighlight,
  drawInlineIconLabel,
  formatInlineRun,
  headingFont,
  setFont,
  withTypographicQuotes,
  type Run,
} from "./body-layout";

const endeavorInk = { innovation: "#000", location: "#272727" };
const recipeSubtitleTop = 127;
const separatorHeight = 39;
const headerBorderHeight = 3;
const subtitleHeight = cardGeometry("crafting-recipe").headerHeight - recipeSubtitleTop;
const headerWatermarkOpacity = 26 / 255;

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
  drawRibbonGlyph(ctx, rank);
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

type HeaderTextRun = Run & {
  width: number;
  left?: number;
  endeavor?: keyof typeof endeavorInk;
  badge?: { radius: number; xOffset: number; yOffset: number; centerY: number };
};
type HeaderTextLine = {
  runs: HeaderTextRun[];
  width: number;
  x: number;
  y: number;
  maxWidth: number;
  align: CanvasTextAlign;
  overflow: boolean;
  highlights?: { left: number; width: number; top: number; height: number; bleedRight: boolean }[];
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

function subtitleColorField(source: string): CardColorField {
  return source.trimStart().startsWith(":require:") ? "accentColor" : "secondaryColor";
}

export function layoutHeader(ctx: CanvasRenderingContext2D, card: Card) {
  const geometry = cardGeometry(card.layout);
  const bodyPadding = horizontalTextMargin(card);
  const hasRibbon = card.ribbon !== "None";
  const centered = !hasRibbon && card.alignment !== "left";
  const x = centered ? cardSize / 2 : hasRibbon ? Math.max(181, bodyPadding) : bodyPadding;
  const line = (
    runs: HeaderTextRun[],
    left: number,
    y: number,
    width = runs.reduce((total, run) => total + run.width, 0),
  ): HeaderTextLine => {
    const maxWidth = centered ? cardSize - 2 * bodyPadding : cardSize - left - bodyPadding;
    return { runs, width, x: left, y, maxWidth, align: centered ? "center" : "left", overflow: width > maxWidth };
  };
  const stackedHeader = usesStackedHeader(card.layout);
  const size = stackedHeader ? 32 : 24;
  const typeface = "Amplitude";
  const spacing = -1;
  const iconSize = stackedHeader ? 30 : size;
  const titleY = stackedHeader ? 105 : 138;
  const titleSize = 52;
  const titleFont = { font: `${titleSize}px ${headingFont}`, spacing: "0px" };
  ctx.save();
  ctx.textBaseline = "alphabetic";
  setFont(ctx, titleFont);
  const titleBadgeCenter = titleY - ctx.measureText("H").actualBoundingBoxAscent / 2;
  function measureHeading(
    source: string,
    font: Parameters<typeof formatInlineRun>[2],
    { textSize, iconSize, radius, centerY }: { textSize: number; iconSize: number; radius: number; centerY: number },
  ) {
    return parseInline(source).map((segment) => {
      const run = formatInlineRun(segment, segment.kind === "icon" ? iconSize : textSize, font, 0);
      if (segment.kind === "icon") return measureBadge(ctx, run, radius, centerY);
      setFont(ctx, run);
      return { ...run, width: ctx.measureText(run.text).width };
    });
  }
  const title = measureHeading(withTypographicQuotes(card.title), "Silverado", {
    textSize: titleSize,
    iconSize: titleSize * 0.67,
    radius: titleSize / 2,
    centerY: titleBadgeCenter,
  });
  setFont(ctx, formatInlineRun({ kind: "text", value: "H" }, size, typeface, spacing));
  const capCenter = ctx.measureText("H").actualBoundingBoxAscent / 2;
  function layoutSubtitle(source: string, top: number) {
    const badgeCenter = stackedHeader ? top + subtitleHeight / 2 : 171 - capCenter;
    let textAscent = -Infinity;
    let textDescent = -Infinity;
    const measure = (segment: InlineSegment): HeaderTextRun => {
      const icon = segment.kind === "icon";
      if (icon && segment.value === "endeavor") {
        const run = formatInlineRun(segment, 23, typeface, 0);
        const endeavor = card.layout === "innovation-action" ? "innovation" : "location";
        return { ...measureBadge(ctx, run, 14, badgeCenter), endeavor };
      }
      let glyphSize = icon ? iconSize : size;
      if (icon) glyphSize *= stackedHeader && segment.value === "lantern" ? 1.1 : 0.67;
      const run = formatInlineRun(segment, glyphSize, typeface, spacing);
      if (icon && segment.value === "require" && isActionLayout(card.layout)) return measureBadge(ctx, run, 14, badgeCenter);
      if (icon) return measureBadge(ctx, run, iconSize * (stackedHeader ? 0.58 : 0.5), badgeCenter);

      setFont(ctx, run);
      const metrics = ctx.measureText(run.text);
      // Only crafting recipes center their actual lettering. Action names share a cap-height baseline.
      if (card.layout === "crafting-recipe" && run.text.trim()) {
        textAscent = Math.max(textAscent, metrics.actualBoundingBoxAscent);
        textDescent = Math.max(textDescent, metrics.actualBoundingBoxDescent);
      }
      return { ...run, width: metrics.width };
    };
    const subtitle: HeaderTextRun[] = [];
    const highlights: NonNullable<HeaderTextLine["highlights"]> = [];
    const height = stackedHeader ? subtitleHeight : 34;
    let cursor = 0;
    const spans = parseInlineSpans(source);
    for (const [index, { segments, highlighted }] of spans.entries()) {
      if (!segments.length) continue;
      const runs = segments.map(measure);
      const left = cursor;
      // Match the horizontal inset to the space above and below the badge.
      const radius = runs[0].badge?.radius ?? size / 2;
      const inset = highlighted ? Math.max(0, height / 2 - radius) : 0;
      cursor += inset;
      for (const run of runs) {
        subtitle.push({ ...run, left: cursor });
        cursor += run.width;
      }
      if (highlighted) {
        cursor += inset;
        highlights.push({ left, width: cursor - left, top: badgeCenter - height / 2, height, bleedRight: index === spans.length - 1 });
      }
    }
    const subtitleOffset = Number.isFinite(textAscent) ? (textAscent - textDescent) / 2 : capCenter;
    const subtitleY = stackedHeader ? badgeCenter + subtitleOffset : 171;
    return {
      ...line(subtitle, x + (!stackedHeader && hasRibbon ? 1 : 0), subtitleY, cursor),
      highlights,
      colorField: subtitleColorField(source),
      top,
    };
  }
  const [first, ...details] = stackedHeader ? card.subtitle.split(/\r\n?|\n/) : [card.subtitle];
  const subtitle = layoutSubtitle(first, recipeSubtitleTop);
  const rule = parseRule(details[0] ?? "");
  const separator =
    rule && first.trim() && details.slice(1).some((line) => line.trim()) ? { label: rule.label, top: geometry.headerHeight } : undefined;
  const second = details.slice(separator ? 1 : 0).join(" ");
  const secondTop = geometry.headerHeight + (separator ? separatorHeight : 0);
  const secondSubtitle = second.trim() ? layoutSubtitle(second, secondTop) : undefined;
  const label = isActionLayout(card.layout) ? card.additionalText?.trim() : "";
  const titleLine = line(title, x, titleY);
  let badge;
  if (label) {
    const runs = measureHeading(label, typeface, { textSize: 21, iconSize: 18, radius: 13, centerY: 88 });
    const naturalWidth = runs.reduce((sum, run) => sum + run.width, 0);
    const width = Math.min(titleLine.maxWidth * 0.46, naturalWidth + 24);
    const left = cardSize - bodyPadding - width;
    const maxWidth = width - 24;
    badge = {
      width,
      left,
      text: {
        runs,
        x: left + 12,
        y: 95,
        width: naturalWidth,
        maxWidth,
        align: "left",
        overflow: naturalWidth > maxWidth,
      } satisfies HeaderTextLine,
    };
    titleLine.maxWidth -= width + 15;
    titleLine.overflow = titleLine.width > titleLine.maxWidth;
    if (centered) titleLine.x -= (width + 15) / 2;
  }
  ctx.restore();
  return {
    height: secondSubtitle ? secondTop + subtitleHeight : geometry.headerHeight,
    separator,
    secondSubtitle,
    title: titleLine,
    badge,
    subtitle,
  };
}

function drawEndeavorDisc(ctx: CanvasRenderingContext2D, x: number, y: number, kind: keyof typeof endeavorInk) {
  ctx.save();
  ctx.fillStyle = endeavorInk[kind];
  ctx.beginPath();
  ctx.arc(x, y, 13, 0, 2 * Math.PI);
  if (kind === "innovation") {
    ctx.shadowColor = "#ffffffea";
    ctx.shadowBlur = 5;
  } else {
    ctx.strokeStyle = "#ffffff60";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.fill();
  ctx.restore();
  // Keep the backing inside the disc. Only the glyph's asterisk cutout exposes it.
  ctx.fillStyle = kind === "innovation" ? "#fff" : "#ececec";
  ctx.beginPath();
  ctx.arc(x, y, 10, 0, 2 * Math.PI);
  ctx.fill();
}

function drawSubtitleHighlights(ctx: CanvasRenderingContext2D, card: Card, row: ReturnType<typeof layoutHeader>["subtitle"]) {
  if (!row.highlights.length) return;
  const fittedWidth = Math.min(row.width, row.maxWidth);
  const scale = row.overflow ? fittedWidth / row.width : 1;
  const origin = row.align === "center" ? row.x - fittedWidth / 2 : row.x;
  const tint = isDark(cardColor(card, row.colorField)) ? "#ffffff30" : "#00000024";
  ctx.fillStyle = card.layout === "innovation-action" ? card.primaryColor : tint;
  for (const rect of row.highlights) {
    const left = rect.left === 0 ? 0 : origin + rect.left * scale;
    const right = rect.bleedRight ? cardSize : origin + (rect.left + rect.width) * scale;
    ctx.fillRect(left, rect.top, right - left, rect.height);
  }
}

function drawHeaderText(ctx: CanvasRenderingContext2D, line: HeaderTextLine, outline?: typeof titleOutline) {
  const { runs, x, y, width, maxWidth, align } = line;
  if (!runs.length) return;
  const positioned = runs.length > 1 || !!runs[0].badge || !!line.highlights?.length || !!runs[0].highlighted;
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
  for (const { badge, width, endeavor, highlighted, font, left } of runs) {
    badgeLeft = left ?? badgeLeft;
    if (highlighted && !line.highlights) {
      const size = Number(font.match(/([\d.]+)px/)?.[1] ?? 21);
      drawInlineHighlight(ctx, badgeLeft, y - size * 0.8, width, size);
    }
    if (badge && endeavor) {
      drawEndeavorDisc(ctx, badgeLeft + badge.radius, badge.centerY, endeavor);
    } else if (badge) {
      ctx.fillStyle = "#000";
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
      if (positioned) left = run.left ?? left;
      setFont(ctx, run);
      if (run.badge) {
        ctx.save();
        if (draw === ctx.fillText) ctx.fillStyle = run.endeavor ? endeavorInk[run.endeavor] : "#fff";
        const glyphX = left + run.badge.xOffset;
        const glyphY = run.badge.centerY + run.badge.yOffset;
        if (!run.endeavor || draw === ctx.fillText) draw.call(ctx, run.text, glyphX, glyphY);
        if (draw === ctx.fillText) drawInlineIconLabel(ctx, run, glyphX, glyphY, "#000");
        ctx.restore();
      } else if (positioned) draw.call(ctx, run.text, left, y);
      else draw.call(ctx, run.text, left, y, maxWidth);
      left += run.width;
    }
  };
  if (outline) {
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
  }
  paint(ctx.fillText);
  ctx.restore();
}

function drawSeparator(
  ctx: CanvasRenderingContext2D,
  { label, top }: NonNullable<ReturnType<typeof layoutHeader>["separator"]>,
  card: Card,
  lightText: boolean,
) {
  const y = top + Math.floor(separatorHeight / 2);
  ctx.save();
  ctx.fillStyle = lightText ? "#fff" : "#1b1b19";
  const margin = horizontalTextMargin(card);
  const available = cardSize - 2 * margin;
  if (!label) {
    ctx.fillRect(margin, y, available, 1);
    ctx.restore();
    return;
  }
  ctx.font = `22px ${amplitudeFont}`;
  ctx.letterSpacing = "0px";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const ruleWidth = 36;
  const gap = 5;
  const halfWidth = Math.min(ctx.measureText(label).width, available - 2 * (ruleWidth + gap)) / 2;
  const alignLeft = card.ribbon === "None" && card.alignment === "left";
  const center = alignLeft ? margin + ruleWidth + gap + halfWidth : cardSize / 2;
  ctx.fillText(label, center, y, 2 * halfWidth);
  ctx.fillRect(center - halfWidth - gap - ruleWidth, y, ruleWidth, 1);
  ctx.fillRect(center + halfWidth + gap, y, ruleWidth, 1);
  ctx.restore();
}

export function drawHeader(
  ctx: CanvasRenderingContext2D,
  card: Card,
  { atlas, armorBanners }: CardArtwork,
  text: ReturnType<typeof layoutHeader>,
  lightBodyText: boolean,
) {
  const geometry = cardGeometry(card.layout);
  const stackedHeader = usesStackedHeader(card.layout);
  const headerScale = geometry.headerHeight / headerHeight;
  const watermarkHeight = stackedHeader ? headerHeight : headerHeight - headerBorderHeight;
  ctx.save();
  ctx.scale(1, headerScale);
  if (stackedHeader) {
    const subtitleTop = recipeSubtitleTop / headerScale;
    if (card.layout !== "innovation-action") {
      ctx.fillStyle = card.primaryColor;
      ctx.fillRect(0, 0, cardSize, subtitleTop);
    }
    ctx.fillStyle = cardColor(card, text.subtitle.colorField);
    ctx.fillRect(0, subtitleTop, cardSize, headerHeight - subtitleTop);
  } else {
    const gradient = ctx.createLinearGradient(0, 0, 0, watermarkHeight);
    gradient.addColorStop(0, card.primaryColor);
    gradient.addColorStop(0.42, `color-mix(in oklch, ${card.primaryColor}, ${card.secondaryColor})`);
    gradient.addColorStop(1, card.secondaryColor);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, cardSize, headerHeight);
  }
  ctx.save();
  ctx.globalAlpha = headerWatermarkOpacity;
  for (const name of card.headerWatermarks) {
    ctx.drawImage(atlas, 0, watermarkTop[name], cardSize, watermarkSourceHeight, 0, 0, cardSize, watermarkHeight);
  }
  ctx.restore();
  if (!stackedHeader) {
    ctx.fillStyle = cardAccentColor(card);
    ctx.fillRect(0, watermarkHeight, cardSize, headerBorderHeight);
  }

  // Paint the full background beneath the ribbon, outside the text's bleed clip.
  ctx.restore();
  drawSubtitleHighlights(ctx, card, text.subtitle);
  ctx.save();
  ctx.scale(1, headerScale);
  const artwork = ribbons.get(card.ribbon);
  const banner = isArmorBanner(artwork) && armorBanners ? { image: armorBanners, slot: artwork[1] } : undefined;
  if (banner || artwork === "portrait") {
    const { left, width, height } = armorPortrait;
    const { x, y } = banner ? { x: banner.slot * width, y: 0 } : ribbonPosition(portraitSlot);
    ctx.drawImage(banner?.image ?? atlas, x, y, width, height, left, 0, width, Math.min(height, watermarkHeight));
  } else if (typeof artwork === "number") {
    const { x, y } = ribbonPosition(artwork);
    const strain = card.ribbon === "Strain";
    const offset = strain ? 12 : 0;
    const height = strain ? headerHeight - 3 - offset : ribbonHeight;
    ctx.drawImage(atlas, x, y, ribbonWidth, height, ribbonLeft, offset, ribbonWidth, height);
    if (strain) {
      const artworkTop = 94;
      const fill = ctx.createLinearGradient(0, 76, 0, artworkTop);
      fill.addColorStop(0, "#121115");
      fill.addColorStop(1, "#12111500");
      ctx.fillStyle = fill;
      ctx.fillRect(ribbonLeft + 11, 0, 67, artworkTop);
    }
  } else if (artwork?.[0] === "injury") {
    drawInjuryRibbon(ctx, artwork[1]);
  } else if (artwork?.[0] === "knowledge") {
    drawKnowledgeRibbon(ctx, artwork[1]);
  }

  ctx.restore();
  if (text.separator) drawSeparator(ctx, text.separator, card, lightBodyText);
  if (text.secondSubtitle) {
    ctx.fillStyle = cardColor(card, text.secondSubtitle.colorField);
    ctx.fillRect(0, text.secondSubtitle.top, cardSize, subtitleHeight);
    drawSubtitleHighlights(ctx, card, text.secondSubtitle);
  }
  ctx.fillStyle = "#fff";
  const margin = typographyValue(card, "bleedMargin");
  ctx.save();
  ctx.beginPath();
  const horizontalMargin = horizontalTextMargin(card);
  ctx.rect(horizontalMargin, margin, cardSize - 2 * horizontalMargin, cardSize - 2 * margin);
  ctx.clip();
  const innovationGold = card.layout === "innovation-action" && card.secondaryColor === cardTypes["Innovation Action"].secondaryColor;
  if (text.badge) {
    const tagColor = card.layout === "innovation-action" ? card.primaryColor : card.secondaryColor;
    const { left, width } = text.badge;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(left, 70, width, 36, 18);
    ctx.fillStyle = tagColor;
    ctx.fill();
    ctx.fillStyle = isDark(tagColor) ? "#fff" : "#1b1b19";
    drawHeaderText(ctx, text.badge.text);
    ctx.restore();
  }
  for (const row of [text.subtitle, text.secondSubtitle]) {
    if (!row) continue;
    const goldBand = innovationGold && row.colorField === "secondaryColor";
    const darkBand = isDark(cardColor(card, row.colorField));
    const darkText = stackedHeader && !goldBand && !darkBand;
    ctx.fillStyle = darkText ? "#1b1b19" : "#fff";
    drawHeaderText(ctx, row, stackedHeader && (!card.textOutline || darkText) ? undefined : subtitleOutline);
  }
  const darkTitle = card.layout === "innovation-action" ? !lightBodyText : stackedHeader && !isDark(card.primaryColor);
  ctx.fillStyle = darkTitle ? "#1b1b19" : "#fff";
  drawHeaderText(ctx, text.title, darkTitle ? undefined : titleOutline);
  ctx.restore();
  ctx.letterSpacing = "0px";
}
