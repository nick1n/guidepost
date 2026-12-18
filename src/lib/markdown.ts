const rulePattern = /^(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;

type MarkdownRule = { kind: "rule"; label?: string };
type MarkdownBlock = { kind: "paragraph"; text: string } | MarkdownRule;

export function parseRule(source: string): MarkdownRule | undefined {
  const line = source.trim();
  if (line.includes("\n") || line.includes("\r")) return undefined;
  if (rulePattern.test(line)) return { kind: "rule" };

  const label = /^---(.+)---$/.exec(line)?.[1];
  if (label?.trim()) return { kind: "rule", label };
}

export function parseMarkdown(source: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let lines: string[] = [];

  function flushParagraph() {
    if (!lines.length) return;
    blocks.push({ kind: "paragraph", text: lines.join("\n") });
    lines = [];
  }

  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    const rule = line ? parseRule(line) : undefined;
    if (!line || rule) {
      flushParagraph();
      if (rule) blocks.push(rule);
    } else {
      lines.push(line);
    }
  }

  flushParagraph();
  return blocks;
}
