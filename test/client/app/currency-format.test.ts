import { expect, it } from "vitest";
import { formatPrice, formatPriceTotals } from "#lib/kdm-data.ts";

it("uses currency-specific separators for prices and totals", () => {
  expect(formatPrice(160927, "EUR")).toBe("1.609,27\u00a0€");
  expect(formatPrice(160900, "EUR")).toBe("1.609\u00a0€");
  expect(formatPriceTotals({ EUR: 160927 }, "EUR")).toBe("1.609,27\u00a0€");
  expect(formatPrice(160927, "USD")).toBe("$1,609.27");
});

it.each([
  ["GBP", "£1,609.27"],
  ["JPY", "￥1,609"],
])("formats the full converted total in %s", (currency, expected) => {
  expect(formatPriceTotals({ USD: 160927 }, currency, { USD: 1, [currency]: 1 })).toBe(expected);
});

it("omits fractional digits when a converted total rounds to a whole amount", () => {
  expect(formatPriceTotals({ USD: 10001 }, "EUR", { USD: 1.0001 })).toBe("100\u00a0€");
  expect(formatPriceTotals({ EUR: 101 }, "JPY", { JPY: 160 })).toBe("￥162");
});

it.each([
  ["USD", "$1,609"],
  ["GBP", "£1,609"],
  ["EUR", "1.609\u00a0€"],
  ["JPY", "￥1,609"],
])("rounds %s headline totals to whole units", (currency, expected) => {
  expect(formatPriceTotals({ [currency]: 160927 }, currency, undefined, "whole")).toBe(expected);
});

it("converts and combines amounts before rounding headline totals", () => {
  expect(formatPriceTotals({ USD: 49, EUR: 49 }, "USD", { USD: 2 }, "whole")).toBe("$1");
});

it("formats original currencies as whole units when conversion rates are missing", () => {
  expect(formatPriceTotals({ USD: 160975, EUR: 20050 }, "GBP", undefined, "whole")).toBe("$1,610 + 201\u00a0€");
  expect(formatPriceTotals({ USD: 160975, EUR: 20050 }, "GBP")).toBe("$1,609.75 + 200,50\u00a0€");
});
