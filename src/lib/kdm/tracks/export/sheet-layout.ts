import type { TrackSheetLayout } from "#lib/types/gen/kdm-track-sheet-layout.js";
import deckData from "../data/decks.json" with { type: "json" };
import data from "../data/cards.json" with { type: "json" };
import packData from "../data/packs.json" with { type: "json" };
import layout from "../data/sheet-layout.json" with { type: "json" };

// Native 2550 x 3300 sheet coordinates shared by template generation and PDF export.
export const sheetLayout = layout as TrackSheetLayout;
const { eventGrid, row18: row, packs: packLayout, decks: deckLayout } = sheetLayout;

export const eventY = (event: number) => eventGrid.firstY + ((event - 1) % eventGrid.rowsPerPage) * eventGrid.step;

export const row18 = eventGrid.rows[18].map((id, index) => ({
  id,
  x: row.x + row.step * index,
  y: eventY(18),
  title: data.cards.find((card) => card.id === id)!.title,
}));

export const packHeadings = packLayout.columns.map(({ pack, x }, i) => ({
  x: x - packLayout.headingInset,
  width: (packLayout.columns[i + 1]?.x ?? packLayout.rightEdge) - x - packLayout.headingGap,
  label: `Pack ${pack}: ${packData.packs.find(({ id }) => id === pack)!.title.replaceAll("'", "’")}`,
}));

export const deckColumns = deckLayout.columns.map(({ track, x }) => ({ track, x, label: deckData.decks[track].name }));

export const packBoxes = [
  ...packLayout.columns.flatMap(({ pack, x, step }) => {
    if (step === undefined) return [];
    const entries = data.cards.filter((card) => card.pack === pack).sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
    const rows = Math.ceil(entries.length / 2);
    return entries.map(({ id }, i) => ({
      id,
      label: packLayout.variantLabels[id] ?? id,
      x: x + Math.floor(i / rows) * step,
      y: packLayout.firstY + (i % rows) * packLayout.rowStep,
      width: step - packLayout.labelGap,
    }));
  }),
  ...deckColumns.flatMap(({ track, x }) =>
    data.cards
      .filter((card) => card.pack === 5 && card.track === track)
      .map(({ id, title }, i) => ({ id, label: title, x, y: deckLayout.firstY + i * deckLayout.rowStep, width: deckLayout.labelWidth })),
  ),
];
