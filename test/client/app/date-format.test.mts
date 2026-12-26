import { expect, it, vi } from "vitest";
import { DatePreferences } from "#lib/app/preferences/date-preferences.svelte.ts";
import { AppPreferences } from "#lib/app/preferences/preferences.svelte.ts";

it("formats catalog dates without shifting the calendar day and uses the same format for log dates", () => {
  const dates = new DatePreferences(new AppPreferences());
  const timestamp = new Date(2026, 9, 20, 3, 11, 16).getTime();
  for (const [format, expected] of [
    ["iso", "2026-10-20"],
    ["day-first", "20/10/2026"],
    ["month-first", "10/20/2026"],
    ["written", "20 Oct 2026"],
  ] as const) {
    dates.setDateFormat(format);
    expect(dates.formatDate("2026-10-20")).toBe(expected);
    expect(dates.formatTimestamp(timestamp)).toBe(`${expected}, ${new Date(timestamp).toLocaleTimeString()}`);
  }
});

it("keeps catalog calendar dates in UTC while rendering timestamps in the local time zone", () => {
  vi.stubEnv("TZ", "America/Los_Angeles");
  try {
    const dates = new DatePreferences(new AppPreferences());
    expect(dates.formatDate("2026-10-20")).toBe("2026-10-20");
    expect(dates.formatDate(Date.UTC(2026, 9, 20, 2))).toBe("2026-10-19");
  } finally {
    vi.unstubAllEnvs();
  }
});
