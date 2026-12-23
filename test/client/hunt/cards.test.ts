import { closeSync, existsSync, openSync, readSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import type { HuntOption } from "#lib/kdm/hunt/artwork.ts";
import { huntImages } from "#lib/kdm/hunt/images.ts";
import { getDigit, selectDigit } from "#lib/kdm/hunt/standard/picker.ts";
import { huntExpansionIds, huntExpansions } from "#lib/kdm/hunt/expansions.ts";
import { huntDefaults } from "#lib/kdm/hunt/preference-store.ts";
import { cards, tracksBack } from "#lib/kdm/hunt/tracks/cards.ts";

const sets: readonly HuntOption[] = ["fen", "kekasi", "ccg"];

it("keeps Tracks of Death PNGs at their original pixel dimensions", () => {
  function checkImage(path: string, width: number, height: number) {
    // Read only the PNG signature and the start of IHDR, even for full-resolution artwork.
    const header = Buffer.alloc(24);
    const file = openSync(resolve("static", path), "r");
    try {
      readSync(file, header);
    } finally {
      closeSync(file);
    }
    expect(header.toString("hex", 0, 8), path).toBe("89504e470d0a1a0a");
    expect([header.readUInt32BE(16), header.readUInt32BE(20)], path).toEqual([width, height]);
  }

  checkImage(tracksBack, 1122, 1797);
  for (const card of cards) {
    checkImage(card.image, 1122, 1797);
    if (card.reverse) checkImage(card.reverse, 1122, 1797);
  }
});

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
