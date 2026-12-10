import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { huntImages, selectDigit } from "#lib/kdm/hunt/cards.ts";
import { huntExpansionIds, huntExpansions } from "#lib/kdm/hunt/expansions.ts";
import { huntDefaults, type HuntOption } from "#lib/kdm/hunt/preference-store.ts";

const sets: readonly HuntOption[] = ["fen", "kekasi", "ccg"];

it("maps every tens and ones roll to its card, including 00 as card 0", () => {
  for (let tens = 0; tens <= 9; tens++) {
    for (let ones = 0; ones <= 9; ones++) {
      const afterTens = selectDigit(47, 10, tens);
      const afterOnes = selectDigit(47, 1, ones);
      const expected = tens * 10 + ones;
      expect(selectDigit(afterTens, 1, ones)).toBe(expected);
      expect(selectDigit(afterOnes, 10, tens)).toBe(expected);
    }
  }

  expect(selectDigit(0, 10, 0)).toBe(0);
  expect(selectDigit(0, 1, 0)).toBe(0);
});

it("provides an existing shared back and a positive aspect ratio for each deck", () => {
  for (const option of sets) {
    const images = huntImages(1, { ...huntDefaults, option });
    expect(existsSync(resolve("static", images.back)), `${option} shared back`).toBe(true);
    expect(images.aspectRatio).toBeGreaterThan(0);
  }
});

it("uses source assets for standard cards and every configured expansion", () => {
  for (const option of sets) {
    const defaults = { ...huntDefaults, option };
    for (let card = 0; card < 100; card++) {
      const { front } = huntImages(card, defaults);
      expect(existsSync(resolve("static", front)), front).toBe(true);
    }
    for (const id of huntExpansionIds) {
      const variant = huntExpansions[id];
      const standard = huntImages(variant.event, defaults).front;
      const enabled = huntImages(variant.event, { ...defaults, [id]: true }).front;
      const disabled = huntImages(variant.event, { ...defaults, [id]: false }).front;
      const applies = !("artwork" in variant) || variant.artwork === option;
      const expected = applies ? standard.replace(/\.(png|jpg)$/, `${variant.suffix}.$1`) : standard;
      expect(enabled).toBe(expected);
      expect(disabled).toBe(standard);
      expect(existsSync(resolve("static", enabled)), enabled).toBe(true);
    }
  }
});

it("declares and resolves only the cards with double-sided backs", () => {
  const doubleSided: Record<HuntOption, readonly number[]> = { fen: [], kekasi: [11, 73], ccg: [73] };

  for (const option of sets) {
    for (let card = 0; card < 100; card++) {
      const { reverse } = huntImages(card, { ...huntDefaults, option });
      if (doubleSided[option].includes(card)) {
        expect(reverse).toBeDefined();
        expect(existsSync(resolve("static", reverse!)), `${option} card ${card} reverse`).toBe(true);
      } else {
        expect(reverse).toBeUndefined();
      }
    }
  }
});
