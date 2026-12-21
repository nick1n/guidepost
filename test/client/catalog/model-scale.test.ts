import { describe, expect, it } from "vitest";
import { editionModelScales } from "#lib/kdm-data.ts";
import type { Edition } from "#lib/types/index.ts";

const physical: Edition = { id: "first-run", label: "First Run", format: "physical" };

describe("edition model scales", () => {
  it("shows shared marks on every edition and extra marks only on the specified release", () => {
    const item = { scales: ["medium"] } satisfies Pick<Edition, "scales">;
    expect(editionModelScales(item, { ...physical, scales: ["medium", "mini"] })).toEqual(["mini", "medium"]);
    expect(editionModelScales(item, physical)).toEqual(["medium"]);
  });

  it("supports edition-only scales", () => {
    expect(editionModelScales({}, { ...physical, scales: ["xl"] })).toEqual(["xl"]);
    expect(editionModelScales({}, physical)).toEqual([]);
  });

  it("does not infer scales from size, tags or release names", () => {
    const item = { tags: ["scale-large"], size: "50", scales: undefined };
    expect(editionModelScales(item, { ...physical, label: "Painters", size: "30" })).toEqual([]);
  });
});
