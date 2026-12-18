const rulePattern = /^(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;

type MarkdownRule = { kind: "rule"; label?: string };
type MarkdownBlock =
  | { kind: "paragraph"; text: string }
  | { kind: "highlight"; text: string }
  | { kind: "table"; rows: { label: string; text: string }[] }
  | { kind: "bonuses"; entries: { amount: string; label: string }[] }
  | MarkdownRule;

export function parseRule(source: string): MarkdownRule | undefined {
  const line = source.trim();
  if (line.includes("\n") || line.includes("\r")) return undefined;
  if (rulePattern.test(line)) return { kind: "rule" };

  const label = /^---(.+)---$/.exec(line)?.[1];
  if (label?.trim()) return { kind: "rule", label };
}

export function parseMarkdown(source: string, mode: "paragraphs"): Extract<MarkdownBlock, { kind: "paragraph" | "rule" }>[];
export function parseMarkdown(source: string): MarkdownBlock[];
export function parseMarkdown(source: string, mode?: "paragraphs"): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let lines: string[] = [];
  let table: Extract<MarkdownBlock, { kind: "table" }> | undefined;

  function flushParagraph() {
    if (!lines.length) return;
    blocks.push({ kind: "paragraph", text: lines.join("\n") });
    lines = [];
  }

  const sourceLines = source.split(/\r?\n/).map((line) => line.trim());
  for (const [index, line] of sourceLines.entries()) {
    if (mode !== "paragraphs") {
      const label = /^:\s+(.+)$/.exec(line)?.[1];
      const amount = sourceLines[index - 1];
      if (label && /^[+-]\d+$/.test(amount ?? "")) {
        lines.pop();
        flushParagraph();
        table = undefined;
        const previous = blocks.at(-1);
        const entry = { amount, label };
        if (previous?.kind === "bonuses") previous.entries.push(entry);
        else blocks.push({ kind: "bonuses", entries: [entry] });
        continue;
      }
    }
    const rule = line ? parseRule(line) : undefined;
    const highlight = mode === "paragraphs" ? undefined : /^==([^=].*?)==$/.exec(line)?.[1];
    const row = mode === "paragraphs" ? undefined : /^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|$/.exec(line);
    if (row && row[1].trim() && row[2].trim()) {
      flushParagraph();
      if (!table) {
        table = { kind: "table", rows: [] };
        blocks.push(table);
      }
      table.rows.push({ label: row[1], text: row[2] });
      continue;
    }
    table = undefined;

    if (!line || rule || highlight) {
      flushParagraph();
      if (rule) blocks.push(rule);
      else if (highlight) blocks.push({ kind: "highlight", text: highlight });
    } else {
      lines.push(line);
    }
  }

  flushParagraph();
  return blocks;
}
