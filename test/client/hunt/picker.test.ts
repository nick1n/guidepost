import { expect, it } from "vitest";
import { getDigit, selectDigit } from "#lib/kdm/hunt/picker.ts";

it("maps every tens and ones roll to its card, including 00 as card 0", () => {
  for (let tens = 0; tens <= 9; tens++) {
    for (let ones = 0; ones <= 9; ones++) {
      const afterTens = selectDigit(47, 10, tens);
      const afterOnes = selectDigit(47, 1, ones);
      const expected = tens * 10 + ones;
      expect(getDigit(expected, 10)).toBe(tens);
      expect(getDigit(expected, 1)).toBe(ones);
      expect(selectDigit(afterTens, 1, ones)).toBe(expected);
      expect(selectDigit(afterOnes, 10, tens)).toBe(expected);
    }
  }

  expect(selectDigit(0, 10, 0)).toBe(0);
  expect(selectDigit(0, 1, 0)).toBe(0);
});
