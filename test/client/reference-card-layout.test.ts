import { KD_ICONS } from "#lib/constants.ts";
import { positionBody } from "#lib/kdm/edit/body-layout.ts";
import { cardGeometry } from "#lib/kdm/edit/card-geometry.ts";
import { layoutCard } from "#lib/kdm/edit/card-renderer.ts";
import { cardFromTemplate } from "#lib/kdm/edit/templates.ts";
import { describe, expect, it, vi } from "vitest";

function measurementContext(widthRatio = 0.5) {
  const state = {
    font: "",
    letterSpacing: "",
    textAlign: "left",
    textBaseline: "middle",
    save() {},
    restore() {},
    measureText: vi.fn((text: string) => {
      const size = Number(state.font.match(/([\d.]+)px/)?.[1] ?? 30);
      const width = text.length * size * widthRatio;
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
  it("measures finished lines only at the chosen Autofit size", () => {
    const { context, measureText } = measurementContext();
    const text = "alpha beta gamma";
    const content = Array(8).fill(text).join("\n");
    const { rows, diagnostics } = positionBody(context, {
      ...cardFromTemplate("analyze"),
      bodySizeStep: "Autofit",
      availableHeight: 280,
      content,
    });

    expect(diagnostics.size).toBeLessThan(42);
    expect(rows.filter((row) => row.kind === "line")).toHaveLength(8);
    expect(measureText.mock.calls.filter(([measured]) => measured === text)).toHaveLength(8);
  });

  it("measures subtitle icons and emphasis at their rendered widths", () => {
    const { context } = measurementContext();
    const atlas = {} as CanvasImageSource;
    const card = cardFromTemplate("crafting-recipe");
    const icons = layoutCard(context, { ...card, subtitle: ":require:".repeat(9) }, atlas);
    expect(icons.header.subtitle.runs.map(({ text }) => text)).toEqual(Array(9).fill(KD_ICONS.require));
    expect(icons.diagnostics.subtitleOverflow).toBe(false);

    const styled = layoutCard(context, { ...card, subtitle: ":require: **Blacksmith** *required* :unknown:" }, atlas);
    expect(styled.header.subtitle.runs).toEqual([
      expect.objectContaining({ text: KD_ICONS.require, font: expect.stringContaining("KD Icons") }),
      expect.objectContaining({ text: " " }),
      expect.objectContaining({ text: "Blacksmith", font: expect.stringContaining("700") }),
      expect.objectContaining({ text: " " }),
      expect.objectContaining({ text: "required", italic: true }),
      expect.objectContaining({ text: " " }),
      expect.objectContaining({ text: ":unknown:" }),
    ]);
  });

  it("lays out recipe ingredients below the subtitle band with room to use the full card", () => {
    const { context } = measurementContext();
    const atlas = {} as CanvasImageSource;
    const card = cardFromTemplate("crafting-recipe");
    const recipe = layoutCard(context, card, atlas);
    const ingredients = recipe.body.rows.filter((row) => row.kind === "line");

    expect(recipe.diagnostics).toMatchObject({ fits: true, bodyClipped: false, titleOverflow: false, subtitleOverflow: false });
    expect(ingredients).toHaveLength(2);
    expect(ingredients[0].y - recipe.header.subtitle.y).toBeLessThan(60);
    expect(ingredients[0].runs[0].x).toBe(recipe.header.title.x);
    expect(recipe.body.bottom).toBe(672);

    const reference = layoutCard(context, { ...card, layout: undefined }, atlas);
    expect(reference.header.title.y).toBeGreaterThan(recipe.header.title.y);
    expect(reference.body.rows.find((row) => row.kind === "line")?.y).toBeGreaterThan(ingredients[0].y);
  });

  it("centers the visible text of the Knocked Down survivors card between the header and footer", () => {
    const { context } = measurementContext(0.34);
    const card = cardFromTemplate("knocked-down-survivors");
    const { body, diagnostics } = layoutCard(context, card, {} as CanvasImageSource);
    const lines = body.rows.filter((row) => row.kind === "line");
    const inkTop = lines[0].y - diagnostics.size * 0.7;
    const inkBottom = lines.at(-1)!.y + diagnostics.size * 0.3;

    expect(diagnostics).toMatchObject({ fits: true, bodyClipped: false });
    expect(inkTop - cardGeometry(card.layout).headerHeight).toBeCloseTo(body.bottom - inkBottom);

    const longer = layoutCard(
      context,
      { ...card, content: card.content + "\nAn extra line.\nAnother extra line." },
      {} as CanvasImageSource,
    );
    expect(longer.diagnostics).toMatchObject({ fits: false, bodyClipped: true });
  });

  it("applies vertical offsets to the tightly fitted Knocked Down survivors card", () => {
    const { context } = measurementContext();
    const atlas = {} as CanvasImageSource;
    const card = cardFromTemplate("knocked-down-survivors");
    const original = layoutCard(context, card, atlas);

    for (const bodyOffset of [-16, 16]) {
      const shifted = layoutCard(context, { ...card, bodyOffset }, atlas);
      expect(shifted.body.rows.map(({ y }) => y)).toEqual(original.body.rows.map(({ y }) => y + bodyOffset));
    }
  });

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
