import { layoutCard } from "#routes/kdm/reference-card/card.ts";
import { cardFromTemplate } from "#routes/kdm/reference-card/templates.ts";
import { describe, expect, it, vi } from "vitest";

function measurementContext() {
  const state = {
    font: "",
    letterSpacing: "",
    textAlign: "left",
    textBaseline: "middle",
    save() {},
    restore() {},
    measureText: vi.fn((text: string) => {
      const size = Number(state.font.match(/([\d.]+)px/)?.[1] ?? 30);
      const width = text.length * size * 0.5;
      return {
        width,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: width,
        actualBoundingBoxAscent: size * 0.7,
        actualBoundingBoxDescent: size * 0.3,
      };
    }),
  };
  return { context: state as unknown as CanvasRenderingContext2D, measureText: state.measureText };
}

describe("reference card layout", () => {
  it("reports squeezed headers and overlapping body ink before painting", () => {
    const { context } = measurementContext();
    const card = {
      ...cardFromTemplate("analyze"),
      title: "W".repeat(60),
      subtitle: "W".repeat(90),
      content: "Agyp\nAgyp",
      bodySizeStep: "Custom" as const,
      bodySize: 42,
      lineHeight: 18,
    };
    const layout = layoutCard(context, card, {} as CanvasImageSource);

    expect(layout.diagnostics).toMatchObject({ fits: true, bodyOverlap: true, titleOverflow: true, subtitleOverflow: true });
    expect(layout.body.rows.filter((row) => row.kind === "line")).toHaveLength(2);
    expect(layout.footer.lines.every((line) => line.y > layout.body.bottom)).toBe(true);
  });

  it("reuses positioned text on artwork edits and remeasures after fonts reload", () => {
    const { context, measureText } = measurementContext();
    const card = cardFromTemplate("analyze");
    const atlas = {} as CanvasImageSource;
    const initial = layoutCard(context, card, atlas);
    measureText.mockClear();
    const recolored = layoutCard(context, { ...card, headerTop: "#ffffff", bodyColor: "#000000" }, atlas);

    expect(recolored.body).toBe(initial.body);
    expect(recolored.header).toBe(initial.header);
    expect(measureText).not.toHaveBeenCalled();

    layoutCard(context, card, {} as CanvasImageSource);
    expect(measureText).toHaveBeenCalled();
  });

  it("uses fitted paragraph spacing only in Custom mode", () => {
    const { context } = measurementContext();
    const atlas = {} as CanvasImageSource;
    const card = { ...cardFromTemplate("analyze"), fittedParagraphGap: 14, paragraphGap: 29 };
    const custom = layoutCard(context, { ...card, bodySizeStep: "Custom" }, atlas);
    const preset = layoutCard(context, { ...card, bodySizeStep: "Medium" }, atlas);

    expect(custom.diagnostics.paragraphGap).toBe(14);
    expect(preset.diagnostics.paragraphGap).toBe(29);
  });
});
