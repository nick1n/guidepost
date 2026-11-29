import { KD_ICONS, type KdIconName } from "#lib/constants.ts";
import { parseInline, type InlineSegment } from "#lib/inline-markdown.ts";
import { parseMarkdown } from "#lib/markdown.ts";

export const cardSize = 672;
export const cardTextLimits = { title: 90, subtitle: 90, content: 2500, footer: 90 } as const;

const ribbonLabels = {
  Watcher: "The Watcher",
  "Injury Head": "Injury Head",
  "Injury Body": "Injury Body",
  Strain: "Strain",
  BL: "Black Lion",
  "Crimson Crocodile": "Crimson Crocodile",
  DBK: "Dung Beetle Knight",
  DK: "Dragon King",
  FK: "Flower Knight",
  GRM: "Gorm",
  Homebrew: "Homebrew",
  LG: "Lion God",
  LK: "Lion Knight",
  LT: "Lonely Tree",
  MH: "Manhunter",
  PNIX: "Phoenix",
  RK: "Rose Knight",
  SA: "Screaming Antelope",
  SK: "Storm Knight",
  SM: "Slenderman",
  SPID: "Spidicules (green)",
  SPURK: "Spidicules (orange)",
  SS: "Sunstalker",
  Tyrant: "The Tyrant",
  WL: "White Lion",
  "SM plum": "Slenderman (plum)",
  "GRM bronze": "Gorm (bronze)",
  "Tyrant amber": "The Tyrant (amber)",
  "Black Knight": "Black Knight",
  "The King": "The King",
  "Luck wanderer": "Wanderer Luck",
  "Parasite Queen": "Parasite Queen",
  Pariah: "Pariah",
  "Red Witches": "Red Witches",
  "Hollow Heart": "Red Witches (Hollow Heart)",
  "Screaming God": "Screaming God",
  "Screaming Nukealope": "Screaming Nukealope",
  Aeneas: "Wanderer Aeneas",
  "Aeneas antelope": "Wanderer Aeneas (Screaming Antelope)",
  "Candy and Cola": "Wanderer Candy & Cola",
  "Death Drifter": "Wanderer Death Drifter",
  Goth: "Wanderer Goth",
  Preacher: "Wanderer Preacher",
  "Smog Singers": "Smog Singers",
  "Morgan the Savior": "Morgan the Savior",
  "Snow the Savior": "Snow the Savior",
  "The Gambler": "The Gambler",
  "Injury Arms": "Injury Arms",
  "Injury Legs": "Injury Legs",
  "Injury Waist": "Injury Waist",
  "Knowledge 0": "Knowledge (0)",
  "Knowledge 1": "Knowledge (1)",
  "Knowledge 2": "Knowledge (2)",
  "Knowledge 3": "Knowledge (3)",
  "Knowledge 4": "Knowledge (4)",
  "Knowledge 5": "Knowledge (5)",
  "Knowledge 6": "Knowledge (6)",
  "Knowledge unranked": "Knowledge (-)",
  None: "None",
};
type Ribbon = keyof typeof ribbonLabels;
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
const ribbons = Object.keys(ribbonLabels) as Ribbon[];
export const ribbonOptions = ribbons
  .map((value) => ({ value, label: ribbonLabels[value] }))
  .sort((a, b) => a.label.localeCompare(b.label, "en"));
export const backgrounds = [
  "Paper",
  "White",
  "Black",
  "Disorder (Dark)",
  "Disorder (Light)",
  "Injury (Dark)",
  "Injury (Light)",
  "Custom",
] as const;
export const bodyTypefaces = ["Amplitude", "Nimbus", "Arial"] as const;
export const bodyTextColors = { auto: "Auto", light: "Light", dark: "Dark" } as const;
export const headerWatermarkLabels = {
  Ability: "Swords",
  "Fighting art": "Fists",
  Impairment: "Shadows",
  Strain: "Strain",
} as const;
type HeaderWatermark = keyof typeof headerWatermarkLabels;
export const headerWatermarks = Object.keys(headerWatermarkLabels) as HeaderWatermark[];
type Background = (typeof backgrounds)[number];
type BodyTypeface = (typeof bodyTypefaces)[number];

type CardTypeStyle = {
  headerTop: string;
  headerBottom: string;
  background: Background;
  ribbon: Ribbon;
  headerWatermarks: readonly HeaderWatermark[];
};
const fightingArtStyle = {
  headerTop: "#f76b5d",
  headerBottom: "#9a302d",
  background: "Paper",
  ribbon: "Watcher",
  headerWatermarks: ["Fighting art"],
} as const;
export const cardTypes = {
  Ability: { headerTop: "#24acde", headerBottom: "#2365b8", background: "Paper", ribbon: "Watcher", headerWatermarks: ["Ability"] },
  Disorder: { headerTop: "#272727", headerBottom: "#2c2e3b", background: "Disorder (Dark)", ribbon: "Watcher", headerWatermarks: [] },
  "Fighting art": fightingArtStyle,
  Impairment: { headerTop: "#93bc58", headerBottom: "#3b4855", background: "White", ribbon: "Watcher", headerWatermarks: ["Impairment"] },
  "Secret fighting art": fightingArtStyle,
  "Severe injury": {
    headerTop: "#e74201",
    headerBottom: "#573845",
    background: "Injury (Dark)",
    ribbon: "Injury Head",
    headerWatermarks: ["Impairment"],
  },
  Strain: { ...fightingArtStyle, background: "White", ribbon: "Strain", headerWatermarks: ["Fighting art", "Strain"] },
  Custom: { headerTop: "#695984", headerBottom: "#302940", background: "Paper", ribbon: "None", headerWatermarks: [] },
} satisfies Record<string, CardTypeStyle>;

export const bodyTypography = {
  bodySize: { label: "Font size", min: 16, max: 42, step: 0.125 },
  lineHeight: { label: "Line height", min: 17.6, max: 64, step: 0.25 },
  bodyOffset: { label: "Vertical offset", min: -120, max: 120, step: 0.25 },
  horizontalOffset: { label: "Horizontal offset", min: -24, max: 24, step: 0.25 },
  letterSpacing: { label: "Letter spacing", min: -3, max: 3, step: 0.0625 },
  paragraphGap: { label: "Paragraph gap", min: 0, max: 64, step: 0.25 },
};
type TypographyField = keyof typeof bodyTypography;
const bodyTypographyDefaults = {
  bodySize: 30,
  lineHeight: 33,
  bodyOffset: 0,
  horizontalOffset: 0,
  letterSpacing: -1,
  paragraphGap: 29,
} satisfies Record<TypographyField, number>;

export const bodySizeSteps = [
  { label: "Small", offset: -6 },
  { label: "Medium", offset: 0 },
  { label: "Large", offset: 6 },
  { label: "Extra large", offset: 12 },
] as const;
type BodySizeStep = (typeof bodySizeSteps)[number]["label"];

export type CardType = keyof typeof cardTypes;
export type Card = CardTypeStyle &
  Partial<Record<TypographyField, number>> & {
    type: CardType;
    title: string;
    subtitle: string;
    content: string;
    bodyColor: string;
    bodyTextColor: keyof typeof bodyTextColors;
    backgroundImage?: { bitmap: ImageBitmap; source: Blob; name: string; x: number; y: number; scale: number; opacity: number };
    typeface: BodyTypeface;
    bodySizeStep: BodySizeStep | "Autofit" | "Custom";
    fittedParagraphGap?: number;
    alignment: "balanced" | "pretty" | "center" | "left";
    edgeRules: boolean;
    textOutline: boolean;
    footer: string;
  };

export const cardDefaults = {
  ...bodyTypographyDefaults,
  bodyColor: "#ffffff",
  bodyTextColor: "auto",
  typeface: "Amplitude",
  bodySizeStep: "Medium",
  alignment: "balanced",
  edgeRules: false,
  textOutline: false,
} satisfies Partial<Card>;

const headerHeight = 209;
const baseFooterHeight = 130;
const baseFooterTop = cardSize - baseFooterHeight;
const footerLineHeight = 43;
const ribbonWidth = 102;
const ribbonHeight = 202;
const ribbonStrip = 3405;
const strainWatermark = ribbonStrip + 8 * ribbonHeight;
const strainRibbonTop = strainWatermark + 206;
const ribbonLeft = 95;
const dividerMargin = 72;
const dividerThickness = 2;
const bodyPadding = 60;
const bodyVerticalPadding = 12;
const leftTextMargin = 68;
const bodyOutlineScale = 0.16;
const headingFont = '"Card Silverado Medium", "Times New Roman", serif';
const footerFont = { font: `39px ${headingFont}`, spacing: "0px" };
const footerTextWidth = cardSize - 2 * dividerMargin;
const bodyFonts = {
  Amplitude: '"Card Amplitude", Arial, sans-serif',
  Nimbus: '"Card Nimbus", Arial, sans-serif',
  Arial: "Arial, sans-serif",
};
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

type Run = { text: string; font: string; spacing: string; italic?: boolean };
type MeasuredRun = Run & { width: number };
type Word = { runs: Run[]; width: number; space?: MeasuredRun };
type BodyRow =
  | { kind: "line"; runs: MeasuredRun[]; width: number; inkLeft: number; inkRight: number; inkTop: number; inkBottom: number }
  | { kind: "gap" | "rule" | "edge" };
type BodyBlock = { kind: "paragraph"; lines: InlineSegment[][] } | { kind: "rule" };

function setFont(ctx: CanvasRenderingContext2D, { font, spacing }: Pick<Run, "font" | "spacing">) {
  ctx.font = font;
  ctx.letterSpacing = spacing;
}

function runWidth(ctx: CanvasRenderingContext2D, run: Run) {
  setFont(ctx, run);
  return ctx.measureText(run.text).width;
}

function inlineIconScale(name: KdIconName) {
  if (name === "deck" || name.startsWith("deck-")) return 0.8;
  return name === "story" ? 1.25 : 1;
}

function measureWords(ctx: CanvasRenderingContext2D, segments: InlineSegment[], size: number, style: BodyStyle) {
  const { typeface, letterSpacing } = style;
  const words: Word[] = [];
  let word: Word | undefined;
  for (const segment of segments) {
    const icon = segment.kind === "icon";
    const weight = segment.kind === "strong" ? 700 : 400;
    const italic = segment.kind === "em";
    const font = `${italic ? "italic " : ""}${weight} ${size}px ${bodyFonts[typeface]}`;
    // The source templates use wider, heavier emphasis than the browser's synthetic bold face.
    const spacing = `${letterSpacing + (segment.kind === "strong" ? size / 36 : 0)}px`;
    const parts = icon ? [KD_ICONS[segment.value]] : segment.value.split(/(\s+)/).filter(Boolean);
    for (const text of parts) {
      if (!icon && /^\s+$/.test(text)) {
        word = undefined;
        continue;
      }

      // Only whitespace opens a new word, so markup boundaries cannot strand punctuation.
      if (!word) {
        const gap = { text: " ", font, spacing, italic };
        const space = words.length ? { ...gap, width: runWidth(ctx, gap) } : undefined;
        word = { runs: [], width: 0, space };
        words.push(word);
      }
      const run: Run = icon
        ? { text, font: `${size * inlineIconScale(segment.value)}px "KD Icons"`, spacing: "0px" }
        : { text, font, spacing, italic };
      word.runs.push(run);
      word.width += runWidth(ctx, run);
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

function splitWord(ctx: CanvasRenderingContext2D, word: Pick<Word, "runs" | "space">, widthLimit: number) {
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

function chooseLineEnds(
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
  const pretty = alignment === "pretty";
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

function wrapBodyLine(ctx: CanvasRenderingContext2D, segments: InlineSegment[], size: number, style: BodyStyle): BodyRow[] {
  const words = measureWords(ctx, segments, size, style);
  if (!words.length) return [];

  const totals = [0];
  for (const word of words) totals.push(totals[totals.length - 1] + word.width + (word.space?.width ?? 0));
  const widthOf = (start: number, end: number) => totals[end] - totals[start] - (words[start].space?.width ?? 0);

  const rows: BodyRow[] = [];
  let start = 0;
  for (const end of chooseLineEnds(words.length, style, widthOf)) {
    const runs: Run[] = [];
    for (let index = start; index < end; index++) {
      const { runs: parts, space } = words[index];
      for (const run of index > start && space ? [space, ...parts] : parts) {
        const previous = runs.at(-1);
        if (previous && previous.font === run.font && previous.spacing === run.spacing) {
          previous.text += run.text;
        } else {
          runs.push({ ...run });
        }
      }
    }
    const measuredRuns: MeasuredRun[] = [];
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
      width += metrics.width;
      measuredRuns.push({ ...run, width: metrics.width });
    }
    rows.push({ kind: "line", runs: measuredRuns, width, inkLeft, inkRight, inkTop, inkBottom });
    start = end;
  }
  return rows;
}

function layoutBody(ctx: CanvasRenderingContext2D, blocks: BodyBlock[], style: BodyStyle) {
  const { size, lineHeight, paragraphGap } = style;
  // Keep the outer dividers as layout anchors even when they are hidden.
  const rows: BodyRow[] = [{ kind: "edge" }];
  for (const [index, block] of blocks.entries()) {
    if (block.kind === "rule") {
      rows.push({ kind: "rule" });
    } else {
      if (blocks[index - 1]?.kind === "paragraph") rows.push({ kind: "gap" });
      for (const line of block.lines) rows.push(...wrapBodyLine(ctx, line, size, style));
    }
  }
  rows.push({ kind: "edge" });

  const heights = {
    line: lineHeight,
    gap: paragraphGap,
    rule: size,
    edge: Math.round(size * 0.62),
  };
  // Fit from the center of the top divider to the center of the bottom divider.
  const height = rows.reduce((total, row) => total + heights[row.kind], 0) - heights.edge;
  return { rows, heights, height, size };
}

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

type BodyStyle = {
  alignment: Card["alignment"];
  typeface: keyof typeof bodyFonts;
  size: number;
  lineHeight: number;
  letterSpacing: number;
  paragraphGap: number;
  width: number;
  left: number;
};

type BodySize = Pick<Card, "bodySize" | "bodySizeStep" | "lineHeight">;
type BodyLayoutOptions = BodySize &
  Pick<
    Card,
    "content" | "typeface" | "alignment" | "textOutline" | "bodyOffset" | "horizontalOffset" | "letterSpacing" | "paragraphGap"
  > & {
    availableHeight: number;
  };

type CardLayouts = {
  atlas: CanvasImageSource;
  header?: { title: string; subtitle: string; ribbon: Ribbon; alignment: Card["alignment"]; measured: ReturnType<typeof layoutHeader> };
  body?: { options: BodyLayoutOptions; measured: ReturnType<typeof positionBody> };
  footer?: { text: string; alignment: Card["alignment"]; lines: string[] };
};

// Canvas text measurements depend on the context and the fonts loaded with the atlas.
const cardLayouts = new WeakMap<CanvasRenderingContext2D, CardLayouts>();

export function bodySizeForPreset(
  card: BodySize,
  preset = bodySizeSteps.find(({ label }) => label === card.bodySizeStep) ?? bodySizeSteps[1],
) {
  if (card.bodySizeStep === "Custom") {
    return { size: typographyValue(card, "bodySize"), lineHeight: typographyValue(card, "lineHeight") };
  }
  const size = bodyTypographyDefaults.bodySize + preset.offset;
  return { size, lineHeight: bodyTypographyDefaults.lineHeight * (size / bodyTypographyDefaults.bodySize) };
}

function fitBody(ctx: CanvasRenderingContext2D, options: BodyLayoutOptions) {
  const { availableHeight, typeface, alignment, textOutline, bodySizeStep, content } = options;
  const blocks = parseMarkdown(content).map<BodyBlock>((block) =>
    block.kind === "rule" ? block : { kind: "paragraph", lines: block.text.split("\n").map(parseInline) },
  );
  const paragraphGap = typographyValue(options, "paragraphGap");
  const horizontalOffset = typographyValue(options, "horizontalOffset");
  const minimumSize = bodyTypography.bodySize.min;
  const baseStyle = {
    alignment,
    typeface,
    letterSpacing: typographyValue(options, "letterSpacing"),
  };
  const styleAtSize = (size: number, lineHeight: number, gap: number): BodyStyle => {
    // Leave room for glyph overhang and for the outline beyond the measured text advance.
    const inset = bodyPadding + Math.ceil(size / 8 + (textOutline ? (size * bodyOutlineScale) / 2 : 0));
    const left = Math.max(inset, leftTextMargin + horizontalOffset);
    const width = alignment === "left" ? cardSize - inset - left : cardSize - 2 * (inset + Math.abs(horizontalOffset));
    return {
      ...baseStyle,
      size,
      lineHeight,
      paragraphGap: gap,
      width,
      left,
    };
  };
  const styleAtStep = (preset?: (typeof bodySizeSteps)[number]) => {
    const { size, lineHeight } = bodySizeForPreset(options, preset);
    return styleAtSize(size, lineHeight, paragraphGap);
  };

  const autofit = bodySizeStep === "Autofit";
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
  return { layout, left: style.left };
}

function getBodyLayout(ctx: CanvasRenderingContext2D, layouts: CardLayouts, options: BodyLayoutOptions) {
  const previous = layouts.body;
  const fields = Object.keys(options) as (keyof BodyLayoutOptions)[];
  if (previous && fields.every((field) => previous.options[field] === options[field])) return previous.measured;

  const measured = positionBody(ctx, options);
  layouts.body = { options, measured };
  return measured;
}

function positionBodyRows({ rows, heights }: ReturnType<typeof layoutBody>, top: number) {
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

function positionBody(ctx: CanvasRenderingContext2D, options: BodyLayoutOptions) {
  const { availableHeight, alignment, textOutline } = options;
  const horizontalOffset = typographyValue(options, "horizontalOffset");
  const bottom = headerHeight + 2 * bodyVerticalPadding + availableHeight;
  const { layout, left: textLeft } = fitBody(ctx, options);
  const { rows, heights, height } = layout;
  const fits = height <= availableHeight;
  const inset = Math.min(height, availableHeight);
  const offset = typographyValue(options, "bodyOffset");
  const slack = (availableHeight - inset) / 2;
  const top = (headerHeight + bottom - inset - heights.edge) / 2 + Math.max(-slack, Math.min(slack, offset));
  const centers = positionBodyRows(layout, top);
  const strokeInset = textOutline ? (layout.size * bodyOutlineScale) / 2 : 0;
  const inkMargin = bodyPadding + strokeInset;
  let previousInkBottom = -Infinity;
  let bodyOverlap = false;
  let bodyClipped = false;
  const positioned = rows.map((row, index) => {
    const middle = centers[index];
    if (row.kind === "line") {
      const preferredLeft = alignment === "left" ? textLeft : (cardSize - row.width) / 2 + horizontalOffset;
      const left = Math.max(inkMargin - row.inkLeft, Math.min(cardSize - inkMargin - row.inkRight, preferredLeft));
      const inkTop = middle + row.inkTop;
      const inkBottom = middle + row.inkBottom;
      bodyOverlap ||= inkTop < previousInkBottom;
      previousInkBottom = Math.max(previousInkBottom, inkBottom);
      bodyClipped ||=
        inkTop - strokeInset < headerHeight || inkBottom + strokeInset > bottom || row.inkRight - row.inkLeft > cardSize - 2 * inkMargin;
      let x = left;
      const runs = row.runs.map((run) => {
        const positionedRun = { ...run, x };
        x += run.width;
        return positionedRun;
      });
      return { kind: "line" as const, y: middle, runs };
    }
    return { kind: row.kind, y: middle };
  });
  return {
    rows: positioned,
    bottom,
    diagnostics: { fits, bodyOverlap, bodyClipped, size: layout.size, lineHeight: heights.line, paragraphGap: heights.gap },
  };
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

function typographyValue(card: Partial<Record<TypographyField, number>>, field: TypographyField) {
  const value = card[field];
  if (value === undefined || !Number.isFinite(value)) return bodyTypographyDefaults[field];
  const { min, max } = bodyTypography[field];
  return Math.max(min, Math.min(max, value));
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

export function cardFilename(title: string, extension: "png" | "json" = "png") {
  const name = title
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
  return `${name || "reference-card"}.${extension}`;
}
