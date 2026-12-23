// Native 2550 x 3300 sheet coordinates shared by template generation and PDF export.
import data from "../cards.json" with { type: "json" };

export const row18 = ["18", "18A", "18B", "18C", "18D", "18E"].map((id, index) => ({
  id,
  x: 63 + 410 * index,
  y: 1754,
  title: data.cards.find((card) => card.id === id)!.title,
}));

const columns = [
  { pack: 1, x: 63, step: 155, title: "Hunter’s Tales" },
  { pack: 2, x: 394, step: 181, title: "Expanded Horizons" },
  { pack: 3, x: 806, step: 165, title: "Shifting Plains" },
  { pack: 4, x: 1153, step: 151, title: "Strange Lands" },
];
export const packHeadings = [...columns, { pack: 5, x: 1490, title: "Additional Events" }].map(({ pack, x, title }, i) => ({
  x: x - 13,
  width: (columns[i + 1]?.x ?? (pack === 4 ? 1490 : 2535)) - x - 18,
  label: `Pack ${pack}: ${title}`,
}));
export const deckColumns = [
  { track: "path", label: "The Beaten Path", x: 1490 },
  { track: "trail", label: "The Monster's Trail", x: 1836 },
  { track: "unknown", label: "The Unknown Way", x: 2182 },
];
const variants: Record<string, string> = {
  "101/destiny": "101 (1)",
  "101/madness": "101 (2)",
  "101/other-side": "101 (3)",
  "labyrinth/path": "Lab. (P)",
  "labyrinth/trail": "Lab. (T)",
  "labyrinth/unknown": "Lab. (U)",
};
export const packBoxes = [
  ...columns.flatMap(({ pack, x, step }) => {
    const entries = data.cards.filter((card) => card.pack === pack).sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
    const rows = Math.ceil(entries.length / 2);
    return entries.map(({ id }, i) => ({
      id,
      label: variants[id] ?? id,
      x: x + Math.floor(i / rows) * step,
      y: 193 + (i % rows) * 37,
      width: step - 43,
    }));
  }),
  ...deckColumns.flatMap(({ track, x }) =>
    data.cards
      .filter((card) => card.pack === 5 && card.track === track)
      .map(({ id, title }, i) => ({ id, label: title, x, y: 236 + i * 39, width: 301 })),
  ),
];
