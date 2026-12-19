import { parseMarkdown } from "#lib/markdown.ts";
import { expect, it } from "vitest";

it("shares table parsing while keeping highlights and bonus lines inline on cards", () => {
  const source = "==Focus==\n+2\n: Strength\n-1\n: Speed\n| A | B |\n|   | C |\n+3";
  const table = { kind: "table", rows: [{ label: "A", text: "B" }] };
  const tail = { kind: "paragraph", text: "|   | C |\n+3" };
  expect(parseMarkdown(source)).toEqual([
    { kind: "highlight", text: "Focus" },
    {
      kind: "bonuses",
      entries: [
        { amount: "+2", label: "Strength" },
        { amount: "-1", label: "Speed" },
      ],
    },
    table,
    tail,
  ]);
  expect(parseMarkdown(source, "card")).toEqual([{ kind: "paragraph", text: "==Focus==\n+2\n: Strength\n-1\n: Speed" }, table, tail]);
});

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
