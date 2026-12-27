import { afterEach, expect, it, vi } from "vitest";
import { capitalize, joinIds, normalizeSearch, unique, utcToday } from "#lib/helpers.ts";

afterEach(() => {
  vi.useRealTimers();
});

it("keeps the first occurrence of each value in input order", () => {
  expect(unique(["second", "first", "second"].values())).toEqual(["second", "first"]);
});

it("keeps internal spaces in search terms and existing capitals in labels", () => {
  expect(normalizeSearch("  White  Lion ")).toBe("white  lion");
  expect(capitalize("a KDM card")).toBe("A KDM card");
  expect(capitalize("")).toBe("");
});

it("omits absent descriptions and preserves the order of the remaining IDs", () => {
  expect(joinIds("help", false, undefined, "hint")).toBe("help hint");
  expect(joinIds("", undefined, false)).toBeUndefined();
});

it("uses the UTC calendar date across midnight", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-31T18:00:00-06:00"));
  expect(utcToday()).toBe("2027-01-01");
});
