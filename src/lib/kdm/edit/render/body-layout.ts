import { KD_ICONS, type KdIconName } from "#lib/constants.ts";
import { clamp } from "#lib/helpers.ts";
import { parseInline, type InlineSegment } from "#lib/inline-markdown.ts";
import { parseMarkdown } from "#lib/markdown.ts";
import { bodySizeForPreset, bodySizeSteps, bodyTypography, cardSize, typographyValue, type BodySize, type Card } from "../model/card";
import { bodyOutlineScale, cardGeometry, dividerThickness, horizontalTextMargin } from "./geometry";

export const headingFont = '"Card Silverado Medium", "Times New Roman", serif';
export const amplitudeFont = '"Card Amplitude", Arial, sans-serif';
const inlineFonts = {
  Amplitude: amplitudeFont,
  Nimbus: '"Card Nimbus", Arial, sans-serif',
  Arial: "Arial, sans-serif",
  Silverado: headingFont,
};
export function withTypographicQuotes(text: string) {
  // Silverado's straight quotes have wide side bearings.
  return text
    .replace(/([\p{L}\p{M}\p{N}])'/gu, "$1’")
    .replace(/(^|[\s\p{Ps}\p{Pd}])"(?=\S)/gu, "$1“")
    .replace(/"/g, "”");
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

type IconLabel = NonNullable<Extract<InlineSegment, { kind: "icon" }>["label"]>;
export type Run = {
  highlighted?: boolean;
  text: string;
  font: string;
  spacing: string;
  italic?: boolean;
  iconLabel?: IconLabel;
  muted?: boolean;
};
type MeasuredRun = Run & { width: number };
type Word = { runs: Run[]; width: number; space?: MeasuredRun };
type BodyRow =
  | {
      kind: "line";
      runs: (MeasuredRun & { x: number })[];
      width: number;
      fixedLeft?: number;
      shaded?: boolean;
      inkLeft: number;
      inkRight: number;
      inkTop: number;
      inkBottom: number;
    }
  | { kind: "rule"; label?: string; labelSize: number }
  | { kind: "gap" | "edge" | "table-rule" | "table-padding" };
type WrappedLine = { kind: "line"; words: Word[]; start: number; end: number };
type TableLine = { kind: "table-line"; shaded: boolean; columns: { line: WrappedLine; x: number }[]; left: number };
type WrappedRow = WrappedLine | TableLine | Exclude<BodyRow, { kind: "line" }>;
type BodyBlock =
  | { kind: "paragraph"; lines: InlineSegment[][] }
  | { kind: "table"; rows: [InlineSegment[], InlineSegment[]][] }
  | { kind: "rule"; label?: string };

function parseBody(content: string) {
  const blocks: BodyBlock[] = [];
  for (const block of parseMarkdown(content, "paragraphs")) {
    if (block.kind === "rule") {
      blocks.push(block);
      continue;
    }
    let previous: BodyBlock | undefined;
    for (const line of block.text.split("\n")) {
      const cells = /^\|([^|]+)\|([^|]+)\|$/.exec(line);
      if (cells && cells[1].trim() && cells[2].trim()) {
        if (previous?.kind !== "table") {
          previous = { kind: "table", rows: [] };
          blocks.push(previous);
        }
        previous.rows.push([parseInline(cells[1].trim()), parseInline(cells[2].trim())]);
      } else {
        if (previous?.kind !== "paragraph") {
          previous = { kind: "paragraph", lines: [] };
          blocks.push(previous);
        }
        previous.lines.push(parseInline(line));
      }
    }
  }
  return blocks;
}

export function setFont(ctx: CanvasRenderingContext2D, { font, spacing }: Pick<Run, "font" | "spacing">) {
  ctx.font = font;
  ctx.letterSpacing = spacing;
}

export function drawInlineIconLabel(ctx: CanvasRenderingContext2D, run: Run, x: number, y: number, color: string) {
  const label = run.iconLabel;
  if (!label) return;

  const glyph = ctx.measureText(run.text);
  const width = glyph.actualBoundingBoxLeft + glyph.actualBoundingBoxRight;
  const height = glyph.actualBoundingBoxAscent + glyph.actualBoundingBoxDescent;
  const centerX = x + (glyph.actualBoundingBoxRight - glyph.actualBoundingBoxLeft) / 2;
  const centerY = y - glyph.actualBoundingBoxAscent + height / 2;
  const numeric = "num" in label;
  ctx.save();
  ctx.font = `${height * 0.62}px Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(numeric ? String(label.num) : label.text, centerX, centerY - (numeric ? height * 0.12 : 0), width * 0.74);
  ctx.restore();
}

function runWidth(ctx: CanvasRenderingContext2D, run: Run) {
  setFont(ctx, run);
  return ctx.measureText(run.text).width;
}

function inlineIconScale(name: KdIconName) {
  if (name === "deck" || name.startsWith("deck-")) return 0.8;
  return name === "story" ? 1.25 : 1;
}

export function drawInlineHighlight(ctx: CanvasRenderingContext2D, x: number, top: number, width: number, height: number) {
  const fill = ctx.fillStyle;
  ctx.fillStyle = "#f5c24466";
  ctx.fillRect(x, top, width, height);
  ctx.fillStyle = fill;
}

export function formatInlineRun(segment: InlineSegment, size: number, typeface: keyof typeof inlineFonts, letterSpacing: number): Run {
  if (segment.kind === "icon") {
    const run = {
      highlighted: segment.highlighted,
      text: KD_ICONS[segment.value],
      font: `${size * inlineIconScale(segment.value)}px "KD Icons"`,
      spacing: "0px",
    };
    return segment.label ? { ...run, iconLabel: segment.label } : run;
  }
  const strong = segment.kind === "strong";
  const italic = segment.kind === "em";
  const font = `${italic ? "italic " : ""}${strong ? 700 : 400} ${size}px ${inlineFonts[typeface]}`;
  // The source templates use wider, heavier emphasis than the browser's synthetic bold face.
  const spacing = `${letterSpacing + (strong ? size / 36 : 0)}px`;
  return { text: segment.value, font, spacing, italic, highlighted: segment.highlighted };
}

function measureWords(ctx: CanvasRenderingContext2D, segments: InlineSegment[], style: BodyStyle, spaceWidths: Map<string, number>) {
  const { size, typeface, letterSpacing } = style;
  const words: Word[] = [];
  let word: Word | undefined;
  let highlightedGap: boolean | undefined;
  for (const segment of segments) {
    const icon = segment.kind === "icon";
    const run = formatInlineRun(segment, size, typeface, letterSpacing);
    const parts = icon ? [run.text] : run.text.split(/(\s+)/).filter(Boolean);
    for (const text of parts) {
      if (!icon && /^\s+$/.test(text)) {
        word = undefined;
        highlightedGap = segment.highlighted;
        continue;
      }

      // Only whitespace opens a new word, so markup boundaries cannot strand punctuation.
      if (!word) {
        const gap = icon ? formatInlineRun({ kind: "text", value: " " }, size, typeface, letterSpacing) : { ...run, text: " " };
        let space: MeasuredRun | undefined;
        if (words.length) {
          const key = `${gap.font}|${gap.spacing}`;
          let width = spaceWidths.get(key);
          if (width === undefined) {
            width = runWidth(ctx, gap);
            spaceWidths.set(key, width);
          }
          space = { ...gap, width, highlighted: highlightedGap };
        }
        word = { runs: [], width: 0, space };
        words.push(word);
      }
      const part = { ...run, text };
      word.runs.push(part);
      word.width += runWidth(ctx, part);
    }
  }
  const groups: Word[] = [];
  for (const [index, word] of words.entries()) {
    const next = words[index + 1];
    const space = next?.space;
    if (
      space &&
      /^[+\-−]?\d+(?:[.,]\d+)?$/.test(word.runs.map(({ text }) => text).join("")) &&
      /^\p{L}/u.test(next.runs[0].text) &&
      word.width + space.width + next.width <= style.width
    ) {
      // Treat the amount and its label as one wrap unit, even across inline formatting.
      next.runs = [...word.runs, space, ...next.runs];
      next.width += word.width + space.width;
      next.space = word.space;
    } else {
      groups.push(word);
    }
  }
  return groups.flatMap((word) => (word.width > style.width ? splitWord(ctx, word, style.width) : word));
}

export function splitWord(ctx: CanvasRenderingContext2D, word: Pick<Word, "runs" | "space">, widthLimit: number) {
  const chunks: Word[] = [];
  let chunk: Word = { runs: [], width: 0, space: word.space };
  for (const run of word.runs) {
    setFont(ctx, run);
    let text = "";
    for (const { segment } of graphemes.segment(run.text)) {
      if ((text || chunk.runs.length) && chunk.width + ctx.measureText(text + segment).width > widthLimit) {
        if (text) {
          chunk.runs.push({ ...run, text });
          chunk.width += ctx.measureText(text).width;
        }
        chunks.push(chunk);
        chunk = { runs: [], width: 0 };
        text = "";
      }
      text += segment;
    }
    chunk.runs.push({ ...run, text });
    chunk.width += ctx.measureText(text).width;
  }
  return [...chunks, chunk];
}

export function chooseLineEnds(
  count: number,
  { width, alignment }: Pick<BodyStyle, "width" | "alignment">,
  widthOf: (start: number, end: number) => number,
) {
  const fitLine = (start: number) => {
    let end = start + 1;
    while (end < count && widthOf(start, end + 1) <= width) end++;
    return end;
  };
  if (fitLine(0) === count) return [count];

  if (alignment === "center") {
    const ends: number[] = [];
    let end = 0;
    while (end < count) {
      end = fitLine(end);
      ends.push(end);
    }
    return ends;
  }

  // Record how far a line can reach and the minimum number of lines for each suffix.
  const limits = new Uint32Array(count);
  const lineCounts = new Uint32Array(count + 1);
  for (let start = count - 1; start >= 0; start--) {
    const end = fitLine(start);
    limits[start] = end;
    lineCounts[start] = 1 + lineCounts[end];
  }

  const lineCount = lineCounts[0];
  const breaks = Array.from({ length: lineCount }, () => new Uint32Array(count));
  const pretty = alignment === "pretty" || alignment === "left";
  const proportions = breaks.map((_, line) => {
    if (alignment !== "balanced" || lineCount === 2) return 1;
    // Open gently toward the middle, then taper more at the foot of the paragraph.
    const progress = line / (lineCount - 1);
    return 1 + 0.64 * progress * (1 - progress) - 0.13 * progress;
  });
  const totalWidth = widthOf(0, count);
  const widthScale = totalWidth / proportions.reduce((sum, proportion) => sum + proportion, 0);
  const shortLineThreshold = Math.min(width / 2, (totalWidth / lineCount) * 0.75);

  // Pick the breaks with the smallest total squared deviation from the target widths.
  let nextCosts = new Float64Array(count + 1).fill(Infinity);
  nextCosts[count] = 0;
  for (let line = lineCount - 1; line >= 0; line--) {
    const remaining = lineCount - line;
    const prettyLastLine = pretty && remaining === 1;
    let target = widthScale * proportions[line];
    if (pretty) target = prettyLastLine ? shortLineThreshold : width;
    const costs = new Float64Array(count + 1).fill(Infinity);
    for (let start = line; start <= count - remaining; start++) {
      if (lineCounts[start] > remaining) continue;
      for (let end = start + 1; end <= limits[start]; end++) {
        const gap = target - widthOf(start, end);
        // Pretty favors full lines and penalizes very short endings without requiring the last line to fill the measure.
        const cost = (prettyLastLine ? 3 * Math.max(0, gap) : gap) ** 2 + nextCosts[end];
        if (cost < costs[start]) {
          costs[start] = cost;
          breaks[line][start] = end;
        }
      }
    }
    nextCosts = costs;
  }

  const ends: number[] = [];
  let start = 0;
  for (const line of breaks) {
    start = line[start];
    ends.push(start);
  }
  return ends;
}

function wrapBodyLine(
  ctx: CanvasRenderingContext2D,
  segments: InlineSegment[],
  style: BodyStyle,
  spaceWidths: Map<string, number>,
): WrappedLine[] {
  const words = measureWords(ctx, segments, style, spaceWidths);
  if (!words.length) return [];

  const totals = [0];
  for (const word of words) totals.push(totals[totals.length - 1] + word.width + (word.space?.width ?? 0));
  const widthOf = (start: number, end: number) => totals[end] - totals[start] - (words[start].space?.width ?? 0);

  const rows: WrappedLine[] = [];
  let start = 0;
  for (const end of chooseLineEnds(words.length, style, widthOf)) {
    rows.push({ kind: "line", words, start, end });
    start = end;
  }
  return rows;
}

function measureBodyRow(ctx: CanvasRenderingContext2D, row: WrappedRow): BodyRow {
  if (row.kind === "table-line") {
    const cells = row.columns.map(({ line, x }) => ({ cell: measureBodyLine(ctx, line), x }));
    return {
      kind: "line",
      fixedLeft: row.left,
      shaded: row.shaded,
      runs: cells.flatMap(({ cell, x }) => cell.runs.map((run) => ({ ...run, x: run.x + x }))),
      width: Math.max(...cells.map(({ cell, x }) => x + cell.width)),
      inkLeft: Math.min(...cells.map(({ cell, x }) => x + cell.inkLeft)),
      inkRight: Math.max(...cells.map(({ cell, x }) => x + cell.inkRight)),
      inkTop: Math.min(...cells.map(({ cell }) => cell.inkTop)),
      inkBottom: Math.max(...cells.map(({ cell }) => cell.inkBottom)),
    };
  }
  if (row.kind !== "line") return row;
  return measureBodyLine(ctx, row);
}

function measureBodyLine(ctx: CanvasRenderingContext2D, row: WrappedLine) {
  const { words, start, end } = row;
  const runs: Run[] = [];
  for (let index = start; index < end; index++) {
    const { runs: parts, space } = words[index];
    for (const run of index > start && space ? [space, ...parts] : parts) {
      const previous = runs.at(-1);
      if (
        previous &&
        !previous.iconLabel &&
        !run.iconLabel &&
        previous.highlighted === run.highlighted &&
        previous.font === run.font &&
        previous.spacing === run.spacing
      ) {
        previous.text += run.text;
      } else {
        runs.push({ ...run });
      }
    }
  }
  const measuredRuns: (MeasuredRun & { x: number })[] = [];
  let width = 0;
  let inkLeft = 0;
  let inkRight = 0;
  let inkTop = Infinity;
  let inkBottom = -Infinity;
  for (const run of runs) {
    setFont(ctx, run);
    const metrics = ctx.measureText(run.text);
    inkLeft = Math.min(inkLeft, width - metrics.actualBoundingBoxLeft);
    inkRight = Math.max(inkRight, width + metrics.actualBoundingBoxRight);
    inkTop = Math.min(inkTop, -metrics.actualBoundingBoxAscent);
    inkBottom = Math.max(inkBottom, metrics.actualBoundingBoxDescent);
    measuredRuns.push({ ...run, x: width, width: metrics.width });
    width += metrics.width;
  }
  return { kind: "line" as const, runs: measuredRuns, width, inkLeft, inkRight, inkTop, inkBottom };
}

function wrapTable(
  ctx: CanvasRenderingContext2D,
  table: [InlineSegment[], InlineSegment[]][],
  style: BodyStyle,
  spaces: Map<string, number>,
) {
  const cellStyle: BodyStyle = { ...style, alignment: style.alignment === "left" ? "left" : "center" };
  const gap = Math.min(style.size, style.width * 0.08);
  const naturalRollWidth = table.reduce((widest, [roll]) => {
    const width = measureWords(ctx, roll, style, spaces).reduce((total, word) => total + word.width + (word.space?.width ?? 0), 0);
    return Math.max(widest, width);
  }, 0);
  const rollWidth = Math.min(style.width * 0.28, Math.ceil(naturalRollWidth));
  const left = style.alignment === "left" ? style.left : (cardSize - style.width) / 2 + style.horizontalOffset;
  const rows: WrappedRow[] = [];
  for (const [index, [roll, result]] of table.entries()) {
    if (index) rows.push({ kind: "table-rule" });
    rows.push({ kind: "table-padding" });
    const rolls = wrapBodyLine(ctx, roll, { ...cellStyle, width: rollWidth }, spaces);
    const results = wrapBodyLine(ctx, result, { ...cellStyle, width: style.width - rollWidth - gap }, spaces);
    for (let line = 0; line < Math.max(rolls.length, results.length); line++) {
      const columns: TableLine["columns"] = [];
      if (rolls[line]) columns.push({ line: rolls[line], x: 0 });
      if (results[line]) columns.push({ line: results[line], x: rollWidth + gap });
      rows.push({ kind: "table-line", columns, left, shaded: index % 2 === 0 });
    }
    rows.push({ kind: "table-padding" });
  }
  return rows;
}

function layoutBody(ctx: CanvasRenderingContext2D, blocks: BodyBlock[], style: BodyStyle) {
  const { size, lineHeight, paragraphGap } = style;
  // Keep the outer dividers as layout anchors even when they are hidden.
  const rows: WrappedRow[] = [{ kind: "edge" }];
  const spaceWidths = new Map<string, number>();
  for (const [index, block] of blocks.entries()) {
    if (block.kind === "rule") {
      rows.push({ ...block, labelSize: size * 0.75 });
    } else {
      if (index && blocks[index - 1].kind !== "rule") rows.push({ kind: "gap" });
      if (block.kind === "table") rows.push(...wrapTable(ctx, block.rows, style, spaceWidths));
      else for (const line of block.lines) rows.push(...wrapBodyLine(ctx, line, style, spaceWidths));
    }
  }
  rows.push({ kind: "edge" });

  const heights = {
    line: lineHeight,
    "table-line": lineHeight,
    "table-padding": 1,
    "table-rule": Math.max(dividerThickness, size * 0.26),
    gap: paragraphGap,
    rule: size,
    edge: Math.round(size * 0.62),
  };
  // Fit from the center of the top divider to the center of the bottom divider.
  const height = rows.reduce((total, row) => total + heights[row.kind], 0) - heights.edge;
  return { rows, heights, height, size };
}

type BodyStyle = {
  alignment: Card["alignment"];
  typeface: Card["typeface"];
  size: number;
  lineHeight: number;
  letterSpacing: number;
  paragraphGap: number;
  width: number;
  left: number;
  horizontalOffset: number;
};

export type BodyLayoutOptions = BodySize &
  Pick<
    Card,
    | "content"
    | "typeface"
    | "alignment"
    | "textOutline"
    | "bleedMargin"
    | "bodyOffset"
    | "horizontalOffset"
    | "letterSpacing"
    | "paragraphGap"
    | "layout"
    | "edgeRules"
  > & {
    availableHeight: number;
    bodyTop?: number;
    fitBottom?: number;
  };

function bodyOutlineSpacing({ textOutline, layout, bodySizeStep }: BodyLayoutOptions, size: number) {
  const armorSet = layout === "armor-set";
  const flexibleSize = bodySizeStep === "Autofit" || bodySizeStep === "Custom";
  const stroke = (size * bodyOutlineScale) / 2;
  return {
    wrap: armorSet || !flexibleSize ? stroke : 0,
    clearance: stroke,
    paint: textOutline ? stroke : 0,
  };
}

function fitBody(ctx: CanvasRenderingContext2D, options: BodyLayoutOptions) {
  const { availableHeight, typeface, alignment, bodySizeStep, content } = options;
  const blocks = parseBody(content);
  const paragraphGap = typographyValue(options, "paragraphGap");
  const horizontalOffset = typographyValue(options, "horizontalOffset");
  const bodyPadding = horizontalTextMargin(options);
  const minimumSize = bodyTypography.bodySize.min;
  const baseStyle = {
    alignment,
    typeface,
    letterSpacing: typographyValue(options, "letterSpacing"),
  };
  // Autofit and Custom share the same line width so keeping a fitted size preserves its wrapping.
  const styleAtSize = (size: number, lineHeight: number, gap: number): BodyStyle => {
    const strokePadding = bodyOutlineSpacing(options, size).wrap;
    const inset = bodyPadding + Math.ceil(size / 8 + strokePadding);
    const left = Math.max(inset, bodyPadding + horizontalOffset);
    const width = alignment === "left" ? cardSize - inset - left : cardSize - 2 * (inset + Math.abs(horizontalOffset));
    return {
      ...baseStyle,
      size,
      lineHeight,
      paragraphGap: gap,
      width,
      left,
      horizontalOffset,
    };
  };
  const styleAtStep = (preset?: (typeof bodySizeSteps)[number]) => {
    const { size, lineHeight } = bodySizeForPreset(options, preset);
    return styleAtSize(size, lineHeight, paragraphGap);
  };

  const autofit = bodySizeStep === "Autofit";
  if (autofit && options.layout === "armor-set") {
    const smallest = bodySizeForPreset(options, bodySizeSteps[0]);
    const hasDividers =
      options.edgeRules || blocks.some((block) => block.kind === "rule" || (block.kind === "table" && block.rows.length > 1));
    for (let size = bodyTypography.bodySize.max; size >= minimumSize; size--) {
      const ratio = size / smallest.size;
      const style = styleAtSize(
        size,
        Math.max(bodyTypography.lineHeight.min, smallest.lineHeight * ratio),
        paragraphGap * Math.min(1, ratio),
      );
      const layout = layoutBody(ctx, blocks, style);
      const baselineSpan = layout.height - layout.heights.edge - layout.heights.line;
      if (size > minimumSize && (hasDividers ? layout.height : baselineSpan) > availableHeight) continue;

      const measured = { ...layout, rows: layout.rows.map((row) => measureBodyRow(ctx, row)) };
      const ink = bodyInkBounds(measured.rows, positionBodyRows(measured, 0), {
        outlineInset: bodyOutlineSpacing(options, size).clearance,
        edgeRules: options.edgeRules,
      });
      if (size === minimumSize || !ink || ink.bottom - ink.top <= availableHeight) {
        return { layout: measured, left: style.left };
      }
    }
  }
  let stepIndex = bodySizeSteps.length - 1;
  let style = styleAtStep(autofit ? bodySizeSteps[stepIndex] : undefined);
  let layout = layoutBody(ctx, blocks, style);
  while (autofit && layout.height > availableHeight && stepIndex > 0) {
    stepIndex--;
    style = styleAtStep(bodySizeSteps[stepIndex]);
    layout = layoutBody(ctx, blocks, style);
  }
  // Keep the finer fitting range once the smallest preset is selected.
  const smallestPreset = style;
  while (autofit && layout.height > availableHeight && style.size > minimumSize) {
    const size = Math.max(minimumSize, style.size - 1);
    const ratio = size / smallestPreset.size;
    style = styleAtSize(size, Math.max(bodyTypography.lineHeight.min, smallestPreset.lineHeight * ratio), paragraphGap * ratio);
    layout = layoutBody(ctx, blocks, style);
  }
  // Only the selected size needs the merged glyph runs and ink bounds used for painting.
  return { layout: { ...layout, rows: layout.rows.map((row) => measureBodyRow(ctx, row)) }, left: style.left };
}

function positionBodyRows({ rows, heights }: ReturnType<typeof fitBody>["layout"], top: number) {
  const centers: number[] = [];
  let previousDivider = -1;
  let inkTop = Infinity;
  let inkBottom = -Infinity;
  for (const [index, row] of rows.entries()) {
    const height = heights[row.kind];
    const center = top + height / 2;
    top += height;
    centers.push(center);

    if (row.kind === "line") {
      inkTop = Math.min(inkTop, center + row.inkTop);
      inkBottom = Math.max(inkBottom, center + row.inkBottom);
    } else if (row.kind === "rule" || row.kind === "edge") {
      const divider = Math.round(center) + dividerThickness / 2;
      centers[index] = divider;
      // Center the visible text between dividers, whose reserved heights can differ.
      if (previousDivider >= 0 && inkTop !== Infinity) {
        const offset = (centers[previousDivider] + divider - inkTop - inkBottom) / 2;
        for (let line = previousDivider + 1; line < index; line++) centers[line] += offset;
      }
      previousDivider = index;
      inkTop = Infinity;
      inkBottom = -Infinity;
    }
  }
  return centers;
}

function bodyInkBounds(rows: BodyRow[], centers: number[], paint?: { outlineInset: number; edgeRules: boolean }) {
  let inkTop = Infinity;
  let inkBottom = -Infinity;
  for (const [index, row] of rows.entries()) {
    const center = centers[index];
    if (row.kind === "line") {
      const outline = paint?.outlineInset ?? 0;
      inkTop = Math.min(inkTop, center + row.inkTop - outline);
      inkBottom = Math.max(inkBottom, center + row.inkBottom + outline);
    } else if (row.kind === "rule" && row.label) {
      inkTop = Math.min(inkTop, center - row.labelSize / 2);
      inkBottom = Math.max(inkBottom, center + row.labelSize / 2);
    } else if (paint && (row.kind === "rule" || row.kind === "table-rule" || (row.kind === "edge" && paint.edgeRules))) {
      inkTop = Math.min(inkTop, center - dividerThickness / 2);
      inkBottom = Math.max(inkBottom, center + dividerThickness / 2);
    }
  }
  return inkTop === Infinity ? undefined : { top: inkTop, bottom: inkBottom };
}

export function positionBody(ctx: CanvasRenderingContext2D, options: BodyLayoutOptions) {
  const { availableHeight, alignment } = options;
  const { headerHeight, bodyVerticalPadding } = cardGeometry(options.layout);
  const bodyTop = options.bodyTop ?? headerHeight;
  const horizontalOffset = typographyValue(options, "horizontalOffset");
  const bodyPadding = horizontalTextMargin(options);
  const bottom = bodyTop + 2 * bodyVerticalPadding + availableHeight;
  const fitBottom = options.fitBottom ?? bottom;
  const { layout, left: textLeft } = fitBody(ctx, options);
  const { rows, heights, height } = layout;
  const inset = Math.min(height, availableHeight);
  const offset = typographyValue(options, "bodyOffset");
  const slack = (availableHeight - inset) / 2;
  const recipe = options.layout === "crafting-recipe";
  const recipeShift = recipe ? clamp(-slack, offset - slack, slack) : 0;
  const top = (bodyTop + bottom - inset - heights.edge) / 2;
  const centers = positionBodyRows(layout, top + recipeShift);
  const { clearance: outlineInset, paint: strokeInset } = bodyOutlineSpacing(options, layout.size);
  // Autofit reserves padding and divider space. The warning measures the painted text.
  const ink = bodyInkBounds(rows, centers);
  const inkHeight = ink ? ink.bottom - ink.top : 0;
  const fits = !ink || inkHeight + 2 * strokeInset <= fitBottom - bodyTop;
  let shift = 0;
  if (options.layout === "armor-set") {
    const paint = bodyInkBounds(rows, centers, { outlineInset, edgeRules: options.edgeRules });
    shift = (paint ? bodyTop + bodyVerticalPadding - paint.top : 0) + offset;
  } else if (!recipe) {
    const centerShift = ink && inkHeight + 2 * outlineInset <= bottom - bodyTop ? (bodyTop + bottom - ink.top - ink.bottom) / 2 : 0;
    shift = centerShift + offset;
  }
  const inkMargin = bodyPadding + outlineInset;
  // Glyph bounds can overlap slightly while the lines still read clearly.
  const overlapTolerance = 2;
  let previousInkBottom = -Infinity;
  let bodyOverlap = false;
  let bodyClipped = false;
  const positioned = rows.map((row, index) => {
    const middle = centers[index] + shift;
    if (row.kind === "line") {
      const preferredLeft = alignment === "left" ? textLeft : (cardSize - row.width) / 2 + horizontalOffset;
      const left = row.fixedLeft ?? clamp(inkMargin - row.inkLeft, preferredLeft, cardSize - inkMargin - row.inkRight);
      const inkTop = middle + row.inkTop;
      const inkBottom = middle + row.inkBottom;
      bodyOverlap ||= previousInkBottom - inkTop > overlapTolerance;
      previousInkBottom = Math.max(previousInkBottom, inkBottom);
      bodyClipped ||=
        inkTop - strokeInset < 0 ||
        inkBottom + strokeInset > cardSize ||
        (row.fixedLeft === undefined
          ? row.inkRight - row.inkLeft > cardSize - 2 * (bodyPadding + strokeInset)
          : left + row.inkLeft - strokeInset < bodyPadding || left + row.inkRight + strokeInset > cardSize - bodyPadding);
      const runs = row.runs.map((run) => ({ ...run, x: left + run.x }));
      return { kind: "line" as const, y: middle, runs, shaded: row.shaded };
    }
    if (row.kind === "table-padding") {
      const halfPadding = heights[row.kind] / 2;
      return { kind: row.kind, y: middle, top: middle - halfPadding, bottom: middle + halfPadding };
    }
    if (row.kind === "rule") return { ...row, y: middle };
    return { kind: row.kind, y: middle };
  });
  return {
    rows: positioned,
    top: bodyTop,
    bottom: fitBottom,
    diagnostics: { fits, bodyOverlap, bodyClipped, size: layout.size, lineHeight: heights.line, paragraphGap: heights.gap },
  };
}
