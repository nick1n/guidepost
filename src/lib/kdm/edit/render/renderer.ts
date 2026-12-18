import { parseInline, type InlineSegment } from "#lib/inline-markdown.ts";
import type { CardArtwork } from "./assets";
import { isDark, bodyParagraphGap, cardColor, cardSize, hasCardHeader, typographyValue, type Card } from "../model/card";
import {
  armorShield,
  armorBonusGeometry,
  armorTexture,
  armorWhiteTextureTop,
  baseFooterHeight,
  baseFooterTop,
  bleedMargin,
  bodyOutlineScale,
  bodyPadding,
  cardGeometry,
  dividerThickness,
  footerLineHeight,
  horizontalTextMargin,
  paperArtworkHeight,
} from "./geometry";
import {
  amplitudeFont,
  chooseLineEnds,
  drawInlineIconLabel,
  drawInlineHighlight,
  formatInlineRun,
  headingFont,
  positionBody,
  setFont,
  splitWord,
  withTypographicQuotes,
  type BodyLayoutOptions,
  type Run,
} from "./body-layout";
import {
  backgroundArtwork,
  backgroundArtworkHeight,
  recipeBackgroundColumns,
  recipeBackgroundHeight,
  recipeIndex,
} from "../model/backgrounds";
import { drawHeader, layoutHeader } from "./header";

const footerFont = `42px ${headingFont}`;
const footerWrapSize = 40;
const footerWrapFont = `${footerWrapSize}px ${headingFont}`;
const footerTextWidth = cardSize - 2 * bodyPadding;
const recipeFooterTop = 554;
const recipeFooterHeight = 45;
const recipeFooterLineHeight = 37;
const recipeFooterLeftPadding = 22;

function drawBodyBackground(
  ctx: CanvasRenderingContext2D,
  card: Card,
  { atlas, recipes }: CardArtwork,
  headerHeight: number,
  bottom: number,
) {
  const artwork = backgroundArtwork[card.background];
  const tile = recipeIndex.get(card.background);
  const height = bottom - headerHeight;
  const dark =
    card.background === "Black" || tile !== undefined || artwork !== undefined || (card.background === "Custom" && isDark(card.bodyColor));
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
  if (card.background === "Paper" || card.background === "Innovation") {
    ctx.drawImage(atlas, 0, 0, cardSize, Math.min(height, paperArtworkHeight), 0, headerHeight, cardSize, height);
    if (card.background === "Innovation") {
      ctx.save();
      ctx.fillStyle = "#f2e5bd80";
      ctx.fillRect(0, headerHeight, cardSize, height);
      ctx.restore();
    }
  } else if (card.background === "Armor set" || card.background === "Armor set (white)") {
    const top = card.background === "Armor set (white)" ? armorWhiteTextureTop : armorTexture.top;
    ctx.drawImage(atlas, 0, top, cardSize, Math.min(height, armorTexture.height), 0, headerHeight, cardSize, height);
  } else if (tile !== undefined && recipes) {
    const visibleHeight = Math.min(height, recipeBackgroundHeight);
    const sourceX = (tile % recipeBackgroundColumns) * cardSize;
    const sourceBottom = (Math.floor(tile / recipeBackgroundColumns) + 1) * recipeBackgroundHeight;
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
    const artworkHeight = bottom === cardSize ? backgroundArtworkHeight : height;
    ctx.drawImage(atlas, 0, artwork.top, cardSize, backgroundArtworkHeight, 0, (height - artworkHeight) / 2, cardSize, artworkHeight);
  } else if (artwork) {
    // Use the original artwork scale, cropping or extending below as the footer changes.
    const frameHeight = baseFooterTop - headerHeight;
    const scale = Math.max(1, frameHeight / (2 * Math.min(artwork.center, backgroundArtworkHeight - artwork.center)));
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
        backgroundArtworkHeight - tail,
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
  header?: Pick<Card, "title" | "subtitle" | "additionalText" | "ribbon" | "alignment" | "layout" | "bleedMargin"> & {
    measured: ReturnType<typeof layoutHeader>;
  };
  body?: { options: BodyLayoutOptions; measured: ReturnType<typeof positionBody> };
  footer?: { text: string; alignment: Card["alignment"]; recipe: boolean; lines: Run[][] };
  armorBonus?: { text: string; width: number; align: "left" | "center"; value: string; lines: Run[][] };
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

function drawTableBands(ctx: CanvasRenderingContext2D, body: ReturnType<typeof positionBody>, dividerColor: string, rowColor: string) {
  const {
    rows,
    diagnostics: { lineHeight },
  } = body;
  const dividerTop = (y: number) => Math.round(y - dividerThickness / 2);
  function band(start: number, end: number, color: string) {
    const top = Math.max(body.top, start);
    const bottom = Math.min(body.bottom, end);
    ctx.fillStyle = color;
    if (bottom > top) ctx.fillRect(0, top, cardSize, bottom - top);
  }

  // Use the divider's pixel edges for adjacent fills, including wrapped results.
  for (const [index, row] of rows.entries()) {
    if (row.kind === "table-rule") {
      const top = dividerTop(row.y);
      band(top, top + dividerThickness, dividerColor);
    } else if (row.kind === "line" && row.shaded) {
      const previous = rows[index - 1];
      const next = rows[index + 1];
      const previousDivider = previous?.kind === "table-padding" ? rows[index - 2] : undefined;
      const nextDivider = next?.kind === "table-padding" ? rows[index + 2] : undefined;
      const top =
        previousDivider?.kind === "table-rule"
          ? dividerTop(previousDivider.y) + dividerThickness
          : Math.round(previous?.kind === "table-padding" ? previous.top : row.y - lineHeight / 2);
      const bottom =
        nextDivider?.kind === "table-rule"
          ? dividerTop(nextDivider.y)
          : Math.round(next?.kind === "table-padding" ? next.bottom : row.y + lineHeight / 2);
      band(top, bottom, rowColor);
    }
  }
}

function drawBody(ctx: CanvasRenderingContext2D, card: Card, body: ReturnType<typeof positionBody>, lightText: boolean) {
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const margin = horizontalTextMargin(card);
  const parchment = card.background === "Innovation" && !lightText;
  const dividerColor = lightText ? "#f5f0fa50" : "#131b2018";
  // Near-black and off-white keep the stripes visible even at the extremes.
  const rowColor = lightText ? "#06090f60" : "#f7f7f780";
  drawTableBands(ctx, body, parchment ? "#b7aa86" : dividerColor, rowColor);
  clipToCardContent(ctx, typographyValue(card, "bleedMargin"), margin);
  ctx.strokeStyle = lightText ? "#000e" : "#fffe";
  ctx.lineWidth = body.diagnostics.size * bodyOutlineScale;
  ctx.lineJoin = "round";
  const darkInk = parchment ? "#1b1b19" : "#000";
  const textFill = lightText ? "#fff" : darkInk;
  const italicFill = lightText ? "#ccc" : "#333";
  // Draw all outlines before any fills so adjacent runs cannot cover each other with their strokes.
  const textPasses = card.textOutline ? [ctx.strokeText, ctx.fillText] : [ctx.fillText];
  for (const row of body.rows) {
    if (row.kind === "line") {
      for (const run of row.runs) {
        if (run.highlighted)
          drawInlineHighlight(ctx, run.x, row.y - body.diagnostics.lineHeight / 2, run.width, body.diagnostics.lineHeight);
      }
      for (const drawText of textPasses) {
        const isFill = drawText === ctx.fillText;
        for (const run of row.runs) {
          setFont(ctx, run);
          if (isFill) ctx.fillStyle = run.italic ? italicFill : textFill;
          drawText.call(ctx, run.text, run.x, row.y);
          if (isFill) drawInlineIconLabel(ctx, run, run.x, row.y, lightText ? "#000" : "#fff");
        }
      }
    } else if (row.kind === "rule" && row.label) {
      ctx.save();
      ctx.textAlign = "center";
      setFont(ctx, formatInlineRun({ kind: "text", value: row.label }, row.labelSize, card.typeface, 0));
      const width = Math.min(ctx.measureText(row.label).width, cardSize - 2 * margin - 3 * row.labelSize);
      const remaining = cardSize - 2 * margin - width - row.labelSize;
      const leftRule = card.alignment === "left" ? Math.min(36, remaining / 2) : remaining / 2;
      const rightRule = remaining - leftRule;
      ctx.fillStyle = textFill;
      ctx.fillText(row.label, margin + leftRule + (width + row.labelSize) / 2, row.y, width);
      ctx.fillStyle = dividerColor;
      ctx.fillRect(margin, row.y - dividerThickness / 2, leftRule, dividerThickness);
      ctx.fillRect(cardSize - margin - rightRule, row.y - dividerThickness / 2, rightRule, dividerThickness);
      ctx.restore();
    } else if (row.kind === "rule" || (row.kind === "edge" && card.edgeRules)) {
      ctx.fillStyle = dividerColor;
      const top = Math.max(row.y - dividerThickness / 2, body.top);
      const bottom = Math.min(row.y + dividerThickness / 2, body.bottom);
      if (bottom > top) ctx.fillRect(margin, top, cardSize - 2 * margin, bottom - top);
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
  width: footerTextWidth,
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
        return { ...formatInlineRun(icon, armorLocationIconSize, "Amplitude", 0), highlighted: segment.highlighted, muted: true };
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
        if (
          last?.font === run.font &&
          last.highlighted === run.highlighted &&
          last.spacing === run.spacing &&
          run.font.endsWith(textFont)
        ) {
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

function drawFooterText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number) {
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

function measureFooterRuns(ctx: CanvasRenderingContext2D, runs: Run[]) {
  return runs.map((run) => {
    const heading = isHeadingRun(run);
    const display = heading ? { ...run, font: run.font.replace(footerWrapFont, footerFont) } : run;
    setFont(ctx, display);
    return { run: display, width: ctx.measureText(display.text).width, heading };
  });
}

function drawFooterLine(ctx: CanvasRenderingContext2D, { runs, x, y }: { runs: Run[]; x: number; y: number }, sharedScale?: number) {
  if (!runs.length) return;
  ctx.save();
  const measured = measureFooterRuns(ctx, runs);
  const width = measured.reduce((total, run) => total + run.width, 0);
  const scale = sharedScale ?? armorLocationStyle.width / Math.max(armorLocationStyle.width, width);
  ctx.translate(ctx.textAlign === "center" ? x - (width * scale) / 2 : x, 0);
  if (scale < 1) ctx.scale(scale, 1);
  ctx.textAlign = "left";
  const opacity = ctx.globalAlpha;
  let left = 0;
  for (const { run, width, heading } of measured) {
    setFont(ctx, run);
    if (run.highlighted) {
      ctx.globalAlpha = opacity;
      drawInlineHighlight(ctx, left, y - footerLineHeight / 2, width, footerLineHeight);
    }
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

function clipToCardContent(ctx: CanvasRenderingContext2D, margin: number, horizontalMargin = margin) {
  ctx.beginPath();
  ctx.rect(horizontalMargin, margin, cardSize - 2 * horizontalMargin, cardSize - 2 * margin);
  ctx.clip();
}

function drawFooter(ctx: CanvasRenderingContext2D, footer: ReturnType<typeof layoutCard>["footer"], margin: number) {
  const { top, lines, align } = footer;
  const footerTextWidth = cardSize - 2 * margin;
  ctx.fillStyle = "#e8eded";
  ctx.fillRect(0, top, cardSize, 3);
  ctx.fillStyle = "#636061df";
  ctx.fillRect(0, top, cardSize, 2);
  ctx.fillStyle = "#363636c5";
  ctx.fillRect(0, top + 2, cardSize, 1);
  ctx.fillStyle = "#383838";
  ctx.fillRect(0, top + 3, cardSize, cardSize - top - 3);
  ctx.save();
  clipToCardContent(ctx, margin);
  ctx.fillStyle = "#fff";
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  const widest = Math.max(
    footerTextWidth,
    ...lines.map(({ runs }) => measureFooterRuns(ctx, runs).reduce((sum, run) => sum + run.width, 0)),
  );
  const scale = footerTextWidth / widest;
  for (const line of lines) {
    drawFooterLine(ctx, line, scale);
  }
  ctx.restore();
}

function drawRecipeFooter(
  ctx: CanvasRenderingContext2D,
  { top, height, lines, color }: NonNullable<ReturnType<typeof layoutCard>["recipeFooter"]>,
  margin: number,
  horizontalMargin: number,
) {
  const dark = isDark(color);
  ctx.save();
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
      return { run, icon, x, baseline, width: ink.width };
    });
  });
  const maxContentWidth = cardSize - 2 * horizontalMargin;
  const scale = maxContentWidth / Math.max(maxContentWidth, contentWidth);
  const bannerWidth = Math.max(140 - margin, contentWidth * scale + recipeFooterLeftPadding) + horizontalMargin;

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(cardSize - bannerWidth, top, bannerWidth, height, [recipeFooterHeight / 2, 0, 0, recipeFooterHeight / 2]);
  ctx.fill();

  clipToCardContent(ctx, margin, horizontalMargin);
  ctx.translate(cardSize - bannerWidth + recipeFooterLeftPadding, top + recipeFooterHeight / 2);
  if (scale < 1) ctx.scale(scale, 1);
  for (const [index, line] of measuredLines.entries()) {
    for (const { run, icon, x, baseline, width } of line) {
      if (run.highlighted) drawInlineHighlight(ctx, x, (index - 0.5) * recipeFooterLineHeight, width, recipeFooterLineHeight);
      setFont(ctx, run);
      const y = index * recipeFooterLineHeight + baseline;
      const ink = icon ? "#4b4124" : "#584b27";
      ctx.fillStyle = ctx.strokeStyle = dark ? "#fff" : ink;
      if (icon) {
        ctx.lineWidth = 1;
        ctx.strokeText(run.text, x, y);
      }
      ctx.fillText(run.text, x, y);
      drawInlineIconLabel(ctx, run, x, y, color);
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
  { value, lines, shieldY, align }: NonNullable<ReturnType<typeof layoutCard>["armorBonus"]>,
  lightText: boolean,
  margin: number,
) {
  const center = cardSize / 2;
  ctx.save();
  clipToCardContent(ctx, margin);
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
  ctx.textAlign = align;
  for (const [index, runs] of lines.entries()) {
    drawFooterLine(ctx, {
      runs,
      x: align === "left" ? margin : center,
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
  const bonusText = card.layout === "armor-set" ? card.additionalText?.trim() : undefined;
  if (!bonusText) return { armorBonus: undefined, armorBonusOverflow: false, bodyTop: bodyStart, bodyBottom };

  const width = cardSize - 2 * typographyValue(card, "bleedMargin");
  const align = card.alignment === "left" ? "left" : "center";
  if (layouts.armorBonus?.text !== bonusText || layouts.armorBonus.width !== width || layouts.armorBonus.align !== align) {
    const [value, ...locationLines] = bonusText.split(/\r\n?|\n/);
    const lines = locationLines.flatMap((line) => wrapFooterLine(ctx, line, align, { ...armorLocationStyle, width }));
    layouts.armorBonus = { text: bonusText, width, align, value: value.trim(), lines };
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
  const armorBonus = !armorBonusOverflow ? { value: bonus.value, lines: bonus.lines, align: bonus.align, shieldY } : undefined;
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
    const lines = footer ? footer.split(/\r\n?|\n/).map((line) => parseInline(withTypographicQuotes(line.trim())).map(style.format)) : [];
    layouts.footer = { text: footer, alignment: card.alignment, recipe, lines };
  }
  const footerLines = layouts.footer.lines;
  const margin = typographyValue(card, "bleedMargin");
  const bodyBleedStart = cardSize - margin;
  const extraRows = Math.max(0, footerLines.length - 1);
  const recipeHeight = recipeFooterHeight + extraRows * recipeFooterLineHeight;
  const footerTop = recipe
    ? Math.min(recipeFooterTop + recipeFooterHeight, bodyBleedStart) - recipeHeight
    : baseFooterTop - Math.max(0, margin - bleedMargin) - extraRows * footerLineHeight;
  const footerFits = footerTop >= bodyStart + 2 * bodyVerticalPadding;
  const hasFooter = footerFits && footerLines.length > 0;
  const reserveEmptyFooter = !footer && !!card.reserveFooterSpace;
  const footerSpace = hasFooter || reserveEmptyFooter;
  const bodyBottom = footerSpace ? Math.min(footerTop, bodyBleedStart) : bodyBleedStart;
  const backgroundBottom = hasFooter && !recipe ? footerTop : cardSize;
  const align: CanvasTextAlign = card.alignment === "left" ? "left" : "center";
  const x = align === "left" ? margin : cardSize / 2;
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
      lines: recipe ? [] : footerLines.map((runs, index) => ({ runs, x, y: footerTop + 41 + index * footerLineHeight })),
    },
    recipeFooter:
      recipe && hasFooter ? { top: footerTop, height: recipeHeight, lines: footerLines, color: cardColor(card, "accentColor") } : undefined,
  };
}

// Fonts must be ready before measuring. The atlas identity invalidates context-owned caches when assets reload.
export function layoutCard(ctx: CanvasRenderingContext2D, card: Card, atlas: CanvasImageSource) {
  const { bodyVerticalPadding } = cardGeometry(card.layout);
  let layouts = layoutCache.get(ctx);
  if (layouts?.atlas !== atlas) {
    layouts = { atlas };
    layoutCache.set(ctx, layouts);
  }
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const headerOptions = {
    bleedMargin: card.bleedMargin,
    title: card.title,
    subtitle: card.subtitle,
    additionalText: card.additionalText,
    ribbon: card.ribbon,
    alignment: card.alignment,
    layout: card.layout,
  };
  let cachedHeader = layouts.header;
  if (
    !cachedHeader ||
    (Object.keys(headerOptions) as (keyof typeof headerOptions)[]).some((key) => cachedHeader?.[key] !== headerOptions[key])
  ) {
    cachedHeader = { ...headerOptions, measured: layoutHeader(ctx, card) };
    layouts.header = cachedHeader;
  }
  const header = cachedHeader.measured;
  const headerHeight = hasCardHeader(card) ? header.height : 0;
  const backgroundTop = card.layout === "innovation-action" ? 0 : (header.separator?.top ?? headerHeight);
  const bodyStart = Math.max(headerHeight, typographyValue(card, "bleedMargin"));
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
    fitBottom: reserveEmptyFooter ? cardSize - typographyValue(card, "bleedMargin") : undefined,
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
    bleedMargin: card.bleedMargin,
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
    backgroundTop,
    backgroundBottom,
    diagnostics: {
      ...body.diagnostics,
      titleOverflow: header.title.overflow,
      subtitleOverflow: header.subtitle.overflow || !!header.secondSubtitle?.overflow,
      footerOverflow,
      armorBonusOverflow,
      backgroundHeight: backgroundBottom - backgroundTop,
    },
  };
}

export function drawCard(ctx: CanvasRenderingContext2D, card: Card, artwork: CardArtwork) {
  const { atlas } = artwork;
  const layout = layoutCard(ctx, card, atlas);
  ctx.clearRect(0, 0, cardSize, cardSize);
  const darkBackground = drawBodyBackground(ctx, card, artwork, layout.backgroundTop, layout.backgroundBottom);
  const textColor = card.background === "Custom" ? card.bodyTextColor : "auto";
  const lightText = (textColor === "light" || (textColor === "auto" && darkBackground)) !== !!card.invertBody;
  if (layout.headerHeight) drawHeader(ctx, card, artwork, layout.header, lightText);
  const margin = typographyValue(card, "bleedMargin");
  if (layout.armorBonus) drawArmorBonus(ctx, atlas, layout.armorBonus, lightText, margin);
  if (layout.recipeFooter) drawRecipeFooter(ctx, layout.recipeFooter, margin, horizontalTextMargin(card));
  else if (layout.footer.visible) drawFooter(ctx, layout.footer, margin);
  drawBody(ctx, card, layout.body, lightText);
  return layout.diagnostics;
}
