const rulePattern = /^([-*_])(?:[^\S\r\n]*\1){2,}$/;

type MarkdownRule = { kind: "rule"; label?: string };
type CardBlock = { kind: "paragraph"; text: string } | { kind: "table"; rows: { label: string; text: string }[] } | MarkdownRule;

type MarkdownBlock = CardBlock | { kind: "highlight"; text: string } | { kind: "bonuses"; entries: { amount: string; label: string }[] };

export function parseRule(source: string): MarkdownRule | undefined {
  const line = source.trim();
  if (rulePattern.test(line)) return { kind: "rule" };

  const label = /^---(.+)---$/.exec(line)?.[1];
  if (label?.trim()) return { kind: "rule", label };
}

export function parseMarkdown(source: string, mode: "card"): CardBlock[];
export function parseMarkdown(source: string): MarkdownBlock[];
export function parseMarkdown(source: string, mode?: "card"): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  const lines = source.includes("\n") ? source.split("\n").map((line) => line.trim()) : [source.trim()];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const previous = blocks.at(-1);
    const adjacent = lines[i - 1] ? previous : undefined;

    const cells = /^\|([^|]+)\|([^|]+)\|$/.exec(line);
    if (cells) {
      const label = cells[1].trim();
      const text = cells[2].trim();
      if (label && text) {
        if (adjacent?.kind === "table") adjacent.rows.push({ label, text });
        else blocks.push({ kind: "table", rows: [{ label, text }] });
        continue;
      }
    }

    if (mode !== "card" && /^[+-]\d+$/.test(line)) {
      const label = /^:\s+(.+)$/.exec(lines[i + 1] ?? "")?.[1];
      if (label) {
        const entry = { amount: line, label };
        if (previous?.kind === "bonuses") previous.entries.push(entry);
        else blocks.push({ kind: "bonuses", entries: [entry] });
        i++;
        continue;
      }
    }

    const rule = parseRule(line);
    const highlight = mode !== "card" && /^==([^=].*?)==$/.exec(line)?.[1];
    if (rule) blocks.push(rule);
    else if (highlight) blocks.push({ kind: "highlight", text: highlight });
    else if (adjacent?.kind === "paragraph") adjacent.text += "\n" + line;
    else blocks.push({ kind: "paragraph", text: line });
  }

  return blocks;
}
