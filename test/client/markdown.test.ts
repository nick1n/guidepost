import { parseMarkdown } from "#lib/markdown.ts";
import { expect, it } from "vitest";

it("renders standalone highlights and consecutive labeled table rows as blocks", () => {
  expect(
    parseMarkdown("Before\n==Survival Limit +2==\n| 2XP | Materialize. |\n| 3XP | Gain **Dreamform**. |\n\n| 6XP | Manifest. |"),
  ).toEqual([
    { kind: "paragraph", text: "Before" },
    { kind: "highlight", text: "Survival Limit +2" },
    {
      kind: "table",
      rows: [
        { label: "2XP", text: "Materialize." },
        { label: "3XP", text: "Gain **Dreamform**." },
      ],
    },
    { kind: "table", rows: [{ label: "6XP", text: "Manifest." }] },
  ]);
});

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
