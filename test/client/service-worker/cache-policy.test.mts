import { expect, it } from "vitest";
import { ARMOR_BANNER_ARTWORK_PATH, RECIPE_ARTWORK_PATH } from "#lib/constants.ts";
import { isDeferredAsset, isOfflineAsset, offlinePages } from "../../../src/service-worker/cache-policy.ts";

it("includes user-facing resources in full downloads while keeping visits on demand", () => {
  expect(offlinePages).toEqual(["kdm/collection/", "kdm/icons/"]);
  for (const path of [
    "kdm/catalog/data.json",
    "kdm/catalog/shop-listing-descriptions.json",
    RECIPE_ARTWORK_PATH,
    ARMOR_BANNER_ARTWORK_PATH,
  ]) {
    expect(isOfflineAsset(path)).toBe(true);
    expect(isDeferredAsset(path)).toBe(true);
  }
  for (const path of [
    "kdm/catalog/data.schema.json",
    "kdm/catalog/workbook-map.json",
    "kdm/previews/showdown1/",
    "kdm/edit/template-layers.png",
  ])
    expect(isOfflineAsset(path)).toBe(false);
});

it("caches optional recipe and armor artwork on use and keeps the standard card layers in the shell", () => {
  expect(isDeferredAsset(RECIPE_ARTWORK_PATH)).toBe(true);
  expect(isDeferredAsset(ARMOR_BANNER_ARTWORK_PATH)).toBe(true);
  expect(isDeferredAsset("kdm/edit/template-layers.png")).toBe(false);
});

it("defers collection HTML and catalog assets while keeping Quick Start and shell assets precached", () => {
  for (const path of ["kdm/collection/", "kdm/collection/__data.json", "kdm/catalog/data.json", "kdm/catalog/workbook-map.json"])
    expect(isDeferredAsset(path)).toBe(true);
  for (const path of ["", "kdm/start/", "_app/immutable/entry/start.js", "logo/guidepost.svg"]) expect(isDeferredAsset(path)).toBe(false);
});

it("defers hunt card images so the card library is only cached as used", () => {
  for (const path of ["kdm/hunts/fen/fen-1.png", "kdm/hunts/kekasi/kekasi-11-back.jpg", "kdm/hunts/ccg/ccg-38-ce.png"])
    expect(isDeferredAsset(path)).toBe(true);
  expect(isDeferredAsset("kdm/hunt/")).toBe(false);
});

it("defers playground HTML and the legacy font fallback while keeping the modern font precached", () => {
  for (const path of ["kdm/icons/", "kdm/icons/__data.json", "test/gesture/", "test/gesture/__data.json", "kdm/fonts/kd-icons-v1.woff"])
    expect(isDeferredAsset(path)).toBe(true);
  expect(isDeferredAsset("kdm/fonts/kd-icons-v1.woff2")).toBe(false);
});

it("leaves the Tracks route in the shell and defers its artwork, PDF and standalone previews", () => {
  for (const path of ["kdm/tracks/000.png", "kdm/tracks/tracks-of-death-v4.pdf", "kdm/previews/showdown6/", "kdm/chorus/chorus.css"])
    expect(isDeferredAsset(path)).toBe(true);
  expect(isDeferredAsset("kdm/tracks/")).toBe(false);
});
