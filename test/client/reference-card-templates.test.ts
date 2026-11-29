import { cardTypes } from "#routes/kdm/reference-card/card.ts";
import { cardFromTemplate, mergeTemplateEdits } from "#routes/kdm/reference-card/templates.ts";
import { describe, expect, it } from "vitest";

describe("keeping edits when applying a reference card template", () => {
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
