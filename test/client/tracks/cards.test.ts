import { closeSync, openSync, readSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { huntImages } from "#lib/kdm/hunt-cards/images.ts";
import { huntDefaults } from "#lib/kdm/hunt-cards/preference-store.ts";
import { cards, decks, huntOptions, tracksBack } from "#lib/kdm/tracks/cards.ts";

it("keeps the three settlement backgrounds under 800 KiB combined", () => {
  const bytes = Object.values(decks).reduce((sum, deck) => sum + statSync(resolve("static", deck.art)).size, 0);
  expect(bytes).toBeLessThan(800 * 1024);
});

it("keeps the Tracks of Death back separate from the standard CCG Hunt back", () => {
  expect(tracksBack).not.toBe(huntImages(1, { ...huntDefaults, option: "ccg" }).back);
});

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
  for (const { variant } of huntOptions) {
    if (variant) checkImage(variant.image, 1122, 1797);
  }
  for (const card of cards) {
    checkImage(card.image, 1122, 1797);
    if (card.reverse) checkImage(card.reverse, 1122, 1797);
  }
});

it("pairs each alternate promo face with a regular pack card from the same event", () => {
  for (const { card, variant } of huntOptions) {
    if (!variant) continue;
    expect(variant, card.id).toMatchObject({ family: card.replaces, role: "regular", track: card.track });
    expect(variant.pack, card.id).toBeGreaterThan(0);
  }
});
