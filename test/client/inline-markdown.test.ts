import { describe, expect, it } from "vitest";
import { render } from "svelte/server";
import InlineMarkdown from "#lib/components/InlineMarkdown.svelte";
import { parseInline, parseInlineSpans } from "#lib/inline-markdown.ts";
import { parseMarkdown } from "#lib/markdown.ts";

describe("Guidepost markdown", () => {
  it("exposes the reaction icon's accessible name inside a highlight", () => {
    const { body } = render(InlineMarkdown, { props: { text: "==:reaction:==" } });
    expect(body).toContain('role="img"');
    expect(body).toContain('aria-label="reaction"');
    expect(body).not.toContain('aria-hidden="true"');
  });

  it("preserves inline emphasis, named icons, and unknown names", () => {
    expect(parseInline("Use :activation: with **bold** and *italics*. :unknown:")).toEqual([
      { kind: "text", value: "Use " },
      { kind: "icon", value: "activation" },
      { kind: "text", value: " with " },
      { kind: "strong", value: "bold" },
      { kind: "text", value: " and " },
      { kind: "em", value: "italics" },
      { kind: "text", value: ". " },
      { kind: "text", value: ":unknown:" },
    ]);
  });

  it("keeps bracket syntax and ordinary punctuation as plain text", () => {
    const text = "[activation] [story] [unknown], time: 12:30, https://example.com, :activation";
    expect(parseInline(text)).toEqual([{ kind: "text", value: text }]);
  });

  it("groups highlighted text, emphasis, and icons", () => {
    const source = "Gain ==**one** :activation: *now*==.";
    const highlighted = [
      { kind: "strong", value: "one" },
      { kind: "text", value: " " },
      { kind: "icon", value: "activation" },
      { kind: "text", value: " " },
      { kind: "em", value: "now" },
    ];
    const prefix = { kind: "text", value: "Gain " };
    const suffix = { kind: "text", value: "." };
    expect(parseInline(source)).toEqual([prefix, ...highlighted.map((segment) => ({ ...segment, highlighted: true })), suffix]);
    expect(parseInlineSpans(source)).toEqual([
      { highlighted: false, segments: [prefix] },
      { highlighted: true, segments: highlighted },
      { highlighted: false, segments: [suffix] },
    ]);
  });

  it("preserves empty and unmatched highlight delimiters and keeps highlights on one line", () => {
    const literal = "==== and ==crossing\r\na line== then";
    expect(parseInline(`${literal}\n==a=b====next==`)).toEqual([
      { kind: "text", value: `${literal}\n` },
      { kind: "text", value: "a=b", highlighted: true },
      { kind: "text", value: "next", highlighted: true },
    ]);
  });

  it("recognizes neighboring icons and preserves unknown names between them", () => {
    expect(parseInline(":activation::unknown::story:")).toEqual([
      { kind: "icon", value: "activation" },
      { kind: "text", value: ":unknown:" },
      { kind: "icon", value: "story" },
    ]);
    expect(parseInline("(:activation:), :story:!")).toEqual([
      { kind: "text", value: "(" },
      { kind: "icon", value: "activation" },
      { kind: "text", value: "), " },
      { kind: "icon", value: "story" },
      { kind: "text", value: "!" },
    ]);
  });

  it("recognizes custom armor and deck labels alongside predefined icons", () => {
    expect(parseInline(":armor-10::armor-ab::deck-c::deck-ai::armor-long:")).toEqual([
      { kind: "icon", value: "armor", label: { num: 10 } },
      { kind: "icon", value: "armor", label: { text: "AB" } },
      { kind: "icon", value: "deck", label: { text: "C" } },
      { kind: "icon", value: "deck-ai" },
      { kind: "text", value: ":armor-long:" },
    ]);
  });

  it("separates standalone dividers from inline punctuation and emphasis", () => {
    expect(parseMarkdown("**Ready**\r\nSet\r\n\r\nGo\r\n --- \r\n*Now* --- :story:\r\n* * *\r\n___")).toEqual([
      { kind: "paragraph", text: "**Ready**\nSet" },
      { kind: "paragraph", text: "Go" },
      { kind: "rule" },
      { kind: "paragraph", text: "*Now* --- :story:" },
      { kind: "rule" },
      { kind: "rule" },
    ]);
    expect(parseMarkdown(" \r\n\n ")).toEqual([]);
    expect(parseInline("---")).toEqual([{ kind: "text", value: "---" }]);
  });
});
