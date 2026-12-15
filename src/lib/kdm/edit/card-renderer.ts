import { parseInline, type InlineSegment } from "#lib/inline-markdown.ts";
import type { CardArtwork } from "./card-assets";
import { bodyParagraphGap, cardSize, hasCardHeader, type Background, type Card } from "./card-model";
import {
  armorShield,
  armorBonusGeometry,
  armorTexture,
  armorWhiteTextureTop,
  baseFooterHeight,
  baseFooterTop,
  bodyOutlineScale,
  bodyPadding,
  bottomBleedStart,
  cardGeometry,
  dividerMargin,
  dividerThickness,
  footerLineHeight,
  paperArtworkHeight,
} from "./card-geometry";
import {
  amplitudeFont,
  chooseLineEnds,
  drawInlineIconLabel,
  formatInlineRun,
  headingFont,
  positionBody,
  setFont,
  splitWord,
  withTypographicQuotes,
  type BodyLayoutOptions,
  type Run,
} from "./body-layout";
import { recipeBackgroundColumns, recipeBackgroundHeight, recipeBackgroundSlot } from "./recipe-backgrounds";
import { drawHeader, layoutHeader } from "./card-header";

const footerFont = `42px ${headingFont}`;
const armorFooterFont = `40px ${headingFont}`;
// Preserve the existing line breaks because the line count determines footer height.
const footerWrapSize = 40;
const footerWrapFont = `${footerWrapSize}px ${headingFont}`;
const footerTextWidth = cardSize - 2 * dividerMargin;
const recipeFooterTop = 554;
const recipeFooterHeight = 45;
const recipeFooterLineHeight = 37;
const recipeFooterLeftPadding = 22;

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
const bodyArtwork: Partial<Record<Background, typeof disorderArtwork>> = {
  Disorder: disorderArtwork,
  Injury: injuryArtwork,
};

function drawBodyBackground(
  ctx: CanvasRenderingContext2D,
  card: Card,
  { atlas, recipes }: CardArtwork,
  headerHeight: number,
  bottom: number,
) {
  const artwork = bodyArtwork[card.background];
  const recipeSlot = recipeBackgroundSlot(card.background);
  const height = bottom - headerHeight;
  const dark =
    card.background === "Black" ||
    recipeSlot !== undefined ||
    artwork !== undefined ||
    (card.background === "Custom" && isDark(card.bodyColor));
  ctx.fillStyle = dark ? "#000" : "#e8eded";
  if (card.background === "White") ctx.fillStyle = "#fff";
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
    ctx.drawImage(atlas, 0, 0, cardSize, Math.min(height, paperArtworkHeight), 0, headerHeight, cardSize, height);
  } else if (card.background === "Armor set" || card.background === "Armor set (white)") {
    const top = card.background === "Armor set (white)" ? armorWhiteTextureTop : armorTexture.top;
    ctx.drawImage(atlas, 0, top, cardSize, Math.min(height, armorTexture.height), 0, headerHeight, cardSize, height);
  } else if (recipeSlot !== undefined && recipes) {
    const visibleHeight = Math.min(height, recipeBackgroundHeight);
    const sourceX = (recipeSlot % recipeBackgroundColumns) * cardSize;
    const sourceBottom = (Math.floor(recipeSlot / recipeBackgroundColumns) + 1) * recipeBackgroundHeight;
    ctx.drawImage(
      recipes,
      sourceX,
      sourceBottom - visibleHeight,
      cardSize,
      visibleHeight,
      0,
      bottom - visibleHeight,
      cardSize,
      visibleHeight,
    );
  } else if (artwork && headerHeight === 0) {
    ctx.drawImage(atlas, 0, artwork.top, cardSize, artwork.height, 0, 0, cardSize, height);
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
  }
  if (card.invertBody) {
    ctx.save();
    ctx.globalCompositeOperation = "difference";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, headerHeight, cardSize, height);
    ctx.restore();
  }
  return dark;
}

type CardLayouts = {
  atlas: CanvasImageSource;
  header?: Pick<Card, "title" | "subtitle" | "ribbon" | "alignment" | "layout"> & { measured: ReturnType<typeof layoutHeader> };
  body?: { options: BodyLayoutOptions; measured: ReturnType<typeof positionBody> };
  footer?: { text: string; alignment: Card["alignment"]; recipe: boolean; lines: Run[][] };
  armorBonus?: { text: string; value: string; lines: Run[][] };
};

// Canvas text measurements depend on the context and the fonts loaded with the atlas.
const layoutCache = new WeakMap<CanvasRenderingContext2D, CardLayouts>();

function getBodyLayout(ctx: CanvasRenderingContext2D, layouts: CardLayouts, options: BodyLayoutOptions) {
  const previous = layouts.body;
  const fields = Object.keys(options) as (keyof BodyLayoutOptions)[];
  if (previous && fields.every((field) => previous.options[field] === options[field])) return previous.measured;

  const measured = positionBody(ctx, options);
  layouts.body = { options, measured };
  return measured;
}

function drawBody(ctx: CanvasRenderingContext2D, card: Card, body: ReturnType<typeof positionBody>, lightText: boolean) {
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.beginPath();
  ctx.rect(bodyPadding, 0, cardSize - 2 * bodyPadding, cardSize);
  ctx.clip();
  ctx.strokeStyle = lightText ? "#000e" : "#fffe";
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
          if (isFill) drawInlineIconLabel(ctx, run, run.x, row.y, lightText ? "#000" : "#fff");
        }
      }
    } else if (row.kind === "rule" || (row.kind === "edge" && card.edgeRules)) {
      ctx.fillStyle = lightText ? "#f5f0fa50" : "#131b2018";
      const top = Math.max(row.y - dividerThickness / 2, body.top);
      const bottom = Math.min(row.y + dividerThickness / 2, body.bottom);
      if (bottom > top) ctx.fillRect(dividerMargin, top, cardSize - 2 * dividerMargin, bottom - top);
    }
  }

  ctx.restore();
}

const standardFooterStyle = {
  width: footerTextWidth,
  textFont: headingFont,
  format: (segment: InlineSegment) => formatInlineRun(segment, segment.kind === "icon" ? 35 : footerWrapSize, "Silverado", 0),
};

const recipeFooterStyle: typeof standardFooterStyle = {
  width: cardSize - dividerMargin - recipeFooterLeftPadding - bodyPadding,
  textFont: amplitudeFont,
  format: (segment) => formatInlineRun(segment, segment.kind === "icon" ? 26 : 31, "Amplitude", 0),
};

const armorLocationIconSize = 43;
const armorLocationStyle: typeof standardFooterStyle = {
  width: footerTextWidth,
  textFont: amplitudeFont,
  format: (segment) => {
    if (segment.kind === "em") {
      const [icon, ...rest] = parseInline(segment.value);
      if (icon?.kind === "icon" && icon.value.startsWith("hit-") && !rest.length) {
        return { ...formatInlineRun(icon, armorLocationIconSize, "Amplitude", 0), muted: true };
      }
    }
    const spacing = segment.kind === "text" && /^\s+$/u.test(segment.value) ? 1 : 0;
    return formatInlineRun(segment, segment.kind === "icon" ? armorLocationIconSize : 30, "Amplitude", spacing);
  },
};

function footerWords(text: string, format: typeof standardFooterStyle.format) {
  const words: { runs: Run[]; gap: Run[] }[] = [];
  let word: Run[] | undefined;
  let gap: Run[] = [];
  for (const segment of parseInline(withTypographicQuotes(text.trim()))) {
    const run = format(segment);
    for (const part of run.text.split(/(\s+)/).filter(Boolean)) {
      const piece = { ...run, text: part };
      if (/^\s+$/.test(part)) {
        word = undefined;
        gap.push(piece);
      } else {
        if (!word) {
          word = [];
          words.push({ runs: word, gap });
          gap = [];
        }
        word.push(piece);
      }
    }
  }
  return words;
}

function isHeadingRun(run: Run) {
  return run.font.endsWith(headingFont);
}

function wrapFooterLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  alignment: Card["alignment"],
  { width, textFont, format }: typeof standardFooterStyle,
) {
  const words = footerWords(text, format);
  if (!words.length) return [[]];

  ctx.save();
  const widthOf = (runs: Run[]) =>
    runs.reduce((width, run) => {
      setFont(ctx, run);
      return width + ctx.measureText(run.text).width;
    }, 0);
  const parts = words.flatMap(({ runs, gap }) => {
    const chunks = widthOf(runs) <= width ? [{ runs }] : splitWord(ctx, { runs }, width);
    return chunks.map(({ runs }, index) => ({ runs, gap: index === 0 ? gap : [] }));
  });
  const lineOf = (start: number, end: number) => {
    const line: Run[] = [];
    for (let index = start; index < end; index++) {
      const { runs, gap } = parts[index];
      for (const run of index === start ? runs : [...gap, ...runs]) {
        const last = line.at(-1);
        if (last?.font === run.font && last.spacing === run.spacing && run.font.endsWith(textFont)) {
          last.text += run.text;
        } else {
          line.push({ ...run });
        }
      }
    }
    return line;
  };
  const ends = chooseLineEnds(parts.length, { width, alignment }, (start, end) => widthOf(lineOf(start, end)));
  ctx.restore();
  return ends.map((end, index) => lineOf(ends[index - 1] ?? 0, end));
}

function drawFooterText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth = footerTextWidth) {
  const runs = text.split(/((?:[Uu](?!\p{M}))+)/u);
  if (runs.length === 1 || /\p{Bidi_Control}/u.test(text)) {
    ctx.fillText(text, x, y, maxWidth);
    return;
  }

  const width = ctx.measureText(text).width;
  const fittedWidth = Math.min(width, maxWidth);
  ctx.save();
  ctx.translate(ctx.textAlign === "center" ? x - fittedWidth / 2 : x, 0);
  if (width > fittedWidth) ctx.scale(fittedWidth / width, 1);
  ctx.textAlign = "left";

  let prefix = "";
  for (const [index, run] of runs.entries()) {
    if (!run) continue;
    // Include the next glyph when measuring the prefix so pair kerning crosses the split.
    const first = run.match(/^.\p{M}*/su)![0];
    const left = prefix ? ctx.measureText(prefix + first).width - ctx.measureText(first).width : 0;
    // Silverado's U and u extend one pixel below the baseline at the footer size.
    ctx.fillText(run, left, y - (index % 2));
    prefix += run;
  }
  ctx.restore();
}

function drawFooterLine(ctx: CanvasRenderingContext2D, { runs, x, y }: { runs: Run[]; x: number; y: number }, displayFont = footerFont) {
  if (!runs.length) return;
  ctx.save();
  const measured = runs.map((run) => {
    const heading = isHeadingRun(run);
    const display = heading ? { ...run, font: run.font.replace(footerWrapFont, displayFont) } : run;
    setFont(ctx, display);
    return { run: display, width: ctx.measureText(display.text).width, heading };
  });
  if (measured.length === 1 && measured[0].heading) {
    drawFooterText(ctx, measured[0].run.text, x, y);
    ctx.restore();
    return;
  }
  const width = measured.reduce((total, run) => total + run.width, 0);
  const fittedWidth = Math.min(width, footerTextWidth);
  ctx.translate(ctx.textAlign === "center" ? x - fittedWidth / 2 : x, 0);
  if (width > fittedWidth) ctx.scale(fittedWidth / width, 1);
  ctx.textAlign = "left";
  const opacity = ctx.globalAlpha;
  let left = 0;
  for (const { run, width, heading } of measured) {
    setFont(ctx, run);
    ctx.globalAlpha = run.muted ? opacity * 0.3 : opacity;
    if (heading) {
      drawFooterText(ctx, run.text, left, y, width);
    } else {
      ctx.fillText(run.text, left, y);
      drawInlineIconLabel(ctx, run, left, y, "#000");
    }
    left += width;
  }
  ctx.restore();
}

function clipToCardContent(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.rect(0, 0, cardSize, bottomBleedStart);
  ctx.clip();
}

function drawFooter(ctx: CanvasRenderingContext2D, footer: ReturnType<typeof layoutCard>["footer"]) {
  const { top, lines, align, font } = footer;
  ctx.fillStyle = "#e8eded";
  ctx.fillRect(0, top, cardSize, 3);
  ctx.fillStyle = "#636061df";
  ctx.fillRect(0, top, cardSize, 2);
  ctx.fillStyle = "#363636c5";
  ctx.fillRect(0, top + 2, cardSize, 1);
  ctx.fillStyle = "#383838";
  ctx.fillRect(0, top + 3, cardSize, cardSize - top - 3);
  ctx.save();
  clipToCardContent(ctx);
  ctx.fillStyle = "#fff";
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  for (const line of lines) {
    drawFooterLine(ctx, line, font);
  }
  ctx.restore();
}

function drawRecipeFooter(ctx: CanvasRenderingContext2D, { top, lines }: { top: number; lines: Run[][] }) {
  const height = recipeFooterHeight + recipeFooterTop - top;
  const gold = "#d2b52b";
  ctx.save();
  clipToCardContent(ctx);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  let contentWidth = 0;
  const measuredLines = lines.map((runs) => {
    let advance = 0;
    return runs.map((run) => {
      setFont(ctx, run);
      const ink = ctx.measureText(run.text);
      const icon = !run.font.endsWith(amplitudeFont);
      const x = icon ? advance - 1 : advance;
      advance += ink.width;
      contentWidth = Math.max(contentWidth, advance, x + ink.actualBoundingBoxRight + 0.5);
      // Keep text on a fixed baseline as glyph heights change. Center each icon by its ink.
      const baseline = icon ? (ink.actualBoundingBoxAscent - ink.actualBoundingBoxDescent) / 2 : 9;
      return { run, icon, x, baseline };
    });
  });
  const bannerWidth = Math.max(140, contentWidth + recipeFooterLeftPadding + bodyPadding);

  ctx.fillStyle = gold;
  ctx.beginPath();
  ctx.roundRect(cardSize - bannerWidth, top, bannerWidth, height, [recipeFooterHeight / 2, 0, 0, recipeFooterHeight / 2]);
  ctx.fill();

  ctx.translate(cardSize - bannerWidth + recipeFooterLeftPadding, top + recipeFooterHeight / 2);
  for (const [index, line] of measuredLines.entries()) {
    for (const { run, icon, x, baseline } of line) {
      setFont(ctx, run);
      const y = index * recipeFooterLineHeight + baseline;
      ctx.fillStyle = ctx.strokeStyle = icon ? "#4b4124" : "#584b27";
      if (icon) {
        ctx.lineWidth = 1;
        ctx.strokeText(run.text, x, y);
      }
      ctx.fillText(run.text, x, y);
      drawInlineIconLabel(ctx, run, x, y, gold);
    }
  }
  ctx.restore();
}

function drawArmorShield(ctx: CanvasRenderingContext2D, atlas: CanvasImageSource, shieldY: number) {
  const { top, width, height } = armorShield;
  ctx.save();
  ctx.translate((cardSize - width) / 2, shieldY);

  // Continue the three cropped leaf contours from two pixels inside each atlas edge.
  const tips = new Path2D();
  tips.moveTo(3, 35.7);
  tips.quadraticCurveTo(0.5, 35.2, -1.5, 35.9);
  tips.quadraticCurveTo(1, 36.6, 2.8, 38.7);
  tips.moveTo(3, 45.5);
  tips.bezierCurveTo(-0.5, 45.8, -2, 48, -2.5, 52.3);
  tips.quadraticCurveTo(0, 49.8, 3, 49.7);
  tips.moveTo(3, 64);
  tips.bezierCurveTo(-1.5, 66.7, -2, 71.6, 3, 74.2);
  ctx.fillStyle = "#e5e5e5";
  ctx.strokeStyle = "#606060";
  ctx.lineWidth = 1.35;
  for (const side of [0, width]) {
    ctx.save();
    ctx.translate(side, 0);
    if (side) ctx.scale(-1, 1);
    ctx.fill(tips);
    ctx.stroke(tips);
    ctx.restore();
  }

  // Trim the faint lines in the outer pixel of the sprite around the leaves and rim.
  const outline = new Path2D();
  outline.rect(2, 1, width - 4, height - 2);
  outline.rect(7, 0, 19, 1);
  outline.rect(97, 0, 21, 1);
  outline.rect(34, height - 1, 60, 1);
  ctx.clip(outline);
  ctx.drawImage(atlas, 0, top, width, height, 0, 0, width, height);
  ctx.restore();
}

function drawArmorBonus(
  ctx: CanvasRenderingContext2D,
  atlas: CanvasImageSource,
  { value, lines, shieldY }: { value: string; lines: Run[][]; shieldY: number },
  lightText: boolean,
) {
  const center = cardSize / 2;
  ctx.save();
  clipToCardContent(ctx);
  // The shield artwork has a transparent center over its original black backing.
  ctx.fillStyle = "#000";
  ctx.fillRect(center - 34, shieldY + 15, 68, 76);
  drawArmorShield(ctx, atlas, shieldY);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff";
  const sign = value.match(/^[+\-−](?=\s*\S)/u)?.[0] ?? "";
  const amount = value.slice(sign.length).trimStart();
  const signFont = { font: `27px ${amplitudeFont}`, spacing: "0px" };
  setFont(ctx, signFont);
  const signWidth = ctx.measureText(sign).width;
  setFont(ctx, { font: `52px ${amplitudeFont}`, spacing: "0px" });
  const amountWidth = ctx.measureText(amount).width;
  ctx.save();
  ctx.translate(center, shieldY + 50);
  ctx.scale(Math.min(1, 60 / (signWidth + amountWidth || 1)), 1);
  ctx.fillText(amount, signWidth / 2, 0);
  if (sign) {
    setFont(ctx, signFont);
    ctx.fillText(sign, -amountWidth / 2, 0);
  }
  ctx.restore();

  ctx.fillStyle = lightText ? "#fff" : "#232020";
  for (const [index, runs] of lines.entries()) {
    drawFooterLine(ctx, {
      runs,
      x: center,
      y: shieldY + armorShield.height + armorBonusGeometry.locationGap + (index + 0.5) * armorBonusGeometry.locationLineHeight,
    });
  }
  ctx.restore();
}

function layoutArmorBonus(
  ctx: CanvasRenderingContext2D,
  card: Card,
  layouts: CardLayouts,
  {
    bodyStart,
    bodyVerticalPadding,
    footerSpace,
    bodyBottom,
  }: { bodyStart: number; bodyVerticalPadding: number; footerSpace: boolean; bodyBottom: number },
) {
  const bonusText = card.layout === "armor-set" ? card.armorBonus?.trim() : undefined;
  if (!bonusText) return { armorBonus: undefined, armorBonusOverflow: false, bodyTop: bodyStart, bodyBottom };

  if (layouts.armorBonus?.text !== bonusText) {
    const [value, ...locationLines] = bonusText.split(/\r\n?|\n/);
    const lines = locationLines.flatMap((line) => wrapFooterLine(ctx, line, "center", armorLocationStyle));
    layouts.armorBonus = { text: bonusText, value: value.trim(), lines };
  }
  const bonus = layouts.armorBonus;
  // The timing footer raises the bonus to leave room for the rules.
  const restingShieldTop = card.content.trim() ? armorBonusGeometry.shieldTop : armorBonusGeometry.shieldTopWithoutRules;
  const footerLift = footerSpace ? Math.round(((cardSize - bodyBottom) * armorBonusGeometry.footerLiftAtBase) / baseFooterHeight) : 0;
  const shieldY = Math.max(bodyStart + 6, restingShieldTop - footerLift);
  const bonusHeight = bonus.lines.length
    ? armorShield.height + armorBonusGeometry.locationGap + bonus.lines.length * armorBonusGeometry.locationLineHeight
    : armorShield.height;
  const rulesTop = shieldY + bonusHeight + armorBonusGeometry.rulesTopGap;
  const rulesBottom = footerSpace ? bodyBottom - armorBonusGeometry.rulesFooterGap : bodyBottom;
  const armorBonusOverflow = rulesTop > rulesBottom - 2 * bodyVerticalPadding;
  const armorBonus = !armorBonusOverflow ? { value: bonus.value, lines: bonus.lines, shieldY } : undefined;
  return {
    armorBonus,
    armorBonusOverflow,
    bodyTop: armorBonus ? rulesTop : bodyStart,
    bodyBottom: armorBonus ? rulesBottom : bodyBottom,
  };
}

function layoutFooter(
  ctx: CanvasRenderingContext2D,
  card: Card,
  layouts: CardLayouts,
  { bodyStart, bodyVerticalPadding }: { bodyStart: number; bodyVerticalPadding: number },
) {
  const footer = card.footer.trim();
  const recipe = card.layout === "crafting-recipe";
  if (layouts.footer?.text !== footer || layouts.footer.alignment !== card.alignment || layouts.footer.recipe !== recipe) {
    const style = recipe ? recipeFooterStyle : standardFooterStyle;
    const lines = footer ? footer.split(/\r\n?|\n/).flatMap((line) => wrapFooterLine(ctx, line, card.alignment, style)) : [];
    layouts.footer = { text: footer, alignment: card.alignment, recipe, lines };
  }
  const footerLines = layouts.footer.lines;
  const footerTop =
    (recipe ? recipeFooterTop : baseFooterTop) - Math.max(0, footerLines.length - 1) * (recipe ? recipeFooterLineHeight : footerLineHeight);
  const footerFits = footerTop >= bodyStart + 2 * bodyVerticalPadding;
  const hasFooter = footerFits && footerLines.length > 0;
  const reserveEmptyFooter = !footer && !!card.reserveFooterSpace;
  const footerSpace = hasFooter || reserveEmptyFooter;
  const bodyBottom = footerSpace ? Math.min(footerTop, bottomBleedStart) : bottomBleedStart;
  const backgroundBottom = hasFooter && !recipe ? footerTop : cardSize;
  const armor = card.layout === "armor-set";
  const align: CanvasTextAlign = card.alignment === "left" ? "left" : "center";
  const x = align === "left" ? dividerMargin : cardSize / 2;
  return {
    footerSpace,
    reserveEmptyFooter,
    bodyBottom,
    backgroundBottom,
    footerOverflow: !footerFits,
    footer: {
      visible: hasFooter && !recipe,
      top: footerTop,
      align,
      font: armor ? armorFooterFont : footerFont,
      lines: recipe ? [] : footerLines.map((runs, index) => ({ runs, x, y: footerTop + (armor ? 45 : 41) + index * footerLineHeight })),
    },
    recipeFooter: recipe && hasFooter ? { top: footerTop, lines: footerLines } : undefined,
  };
}

// Fonts must be ready before measuring. The atlas identity invalidates context-owned caches when assets reload.
export function layoutCard(ctx: CanvasRenderingContext2D, card: Card, atlas: CanvasImageSource) {
  const geometry = cardGeometry(card.layout);
  const { bodyVerticalPadding } = geometry;
  const headerHeight = hasCardHeader(card) ? geometry.headerHeight : 0;
  const bodyStart = headerHeight || bodyPadding;
  let layouts = layoutCache.get(ctx);
  if (layouts?.atlas !== atlas) {
    layouts = { atlas };
    layoutCache.set(ctx, layouts);
  }
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const headerOptions = { title: card.title, subtitle: card.subtitle, ribbon: card.ribbon, alignment: card.alignment, layout: card.layout };
  let cachedHeader = layouts.header;
  if (
    !cachedHeader ||
    (Object.keys(headerOptions) as (keyof typeof headerOptions)[]).some((key) => cachedHeader?.[key] !== headerOptions[key])
  ) {
    cachedHeader = { ...headerOptions, measured: layoutHeader(ctx, card) };
    layouts.header = cachedHeader;
  }
  const header = cachedHeader.measured;
  const { footer, recipeFooter, footerSpace, reserveEmptyFooter, bodyBottom, backgroundBottom, footerOverflow } = layoutFooter(
    ctx,
    card,
    layouts,
    {
      bodyStart,
      bodyVerticalPadding,
    },
  );
  const armor = card.layout === "armor-set";
  const {
    armorBonus,
    armorBonusOverflow,
    bodyTop,
    bodyBottom: rulesBottom,
  } = layoutArmorBonus(ctx, card, layouts, {
    bodyStart,
    bodyVerticalPadding,
    footerSpace,
    bodyBottom,
  });
  const body = getBodyLayout(ctx, layouts, {
    availableHeight: rulesBottom - bodyTop - 2 * bodyVerticalPadding,
    fitBottom: reserveEmptyFooter ? bottomBleedStart : undefined,
    bodyTop,
    layout: card.layout,
    content: card.content,
    typeface: card.typeface,
    alignment: card.alignment,
    textOutline: card.textOutline,
    edgeRules: armor && card.edgeRules,
    bodySizeStep: card.bodySizeStep,
    bodySize: card.bodySize,
    lineHeight: card.lineHeight,
    bodyOffset: card.bodyOffset,
    horizontalOffset: card.horizontalOffset,
    letterSpacing: card.letterSpacing,
    paragraphGap: bodyParagraphGap(card),
  });
  ctx.restore();
  return {
    header,
    headerHeight,
    body,
    footer,
    recipeFooter,
    armorBonus,
    backgroundBottom,
    diagnostics: {
      ...body.diagnostics,
      titleOverflow: header.title.overflow,
      subtitleOverflow: header.subtitle.overflow,
      footerOverflow,
      armorBonusOverflow,
      backgroundHeight: backgroundBottom - headerHeight,
    },
  };
}

export function drawCard(ctx: CanvasRenderingContext2D, card: Card, artwork: CardArtwork) {
  const { atlas } = artwork;
  const layout = layoutCard(ctx, card, atlas);
  ctx.clearRect(0, 0, cardSize, cardSize);
  if (layout.headerHeight) drawHeader(ctx, card, artwork, layout.header);
  const darkBackground = drawBodyBackground(ctx, card, artwork, layout.headerHeight, layout.backgroundBottom);
  const textColor = card.background === "Custom" ? card.bodyTextColor : "auto";
  const lightText = (textColor === "light" || (textColor === "auto" && darkBackground)) !== !!card.invertBody;
  if (layout.armorBonus) drawArmorBonus(ctx, atlas, layout.armorBonus, lightText);
  if (layout.recipeFooter) drawRecipeFooter(ctx, layout.recipeFooter);
  else if (layout.footer.visible) drawFooter(ctx, layout.footer);
  drawBody(ctx, card, layout.body, lightText);
  return layout.diagnostics;
}
