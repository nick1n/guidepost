import { KD_ICONS, type KdIconName } from "#lib/constants.ts";

const inlinePattern = /\*\*([^*\r\n]+)\*\*|\*([^*\r\n]+)\*|:[a-z0-9-]+:/g;
const highlightPattern = /==((?:[^=\r\n]|=(?!=))*)==/g;
const labeledIconPattern = /^(armor|deck)-([a-z0-9]{1,2})$/;

export type InlineSegment = (
  | { kind: "text" | "strong" | "em"; value: string }
  | { kind: "icon"; value: KdIconName; label?: { text: string } | { num: number }; ariaLabel?: string }
) & { highlighted?: boolean };

interface InlineSpan {
  highlighted: boolean;
  segments: InlineSegment[];
}

function parseIcon(token: string): InlineSegment {
  const name = token.slice(1, -1);
  if (name === "reaction") return { kind: "icon", value: "reflex", ariaLabel: "reaction" };
  if (Object.hasOwn(KD_ICONS, name)) return { kind: "icon", value: name as KdIconName };
  const custom = labeledIconPattern.exec(name);
  if (!custom) return { kind: "text", value: token };

  const [, icon, label] = custom;
  return {
    kind: "icon",
    value: icon === "armor" ? "armor" : "deck",
    label: icon === "armor" && /^\d+$/.test(label) ? { num: Number(label) } : { text: label.toUpperCase() },
  };
}

function parseSegments(source: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  let textStart = 0;

  for (const match of source.matchAll(inlinePattern)) {
    const [token, strong, em] = match;
    if (match.index > textStart) segments.push({ kind: "text", value: source.slice(textStart, match.index) });
    if (strong) segments.push({ kind: "strong", value: strong });
    else if (em) segments.push({ kind: "em", value: em });
    else segments.push(parseIcon(token));
    textStart = match.index + token.length;
  }

  if (textStart < source.length) segments.push({ kind: "text", value: source.slice(textStart) });
  return segments;
}

export function parseInlineSpans(source: string): InlineSpan[] {
  const spans: InlineSpan[] = [];
  let textStart = 0;

  function addSpan(text: string, highlighted: boolean) {
    if (!text) return;
    spans.push({ highlighted, segments: parseSegments(text) });
  }

  for (const match of source.matchAll(highlightPattern)) {
    const [highlight, content] = match;
    if (!content) continue;
    addSpan(source.slice(textStart, match.index), false);
    addSpan(content, true);
    textStart = match.index + highlight.length;
  }

  addSpan(source.slice(textStart), false);
  return spans;
}

export function parseInline(source: string): InlineSegment[] {
  if (!source.includes("==")) return parseSegments(source);
  return parseInlineSpans(source).flatMap(({ highlighted, segments }) =>
    highlighted ? segments.map((segment) => ({ ...segment, highlighted })) : segments,
  );
}
