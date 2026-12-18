import { cardAccentColor, cardTypes, applyCardType, type CardType } from "#lib/kdm/edit/model/card.ts";
import { cardFromTemplate, mergeTemplateEdits, type TemplateId } from "#lib/kdm/edit/model/templates.ts";
import { describe, expect, it } from "vitest";

describe("changing a reference card header type", () => {
  it.each([
    ["a", "Require", "crafting-recipe"],
    ["c", "Armor Set", "armor-set"],
    ["m", "Ability", undefined],
  ] as const)("switches %s to %s while preserving body fields", (template, type, layout) => {
    const card = { ...cardFromTemplate(template), accentColor: "#abcdef" };
    const draft = { ...card };
    const changed = applyCardType(draft, type);
    expect(changed).toBe(draft);
    const { primaryColor, secondaryColor, headerWatermarks } = cardTypes[type];

    expect(changed).toMatchObject({ type, primaryColor, secondaryColor, headerWatermarks });
    expect(changed.layout).toBe(layout);
    expect(changed).not.toHaveProperty("accentColor");
    if (!layout) expect(changed).not.toHaveProperty("layout");
    for (const field of ["background", "ribbon", "content", "additionalText", "title", "footer"] as const) {
      expect(changed[field]).toEqual(card[field]);
    }
  });

  it.each(["Custom", "Custom recipe"] as const)("preserves the visible header when choosing %s", (type) => {
    const card = cardFromTemplate("m");
    const changed = applyCardType({ ...card }, type);

    expect(changed).toEqual({
      ...card,
      type,
      layout: type === "Custom recipe" ? "crafting-recipe" : undefined,
      accentColor: cardAccentColor(card),
    });
    if (type === "Custom") expect(changed).not.toHaveProperty("layout");
    expect(applyCardType({ ...card, accentColor: "#abcdef" }, type).accentColor).toBe("#abcdef");
  });

  it.each([
    ["ability", "Armor Set", "armor set"],
    ["   ", "Disorder", "disorder"],
    ["ability", "Require", "ability"],
    ["A chosen subtitle", "Armor Set", "A chosen subtitle"],
  ] as const)("changes subtitle %s appropriately for %s", (subtitle, type, expected) => {
    expect(applyCardType({ ...cardFromTemplate("a"), subtitle }, type).subtitle).toBe(expected);
  });
});

describe("keeping edits when applying a reference card template", () => {
  it.each([
    ["a", "Require", "m", "j"],
    ["c", "Armor Set", "a", "c"],
    ["m", "Ability", "c", "m"],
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
          primaryColor: changed.primaryColor,
          secondaryColor: changed.secondaryColor,
          headerWatermarks: changed.headerWatermarks,
          content: template.content,
          ribbon: template.ribbon,
          background: template.background,
        });
        expect(merged.card.layout).toBe(changed.layout);
        expect(cardAccentColor(merged.card)).toBe(cardAccentColor(changed));
      }
    },
  );

  it("keeps the chosen preset header across template changes with no effect on the new body or ribbon", () => {
    const glassMask = cardFromTemplate("f");
    const { primaryColor, secondaryColor, headerWatermarks } = cardTypes.Strain;
    const strain = { type: "Strain", primaryColor, secondaryColor, headerWatermarks } as const;

    const analyze = cardFromTemplate("a");
    const first = mergeTemplateEdits(analyze, { ...glassMask, ...strain }, glassMask);
    expect(first.card).toMatchObject({ ...strain, content: analyze.content, ribbon: analyze.ribbon, background: analyze.background });

    const brokenRib = cardFromTemplate("j");
    const second = mergeTemplateEdits(brokenRib, first.card, first.baseline);
    expect(second.card).toMatchObject({
      ...strain,
      content: brokenRib.content,
      ribbon: brokenRib.ribbon,
      background: brokenRib.background,
    });
  });

  it("keeps individually customized fields and fills untouched fields from the template", () => {
    const glassMask = cardFromTemplate("f");
    const analyze = cardFromTemplate("a");
    const merged = mergeTemplateEdits(analyze, { ...glassMask, type: "Custom", primaryColor: "#abcdef" }, glassMask);

    expect(merged.card).toMatchObject({
      type: "Custom",
      primaryColor: "#abcdef",
      secondaryColor: analyze.secondaryColor,
      headerWatermarks: analyze.headerWatermarks,
    });
  });
});
