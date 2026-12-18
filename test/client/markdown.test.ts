import { parseMarkdown } from "#lib/markdown.ts";
import { expect, it } from "vitest";

it("parses labeled rules only on standalone lines", () => {
  expect(parseMarkdown("Before\n---testing this---\n --- or --- \n- or -\nAfter ---here---")).toEqual([
    { kind: "paragraph", text: "Before" },
    { kind: "rule", label: "testing this" },
    { kind: "rule", label: " or " },
    { kind: "paragraph", text: "- or -\nAfter ---here---" },
  ]);
});

it("preserves label spaces and keeps plain rules", () => {
  expect(parseMarkdown("  ---  a  b  ---  \n---   ---\n---")).toEqual([
    { kind: "rule", label: "  a  b  " },
    { kind: "rule" },
    { kind: "rule" },
  ]);
});
