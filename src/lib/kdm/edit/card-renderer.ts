import { KD_ICONS, type KdIconName } from "#lib/constants.ts";
import { cardTypes, cardSize, type Background, type Card, type CardType, type Ribbon } from "./card-model";
import {
  baseFooterHeight,
  baseFooterTop,
  bodyOutlineScale,
  bodyPadding,
  bodyVerticalPadding,
  dividerMargin,
  dividerThickness,
  footerLineHeight,
  headerHeight,
  leftTextMargin,
  ribbonHeight,
  ribbonLeft,
  ribbonStrip,
  ribbonWidth,
  strainRibbonTop,
  strainWatermark,
} from "./card-geometry";
import { bodyFonts, chooseLineEnds, positionBody, setFont, splitWord, type BodyLayoutOptions, type Run } from "./body-layout";

const injuryIcons: Partial<Record<Ribbon, KdIconName>> = {
  "Injury Head": "hit-head",
  "Injury Body": "hit-body",
  "Injury Arms": "hit-arms",
  "Injury Legs": "hit-legs",
  "Injury Waist": "hit-waist",
};
// The atlas reserves slots 1?3 for ribbons drawn separately.
const rasterRibbonSlots: Partial<Record<Ribbon, number>> = {
  Watcher: 0,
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
  "Luck wanderer": 29,
  "Parasite Queen": 30,
  Pariah: 31,
  "Red Witches": 32,
  "Hollow Heart": 33,
  "Screaming God": 34,
  "Screaming Nukealope": 35,
  Aeneas: 36,
  "Aeneas antelope": 37,
  "Candy and Cola": 38,
  "Death Drifter": 39,
  Goth: 40,
  Preacher: 41,
  "Smog Singers": 42,
  "Morgan the Savior": 43,
  "Snow the Savior": 44,
  "The Gambler": 45,
  "Crimson Crocodile": 46,
};
const headingFont = '"Card Silverado Medium", "Times New Roman", serif';
const footerFont = { font: `39px ${headingFont}`, spacing: "0px" };
const footerTextWidth = cardSize - 2 * dividerMargin;
type Header = { layer: number; sourceHeight: number; watermark?: number; divider: string };
const fightingArtHeader = { layer: 1394, sourceHeight: 209, watermark: 2448, divider: "#000" };
const headers: Record<CardType, Header> = {
  "Fighting art": fightingArtHeader,
  "Secret fighting art": fightingArtHeader,
  Strain: fightingArtHeader,
  Ability: { layer: 1603, sourceHeight: 207, watermark: 2657, divider: "#232323" },
  Disorder: { layer: 1812, sourceHeight: 206, divider: "#b3b3b3" },
  Impairment: { layer: 2021, sourceHeight: 207, watermark: 2862, divider: "#232323" },
  "Severe injury": { layer: 2230, sourceHeight: 207, divider: "#b3b3b3" },
  Custom: { layer: 1394, sourceHeight: 209, divider: "#161419" },
};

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

function withTypographicQuotes(text: string) {
  // Silverado's straight quotes have wide side bearings.
  return text
    .replace(/([\p{L}\p{M}\p{N}])'/gu, "$1’")
    .replace(/(^|[\s\p{Ps}\p{Pd}])"(?=\S)/gu, "$1“")
    .replace(/"/g, "”");
}

type HeaderTextLine = Run & {
  x: number;
  y: number;
  maxWidth: number;
  align: CanvasTextAlign;
  overflow: boolean;
};

function layoutHeader(ctx: CanvasRenderingContext2D, card: Card) {
  const hasRibbon = card.ribbon !== "None";
  const centered = !hasRibbon && card.alignment !== "left";
  const x = centered ? cardSize / 2 : hasRibbon ? 181 : leftTextMargin;
  const line = (text: string, left: number, y: number, font: string, spacing: string): HeaderTextLine => {
    const maxWidth = centered ? cardSize - 2 * bodyPadding : cardSize - left - 38;
    setFont(ctx, { font, spacing });
    return {
      text,
      x: left,
      y,
      font,
      spacing,
      maxWidth,
      align: centered ? "center" : "left",
      overflow: ctx.measureText(text).width > maxWidth,
    };
  };
  return {
    title: line(withTypographicQuotes(card.title), x, 138, `52px ${headingFont}`, "0px"),
    subtitle: line(card.subtitle, hasRibbon ? x + 1 : x, 171, `24px ${bodyFonts.Amplitude}`, "-1px"),
  };
}

function drawHeaderText(ctx: CanvasRenderingContext2D, line: HeaderTextLine, outline: typeof titleOutline) {
  const { text, x, y, maxWidth, align } = line;
  setFont(ctx, line);
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.save();
  ctx.strokeStyle = outline.stroke;
  ctx.lineWidth = outline.width;
  ctx.lineJoin = "round";
  ctx.shadowColor = outline.shadow;
  ctx.shadowBlur = outline.blur;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = outline.offset;
  ctx.strokeText(text, x, y, maxWidth);
  ctx.restore();
  ctx.fillText(text, x, y, maxWidth);
}

function drawHeader(ctx: CanvasRenderingContext2D, card: Card, atlas: CanvasImageSource, text: ReturnType<typeof layoutHeader>) {
  const header = headers[card.type];
  const { headerTop: top, headerBottom: bottom, headerWatermarks: presetWatermarks } = cardTypes[card.type];
  const watermarks = card.headerWatermarks;
  if (card.type !== "Custom" && card.headerTop === top && card.headerBottom === bottom && watermarks.join() === presetWatermarks.join()) {
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, cardSize, headerHeight);
    ctx.drawImage(atlas, 0, header.layer, cardSize, header.sourceHeight, 0, 0, cardSize, headerHeight);
  } else {
    const gradient = ctx.createLinearGradient(0, 25, 0, headerHeight - 4);
    gradient.addColorStop(0, card.headerTop);
    gradient.addColorStop(1, card.headerBottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, cardSize, headerHeight);
    for (const name of watermarks) {
      if (name === "Strain") continue;
      const { watermark, sourceHeight } = headers[name];
      if (watermark !== undefined) {
        ctx.drawImage(atlas, 0, watermark, cardSize, sourceHeight - 4, 0, 0, cardSize, headerHeight - 4);
      }
    }
    ctx.fillStyle = header.divider;
    ctx.fillRect(0, headerHeight - 4, cardSize, 4);
  }

  const headerArtHeight = headerHeight - 3;
  if (watermarks.includes("Strain")) {
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.drawImage(atlas, 0, strainWatermark, cardSize, 206, 0, 0, cardSize, headerArtHeight);
    ctx.restore();
  }

  const hasRibbon = card.ribbon !== "None";
  const injuryIcon = injuryIcons[card.ribbon];
  if (injuryIcon) {
    drawInjuryRibbon(ctx, injuryIcon);
  } else if (card.ribbon.startsWith("Knowledge ")) {
    drawKnowledgeRibbon(ctx, card.ribbon.slice("Knowledge ".length));
  } else if (card.ribbon === "Strain") {
    const ribbonOffset = 12;
    const fadeStart = 76;
    const artworkTop = 94;
    const height = headerArtHeight - ribbonOffset;
    ctx.drawImage(atlas, 0, strainRibbonTop, ribbonWidth, height, ribbonLeft, ribbonOffset, ribbonWidth, height);

    const fill = ctx.createLinearGradient(0, fadeStart, 0, artworkTop);
    fill.addColorStop(0, "#121115");
    fill.addColorStop(1, "#12111500");
    ctx.fillStyle = fill;
    ctx.fillRect(ribbonLeft + 11, 0, 67, artworkTop);
  } else if (hasRibbon) {
    const slot = rasterRibbonSlots[card.ribbon];
    if (slot !== undefined) {
      const sourceX = (slot % 6) * ribbonWidth;
      const sourceY = ribbonStrip + Math.floor(slot / 6) * ribbonHeight;
      ctx.drawImage(atlas, sourceX, sourceY, ribbonWidth, ribbonHeight, ribbonLeft, 0, ribbonWidth, ribbonHeight);
    }
  }

  ctx.fillStyle = "#fff";
  drawHeaderText(ctx, text.title, titleOutline);
  drawHeaderText(ctx, text.subtitle, subtitleOutline);
  ctx.letterSpacing = "0px";
}

function isDark(hex: string) {
  const [red, green, blue] = (hex.slice(1).match(/../g) ?? []).map((channel) => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return red * 0.2126 + green * 0.7152 + blue * 0.0722 < 0.179;
}

// The skull's center is 201 px below the top of the disorder artwork.
const disorderArtwork = { top: 463, height: 466, center: 201 };
const injuryArtwork = { top: 929, height: 465, center: 232.5 };
const bodyArtwork: Partial<Record<Background, typeof disorderArtwork & { invert: boolean }>> = {
  "Disorder (Dark)": { ...disorderArtwork, invert: false },
  "Disorder (Light)": { ...disorderArtwork, invert: true },
  "Injury (Dark)": { ...injuryArtwork, invert: false },
  "Injury (Light)": { ...injuryArtwork, invert: true },
};

function drawBodyBackground(ctx: CanvasRenderingContext2D, card: Card, atlas: CanvasImageSource, bottom: number) {
  const artwork = bodyArtwork[card.background];
  const height = bottom - headerHeight;
  const dark = card.background === "Black" || artwork?.invert === false || (card.background === "Custom" && isDark(card.bodyColor));
  ctx.fillStyle = dark || artwork ? "#000" : "#e8eded";
  if (card.background === "White") ctx.fillStyle = "#fdfdfd";
  if (card.background === "Custom") ctx.fillStyle = card.bodyColor;
  ctx.fillRect(0, headerHeight, cardSize, height);
  if (card.background === "Custom" && card.backgroundImage) {
    const { bitmap, x, y, scale, opacity } = card.backgroundImage;
    const zoom = Math.max(cardSize / bitmap.width, height / bitmap.height) * (scale / 100);
    const width = bitmap.width * zoom;
    const imageHeight = bitmap.height * zoom;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, headerHeight, cardSize, height);
    ctx.clip();
    ctx.globalAlpha = opacity / 100;
    ctx.drawImage(
      bitmap,
      (cardSize - width) / 2 + (x / 100) * cardSize,
      headerHeight + (height - imageHeight) / 2 + (y / 100) * height,
      width,
      imageHeight,
    );
    ctx.restore();
  }
  if (card.background === "Paper") {
    ctx.drawImage(atlas, 0, 0, cardSize, height, 0, headerHeight, cardSize, height);
  } else if (artwork) {
    // Use the original artwork scale, cropping or extending below as the footer changes.
    const frameHeight = baseFooterTop - headerHeight;
    const scale = Math.max(1, frameHeight / (2 * Math.min(artwork.center, artwork.height - artwork.center)));
    const sourceHeight = frameHeight / scale;
    const sourceWidth = cardSize / scale;
    const sourceLeft = (cardSize - sourceWidth) / 2;
    const sourceTop = artwork.center - sourceHeight / 2;
    const visibleHeight = Math.min(height, frameHeight);
    ctx.drawImage(atlas, sourceLeft, artwork.top + sourceTop, sourceWidth, visibleHeight / scale, 0, headerHeight, cardSize, visibleHeight);
    if (bottom > baseFooterTop) {
      const tail = sourceTop + sourceHeight;
      ctx.drawImage(
        atlas,
        sourceLeft,
        artwork.top + tail,
        sourceWidth,
        artwork.height - tail,
        0,
        baseFooterTop,
        cardSize,
        bottom - baseFooterTop,
      );
    }
    if (artwork.invert) {
      ctx.save();
      ctx.globalCompositeOperation = "difference";
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, headerHeight, cardSize, height);
      ctx.restore();
    }
  }
  return dark;
}

type CardLayouts = {
  atlas: CanvasImageSource;
  header?: { title: string; subtitle: string; ribbon: Ribbon; alignment: Card["alignment"]; measured: ReturnType<typeof layoutHeader> };
  body?: { options: BodyLayoutOptions; measured: ReturnType<typeof positionBody> };
  footer?: { text: string; alignment: Card["alignment"]; lines: string[] };
};

// Canvas text measurements depend on the context and the fonts loaded with the atlas.
const cardLayouts = new WeakMap<CanvasRenderingContext2D, CardLayouts>();

function getBodyLayout(ctx: CanvasRenderingContext2D, layouts: CardLayouts, options: BodyLayoutOptions) {
  const previous = layouts.body;
  const fields = Object.keys(options) as (keyof BodyLayoutOptions)[];
  if (previous && fields.every((field) => previous.options[field] === options[field])) return previous.measured;

  const measured = positionBody(ctx, options);
  layouts.body = { options, measured };
  return measured;
}

function drawBody(
  ctx: CanvasRenderingContext2D,
  card: Card,
  atlas: CanvasImageSource,
  body: ReturnType<typeof positionBody>,
  backgroundBottom: number,
) {
  const darkBackground = drawBodyBackground(ctx, card, atlas, backgroundBottom);
  const textColor = card.background === "Custom" && card.backgroundImage ? card.bodyTextColor : "auto";
  const lightText = textColor === "light" || (textColor === "auto" && darkBackground);
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.beginPath();
  ctx.rect(bodyPadding, headerHeight, cardSize - 2 * bodyPadding, body.bottom - headerHeight);
  ctx.clip();
  ctx.strokeStyle = lightText ? "#000" : "#fff";
  ctx.lineWidth = body.diagnostics.size * bodyOutlineScale;
  ctx.lineJoin = "round";
  const textFill = lightText ? "#fff" : "#000";
  const italicFill = lightText ? "#ccc" : "#333";
  // Draw all outlines before any fills so adjacent runs cannot cover each other with their strokes.
  const textPasses = card.textOutline ? [ctx.strokeText, ctx.fillText] : [ctx.fillText];
  for (const row of body.rows) {
    if (row.kind === "line") {
      for (const drawText of textPasses) {
        const isFill = drawText === ctx.fillText;
        for (const run of row.runs) {
          setFont(ctx, run);
          if (isFill) ctx.fillStyle = run.italic ? italicFill : textFill;
          drawText.call(ctx, run.text, run.x, row.y);
        }
      }
    } else if (row.kind === "rule" || (row.kind === "edge" && card.edgeRules)) {
      ctx.fillStyle = lightText ? "#f5f0fa48" : "#131b2010";
      ctx.fillRect(dividerMargin, row.y - dividerThickness / 2, cardSize - 2 * dividerMargin, dividerThickness);
    }
  }

  ctx.restore();
}

function wrapFooterLine(ctx: CanvasRenderingContext2D, text: string, alignment: Card["alignment"]) {
  const words = withTypographicQuotes(text.trim()).match(/\s*\S+/g);
  if (!words) return [""];

  ctx.save();
  setFont(ctx, footerFont);
  const parts = words.flatMap((word) => {
    const text = word.trimStart();
    if (ctx.measureText(text).width <= footerTextWidth) return [word];
    const space = word.slice(0, word.length - text.length);
    const chunks = splitWord(ctx, { runs: [{ ...footerFont, text }] }, footerTextWidth);
    return chunks.map(({ runs }, index) => (index === 0 ? space : "") + runs.map(({ text }) => text).join(""));
  });
  const lineOf = (start: number, end: number) => parts.slice(start, end).join("").trimStart();
  const ends = chooseLineEnds(
    parts.length,
    { width: footerTextWidth, alignment },
    (start, end) => ctx.measureText(lineOf(start, end)).width,
  );
  ctx.restore();
  return ends.map((end, index) => lineOf(ends[index - 1] ?? 0, end));
}

function drawFooter(ctx: CanvasRenderingContext2D, atlas: CanvasImageSource, footer: ReturnType<typeof layoutCard>["footer"]) {
  const { top, lines, align } = footer;
  const sourceTop = 3275;
  const rimHeight = 3;
  const height = cardSize - top;
  // Keep the translucent rim and the bottom artwork at their original scale.
  ctx.fillStyle = "#e8eded";
  ctx.fillRect(0, top, cardSize, height);
  ctx.drawImage(atlas, 0, sourceTop, cardSize, rimHeight, 0, top, cardSize, rimHeight);
  const addedHeight = baseFooterTop - top;
  if (addedHeight > 0) {
    ctx.drawImage(atlas, 0, sourceTop + rimHeight + 1, cardSize, 1, 0, top + rimHeight, cardSize, addedHeight);
  }
  const solidHeight = baseFooterHeight - rimHeight;
  ctx.drawImage(atlas, 0, sourceTop + rimHeight, cardSize, solidHeight, 0, baseFooterTop + rimHeight, cardSize, solidHeight);
  ctx.fillStyle = "#fff";
  setFont(ctx, footerFont);
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  for (const line of lines) {
    ctx.fillText(line.text, line.x, line.y, footerTextWidth);
  }
}

// Fonts must be ready before measuring. The atlas identity invalidates context-owned caches when assets reload.
export function layoutCard(ctx: CanvasRenderingContext2D, card: Card, atlas: CanvasImageSource) {
  let layouts = cardLayouts.get(ctx);
  if (layouts?.atlas !== atlas) {
    layouts = { atlas };
    cardLayouts.set(ctx, layouts);
  }
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const headerOptions = { title: card.title, subtitle: card.subtitle, ribbon: card.ribbon, alignment: card.alignment };
  let cachedHeader = layouts.header;
  if (
    !cachedHeader ||
    (Object.keys(headerOptions) as (keyof typeof headerOptions)[]).some((key) => cachedHeader?.[key] !== headerOptions[key])
  ) {
    cachedHeader = { ...headerOptions, measured: layoutHeader(ctx, card) };
    layouts.header = cachedHeader;
  }
  const header = cachedHeader.measured;
  const footer = card.footer.trim();
  if (layouts.footer?.text !== footer || layouts.footer.alignment !== card.alignment) {
    const lines = footer ? footer.split(/\r\n?|\n/).flatMap((line) => wrapFooterLine(ctx, line, card.alignment)) : [];
    layouts.footer = { text: footer, alignment: card.alignment, lines };
  }
  const footerLines = layouts.footer.lines;
  const footerTop = baseFooterTop - Math.max(0, footerLines.length - 1) * footerLineHeight;
  const footerFits = footerTop >= headerHeight + 2 * bodyVerticalPadding;
  const hasFooter = footerFits && footerLines.length > 0;
  // A blank footer extends the background while retaining the base text area.
  const bodyBottom = hasFooter ? footerTop : baseFooterTop;
  const backgroundBottom = hasFooter ? bodyBottom : cardSize;
  const body = getBodyLayout(ctx, layouts, {
    availableHeight: bodyBottom - headerHeight - 2 * bodyVerticalPadding,
    content: card.content,
    typeface: card.typeface,
    alignment: card.alignment,
    textOutline: card.textOutline,
    bodySizeStep: card.bodySizeStep,
    bodySize: card.bodySize,
    lineHeight: card.lineHeight,
    bodyOffset: card.bodyOffset,
    horizontalOffset: card.horizontalOffset,
    letterSpacing: card.letterSpacing,
    paragraphGap: card.bodySizeStep === "Custom" ? (card.fittedParagraphGap ?? card.paragraphGap) : card.paragraphGap,
  });
  ctx.restore();
  const align: CanvasTextAlign = card.alignment === "left" ? "left" : "center";
  const x = align === "left" ? dividerMargin : cardSize / 2;
  return {
    header,
    body,
    footer: {
      visible: hasFooter,
      top: footerTop,
      align,
      lines: footerLines.map((text, index) => ({ text, x, y: footerTop + 43 + index * footerLineHeight })),
    },
    backgroundBottom,
    diagnostics: {
      ...body.diagnostics,
      titleOverflow: header.title.overflow,
      subtitleOverflow: header.subtitle.overflow,
      footerOverflow: !footerFits,
      backgroundHeight: backgroundBottom - headerHeight,
    },
  };
}

export function drawCard(ctx: CanvasRenderingContext2D, card: Card, atlas: CanvasImageSource) {
  const layout = layoutCard(ctx, card, atlas);
  ctx.clearRect(0, 0, cardSize, cardSize);
  drawHeader(ctx, card, atlas, layout.header);
  drawBody(ctx, card, atlas, layout.body, layout.backgroundBottom);
  if (layout.footer.visible) drawFooter(ctx, atlas, layout.footer);
  return layout.diagnostics;
}
