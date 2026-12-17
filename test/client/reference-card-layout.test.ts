import { KD_ICONS } from "#lib/constants.ts";
import { positionBody } from "#lib/kdm/edit/render/body-layout.ts";
import { bodyOutlineScale, bodyPadding, cardGeometry, dividerThickness } from "#lib/kdm/edit/render/geometry.ts";
import { cardSize } from "#lib/kdm/edit/model/card.ts";
import { drawCard, layoutCard } from "#lib/kdm/edit/render/renderer.ts";
import { cardFromTemplate } from "#lib/kdm/edit/model/templates.ts";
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
      ...cardFromTemplate("a"),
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
    const card = cardFromTemplate("c");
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

  it("lays out recipe ingredients below the subtitle band", () => {
    const { context } = measurementContext();
    const atlas = {} as CanvasImageSource;
    const card = cardFromTemplate("c");
    const recipe = layoutCard(context, card, atlas);
    const ingredients = recipe.body.rows.filter((row) => row.kind === "line");

    expect(recipe.diagnostics).toMatchObject({ fits: true, bodyClipped: false, titleOverflow: false, subtitleOverflow: false });
    expect(ingredients).toHaveLength(2);
    expect(ingredients[0].y - recipe.header.subtitle.y).toBeLessThan(60);
    expect(recipe.header.title.x).toBe(bodyPadding);
    expect(ingredients[0].runs[0].x).toBeGreaterThanOrEqual(bodyPadding);

    const reference = layoutCard(context, { ...card, layout: undefined }, atlas);
    expect(reference.header.title.y).toBeGreaterThan(recipe.header.title.y);
    expect(reference.body.rows.find((row) => row.kind === "line")?.y).toBeGreaterThan(ingredients[0].y);
  });

  it.each(["a", "c", "m"] as const)("keeps %s content above the bottom 60 px", (id) => {
    const { context } = measurementContext();
    const atlas = {} as CanvasImageSource;
    const card = cardFromTemplate(id);
    const withoutFooter = layoutCard(context, { ...card, footer: "" }, atlas);
    const withFooter = layoutCard(context, { ...card, footer: "Timing footer" }, atlas);
    const reserved = layoutCard(context, { ...card, footer: "  ", reserveFooterSpace: true }, atlas);

    expect(withoutFooter.body.bottom).toBe(612);
    expect(withFooter.body.bottom).toBeLessThan(612);
    expect(withoutFooter.backgroundBottom).toBe(672);
    expect(withFooter.footer.visible || withFooter.recipeFooter).toBeTruthy();
    expect(reserved.body.rows).toEqual(withFooter.body.rows);
    expect(reserved.armorBonus).toEqual(withFooter.armorBonus);
    expect(reserved.footer.visible).toBe(false);
    expect(reserved.recipeFooter).toBeUndefined();
    expect(reserved.backgroundBottom).toBe(672);
  });

  it.each([
    { footer: "", reserveFooterSpace: true, bodyOffset: 120 },
    { footer: "", reserveFooterSpace: false, bodyOffset: 120 },
    { footer: "Timing footer", reserveFooterSpace: true, bodyOffset: 120 },
    { footer: "", reserveFooterSpace: false, bodyOffset: -120, bleedMargin: 48 },
  ])("preserves line height past the body boundary with options %j", (options) => {
    const { context } = measurementContext();
    const atlas = {} as ImageBitmap;
    const fillText = vi.fn<(text: string, x: number, y: number) => void>();
    const rect = vi.fn();
    Object.assign(context, {
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      rect,
      fillText,
      clip: vi.fn(),
      translate: vi.fn(),
    });
    const card = {
      ...cardFromTemplate("i"),
      ...options,
      title: "",
      subtitle: "",
      background: "White" as const,
      textOutline: false,
      content: [...Array(8).fill("A rule."), "Last rule."].join("\n"),
      bodySizeStep: "Custom" as const,
      bodySize: 42,
      lineHeight: 46.3,
    };
    const unshifted = layoutCard(context, { ...card, bodyOffset: 0 }, atlas);
    const lines = unshifted.body.rows.filter((row) => row.kind === "line");
    const lastLine = lines.at(-1)!;
    const expectedY = lastLine.y + card.bodyOffset;

    if (card.bodyOffset < 0) {
      expect(lines[0].y + card.bodyOffset - card.bodySize * 0.7).toBeLessThan(unshifted.body.top);
    } else {
      expect(expectedY + card.bodySize * 0.3).toBeGreaterThan(unshifted.body.bottom);
    }
    expect(drawCard(context, card, { atlas })).toMatchObject({ size: 42, lineHeight: 46.3, bodyClipped: false });
    const margin = card.bleedMargin ?? bodyPadding;
    expect(rect).toHaveBeenLastCalledWith(margin, margin, cardSize - 2 * margin, cardSize - 2 * margin);
    expect(fillText).toHaveBeenLastCalledWith("Last rule.", lastLine.runs[0].x, expectedY);
    const bodyBaselines = fillText.mock.calls.slice(-9).map(([, , y]) => y);
    expect(bodyBaselines).toHaveLength(9);
    for (const [index, y] of bodyBaselines.slice(1).entries()) {
      expect(y - bodyBaselines[index]).toBeCloseTo(card.lineHeight);
    }
  });

  it("raises the footer with the bottom bleed while preserving its text spacing", () => {
    const { context } = measurementContext();
    const atlas = {} as CanvasImageSource;
    const card = { ...cardFromTemplate("i"), footer: "First row\nSecond row", bleedMargin: 60 };
    const baseline = layoutCard(context, card, atlas).footer;
    const inset = layoutCard(context, { ...card, bleedMargin: 82 }, atlas).footer;
    expect(inset.visible).toBe(true);
    expect(inset.top).toBe(baseline.top - 22);
    expect(inset.lines.map(({ y }) => y)).toEqual(baseline.lines.map(({ y }) => y - 22));
  });

  it("uses the same subtitle font and spacing in all three card layouts", () => {
    const { context } = measurementContext();
    const atlas = {} as CanvasImageSource;
    const subtitle = "A card subtitle";
    const standard = layoutCard(context, { ...cardFromTemplate("a"), subtitle }, atlas).header.subtitle.runs;
    for (const id of ["c", "m"] as const) {
      const runs = layoutCard(context, { ...cardFromTemplate(id), subtitle }, atlas).header.subtitle.runs;
      expect(runs).toEqual(standard);
    }
  });

  it("reserves space above armor rules only when the card has an armor bonus", () => {
    const { context } = measurementContext();
    const atlas = {} as CanvasImageSource;
    const card = cardFromTemplate("m");
    const layout = layoutCard(context, card, atlas);
    expect(layout.armorBonus?.value).toBe("+1");
    const locations = layout.armorBonus?.lines.flat().filter(({ text }) => text.trim());
    expect(locations?.map(({ text }) => text)).toEqual([
      KD_ICONS["hit-head"],
      KD_ICONS["hit-arms"],
      KD_ICONS["hit-body"],
      KD_ICONS["hit-waist"],
      KD_ICONS["hit-legs"],
    ]);
    expect(locations?.filter(({ muted }) => muted).map(({ text }) => text)).toEqual([KD_ICONS["hit-arms"], KD_ICONS["hit-legs"]]);
    expect(layout.armorBonus?.shieldY).toBe(293);
    expect(layout.footer.visible).toBe(false);
    expect(layout.body.top).toBeGreaterThan(cardGeometry(card.layout).headerHeight);

    const valueOnly = layoutCard(context, { ...card, armorBonus: "+2" }, atlas);
    expect(valueOnly.armorBonus).toMatchObject({ value: "+2", lines: [] });
    expect(valueOnly.body.top).toBeLessThan(layout.body.top);

    const omitted = layoutCard(context, { ...card, armorBonus: "" }, atlas);
    expect(omitted.armorBonus).toBeUndefined();
    expect(omitted.body.top).toBe(cardGeometry(card.layout).headerHeight);
  });

  it("reports overflowing armor locations and recovers after shortening them on the same context", () => {
    const { context } = measurementContext();
    const atlas = {} as CanvasImageSource;
    const card = { ...cardFromTemplate("m"), content: "A short rule." };
    const initial = layoutCard(context, card, atlas);
    const overflowing = layoutCard(context, { ...card, armorBonus: "+1\n" + Array(6).fill(":hit-head:").join("\n") }, atlas);

    expect(initial.diagnostics.armorBonusOverflow).toBe(false);
    expect(overflowing.diagnostics.armorBonusOverflow).toBe(true);
    expect(overflowing.armorBonus).toBeUndefined();
    expect(overflowing.body.top).toBe(cardGeometry(card.layout).headerHeight);
    expect(overflowing.body.bottom).toBe(initial.body.bottom);

    const recovered = layoutCard(context, card, atlas);
    expect(recovered.diagnostics.armorBonusOverflow).toBe(false);
    expect(recovered.armorBonus).toEqual(initial.armorBonus);
    expect(recovered.body.rows).toEqual(initial.body.rows);
    expect(recovered.body.top).toBe(initial.body.top);
  });

  it("raises the armor bonus above the rules when a timing footer is present", () => {
    const { context } = measurementContext();
    const atlas = {} as CanvasImageSource;
    const card = { ...cardFromTemplate("m"), content: "A rule.", footer: "- When you are attacked -" };
    const withFooter = layoutCard(context, card, atlas);
    const withoutFooter = layoutCard(context, { ...card, footer: "" }, atlas);

    expect(withFooter.footer.visible).toBe(true);
    expect(withFooter.armorBonus).toMatchObject({ value: "+1", shieldY: 218 });
    expect(withFooter.backgroundBottom).toBe(withFooter.footer.top);
    expect(withoutFooter.footer.visible).toBe(false);
    expect(withoutFooter.armorBonus).toMatchObject({ value: "+1", shieldY: 264 });
    const line = withoutFooter.body.rows.find((row) => row.kind === "line")!;
    const size = withoutFooter.diagnostics.size;
    expect(line.y - size * 0.7 - (size * bodyOutlineScale) / 2).toBeCloseTo(withoutFooter.body.top + 2);
  });

  it.each(["", "Timing footer"])("keeps both armor dividers around the rules with footer %j", (footer) => {
    const { context } = measurementContext();
    const atlas = {} as CanvasImageSource;
    const card = { ...cardFromTemplate("m"), armorBonus: "+1", content: "A short rule.", edgeRules: true, footer };

    for (const bodySizeStep of ["Autofit", "Medium"] as const) {
      const { body, diagnostics } = layoutCard(context, { ...card, bodySizeStep }, atlas);
      const [above, below] = body.rows.filter((row) => row.kind === "edge");
      const line = body.rows.find((row) => row.kind === "line")!;
      expect(above.y - dividerThickness / 2).toBeCloseTo(body.top + 2);
      expect(below.y + dividerThickness / 2).toBeLessThanOrEqual(body.bottom);
      expect(above.y + dividerThickness / 2).toBeLessThan(line.y - diagnostics.size * 0.7);
      expect(below.y - dividerThickness / 2).toBeGreaterThan(line.y + diagnostics.size * 0.3);
    }
  });

  it.each(["", "Timing footer"])("keeps armor rules in place when the outline is toggled with footer %j", (footer) => {
    const { context } = measurementContext();
    const atlas = {} as CanvasImageSource;
    const card = {
      ...cardFromTemplate("m"),
      armorBonus: "+1",
      content: "A short rule.",
      alignment: "left" as const,
      footer,
    };

    for (const bodySizeStep of ["Autofit", "Medium"] as const) {
      const plain = layoutCard(context, { ...card, bodySizeStep, textOutline: false }, atlas);
      const outlined = layoutCard(context, { ...card, bodySizeStep, textOutline: true }, atlas);
      expect(outlined.body.rows).toEqual(plain.body.rows);
      expect(outlined.diagnostics).toMatchObject({ size: plain.diagnostics.size, fits: true, bodyClipped: false });
    }
  });

  it("fits armor rules between the shield and footer at an intermediate size", () => {
    const { context } = measurementContext(0.34);
    const card = {
      ...cardFromTemplate("m"),
      armorBonus: "+1",
      bodySizeStep: "Autofit" as const,
      textOutline: true,
      content: Array(4).fill("A short rules line.").join("\n"),
      footer: "- When you are attacked -",
    };
    const { body, diagnostics, footer } = layoutCard(context, card, {} as CanvasImageSource);
    const lines = body.rows.filter((row) => row.kind === "line");
    const inkTop = lines[0].y - diagnostics.size * 0.7;
    const inkBottom = lines.at(-1)!.y + diagnostics.size * 0.3;

    expect(diagnostics).toMatchObject({ size: 40, fits: true, bodyClipped: false });
    expect(inkTop - (diagnostics.size * bodyOutlineScale) / 2).toBeCloseTo(body.top + 2);
    expect(footer.top - inkBottom).toBeLessThan(24);
  });

  it("centers the visible text of the Knocked Down survivors card between the header and footer", () => {
    const { context } = measurementContext(0.34);
    const card = cardFromTemplate("r");
    const { body, diagnostics } = layoutCard(context, card, {} as CanvasImageSource);
    const lines = body.rows.filter((row) => row.kind === "line");
    const inkTop = lines[0].y - diagnostics.size * 0.7;
    const inkBottom = lines.at(-1)!.y + diagnostics.size * 0.3;

    expect(diagnostics).toMatchObject({ fits: true, bodyClipped: false });
    expect(inkTop - cardGeometry(card.layout).headerHeight).toBeCloseTo(body.bottom - inkBottom);

    const longer = layoutCard(
      context,
      { ...card, content: card.content + "\nAn extra line.\nAnother extra line.\nA third extra line." },
      {} as CanvasImageSource,
    );
    expect(longer.diagnostics.fits).toBe(false);
    expect(longer.diagnostics.size).toBe(diagnostics.size);
  });

  it("applies the requested vertical offsets to the Knocked Down survivors card", () => {
    const { context } = measurementContext();
    const atlas = {} as CanvasImageSource;
    const card = cardFromTemplate("r");
    const original = layoutCard(context, card, atlas);

    for (const bodyOffset of [-32, 32]) {
      const shifted = layoutCard(context, { ...card, bodyOffset }, atlas);
      expect(shifted.body.rows.map(({ y }) => y)).toEqual(original.body.rows.map(({ y }) => y + bodyOffset));
    }
  });

  it("reports squeezed headers and overlapping body ink before painting", () => {
    const { context } = measurementContext();
    const card = {
      ...cardFromTemplate("a"),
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

  it("allows slight overlap between measured lines before warning", () => {
    const { context } = measurementContext();
    const atlas = {} as CanvasImageSource;
    const card = { ...cardFromTemplate("a"), content: "Agyp\nAgyp", bodySizeStep: "Custom" as const, bodySize: 42 };

    expect(layoutCard(context, { ...card, lineHeight: 40.5 }, atlas).diagnostics.bodyOverlap).toBe(false);
    expect(layoutCard(context, { ...card, lineHeight: 39 }, atlas).diagnostics.bodyOverlap).toBe(true);
  });

  it("reuses positioned text on artwork edits and remeasures after fonts reload", () => {
    const { context, measureText } = measurementContext();
    const card = cardFromTemplate("a");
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
    const card = { ...cardFromTemplate("a"), fittedParagraphGap: 14, paragraphGap: 29 };
    const custom = layoutCard(context, { ...card, bodySizeStep: "Custom" }, atlas);
    const preset = layoutCard(context, { ...card, bodySizeStep: "Medium" }, atlas);

    expect(custom.diagnostics.paragraphGap).toBe(14);
    expect(preset.diagnostics.paragraphGap).toBe(29);
  });
});
