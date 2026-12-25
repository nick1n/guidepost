import { expect, it } from "vitest";
import { cardCode, cardLocation, cardMatches, isBaseGregalopeLocation } from "#lib/kdm/tracks/card-location.ts";

it("uses the explicit base card when opening Gregalope from the index", () => {
  const code = cardCode(cardLocation("38", "index"));
  expect(isBaseGregalopeLocation(code)).toBe(true);
  expect(cardMatches(code, true).map((card) => card.id)).toEqual(["38"]);
});

it("uses the shared preference for live Gregalope and preserves direct edition links", () => {
  const code = cardCode(cardLocation("38/ce", "deck"));
  expect(code).toBe("38");
  expect(cardMatches(code, true).map((card) => card.id)).toEqual(["38/ce"]);
  expect(cardMatches(code, false).map((card) => card.id)).toEqual(["38"]);
  const direct = cardCode(cardLocation("38/ce", "direct"));
  expect(cardMatches(direct, false).map((card) => card.id)).toEqual(["38/ce"]);
});
