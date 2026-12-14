import { cardHeaderBorder, cardTypes, applyCardType, type CardType } from "#lib/kdm/edit/card-model.ts";
import { cardFromTemplate, mergeTemplateEdits, type TemplateId } from "#lib/kdm/edit/templates.ts";
import { describe, expect, it } from "vitest";

describe("changing a reference card header type", () => {
  it.each([
    ["analyze", "Require", "crafting-recipe"],
    ["crafting-recipe", "Armor Set", "armor-set"],
    ["clothed-satiated", "Ability", undefined],
  ] as const)("switches %s to %s while preserving body fields", (template, type, layout) => {
    const card = { ...cardFromTemplate(template), headerBorder: "#abcdef" };
    const draft = { ...card };
    const changed = applyCardType(draft, type);
    expect(changed).toBe(draft);
    const { headerTop, headerBottom, headerWatermarks } = cardTypes[type];

    expect(changed).toMatchObject({ type, headerTop, headerBottom, headerWatermarks });
    expect(changed.layout).toBe(layout);
    expect(changed).not.toHaveProperty("headerBorder");
    if (!layout) expect(changed).not.toHaveProperty("layout");
    for (const field of ["background", "ribbon", "content", "armorBonus", "title", "footer"] as const) {
      expect(changed[field]).toEqual(card[field]);
    }
  });

  it.each(["Custom", "Custom recipe"] as const)("preserves the visible header when choosing %s", (type) => {
    const card = cardFromTemplate("clothed-satiated");
    const changed = applyCardType({ ...card }, type);

    expect(changed).toEqual({
      ...card,
      type,
      layout: type === "Custom recipe" ? "crafting-recipe" : undefined,
      headerBorder: cardHeaderBorder(card),
    });
    if (type === "Custom") expect(changed).not.toHaveProperty("layout");
    expect(applyCardType({ ...card, headerBorder: "#abcdef" }, type).headerBorder).toBe("#abcdef");
  });

  it.each([
    ["ability", "Armor Set", "armor set"],
    ["   ", "Disorder", "disorder"],
    ["ability", "Require", "ability"],
    ["A chosen subtitle", "Armor Set", "A chosen subtitle"],
  ] as const)("changes subtitle %s appropriately for %s", (subtitle, type, expected) => {
    expect(applyCardType({ ...cardFromTemplate("analyze"), subtitle }, type).subtitle).toBe(expected);
  });
});

describe("keeping edits when applying a reference card template", () => {
  it.each([
    ["analyze", "Require", "clothed-satiated", "broken-rib"],
    ["crafting-recipe", "Armor Set", "analyze", "crafting-recipe"],
    ["clothed-satiated", "Ability", "crafting-recipe", "clothed-satiated"],
  ] satisfies [TemplateId, CardType, TemplateId, TemplateId][])(
    "keeps the %s header changed to %s through %s and %s templates",
    (source, type, firstTemplate, secondTemplate) => {
      const baseline = cardFromTemplate(source);
      const changed = applyCardType({ ...baseline }, type);
      let merged = { card: changed, baseline };
      for (const id of [firstTemplate, secondTemplate]) {
        const template = cardFromTemplate(id);
        merged = mergeTemplateEdits(template, merged.card, merged.baseline);
        expect(merged.card).toMatchObject({
          type,
          headerTop: changed.headerTop,
          headerBottom: changed.headerBottom,
          headerWatermarks: changed.headerWatermarks,
          content: template.content,
          ribbon: template.ribbon,
          background: template.background,
        });
        expect(merged.card.layout).toBe(changed.layout);
        expect(cardHeaderBorder(merged.card)).toBe(cardHeaderBorder(changed));
      }
    },
  );

  it("keeps the chosen preset header across template changes with no effect on the new body or ribbon", () => {
    const glassMask = cardFromTemplate("glass-mask");
    const { headerTop, headerBottom, headerWatermarks } = cardTypes.Strain;
    const strain = { type: "Strain", headerTop, headerBottom, headerWatermarks } as const;

    const analyze = cardFromTemplate("analyze");
    const first = mergeTemplateEdits(analyze, { ...glassMask, ...strain }, glassMask);
    expect(first.card).toMatchObject({ ...strain, content: analyze.content, ribbon: analyze.ribbon, background: analyze.background });

    const brokenRib = cardFromTemplate("broken-rib");
    const second = mergeTemplateEdits(brokenRib, first.card, first.baseline);
    expect(second.card).toMatchObject({
      ...strain,
      content: brokenRib.content,
      ribbon: brokenRib.ribbon,
      background: brokenRib.background,
    });
  });

  it("keeps individually customized fields and fills untouched fields from the template", () => {
    const glassMask = cardFromTemplate("glass-mask");
    const analyze = cardFromTemplate("analyze");
    const merged = mergeTemplateEdits(analyze, { ...glassMask, type: "Custom", headerTop: "#abcdef" }, glassMask);

    expect(merged.card).toMatchObject({
      type: "Custom",
      headerTop: "#abcdef",
      headerBottom: analyze.headerBottom,
      headerWatermarks: analyze.headerWatermarks,
    });
  });
});
