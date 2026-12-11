import { KD_ICONS, type KdIconName } from "#lib/constants.ts";

const inlinePattern = /\*\*[^*\r\n]+\*\*|\*[^*\r\n]+\*|:[a-z0-9-]+:/g;
const labeledIconPattern = /^(armor|deck)-([a-z0-9]{1,2})$/;

export type InlineSegment =
  { kind: "text" | "strong" | "em"; value: string } | { kind: "icon"; value: KdIconName; label?: { text: string } | { num: number } };

function parseIcon(token: string): InlineSegment {
  const name = token.slice(1, -1);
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

export function parseInline(source: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  let textStart = 0;

  for (const match of source.matchAll(inlinePattern)) {
    const value = match[0];
    const start = match.index;
    const delimiterSize = value.startsWith("**") ? 2 : 1;
    if (start > textStart) segments.push({ kind: "text", value: source.slice(textStart, start) });

    if (value.startsWith(":")) {
      segments.push(parseIcon(value));
    } else {
      segments.push({
        kind: delimiterSize === 2 ? "strong" : "em",
        value: value.slice(delimiterSize, -delimiterSize),
      });
    }
    textStart = start + value.length;
  }

  if (textStart < source.length) segments.push({ kind: "text", value: source.slice(textStart) });
  return segments;
}
