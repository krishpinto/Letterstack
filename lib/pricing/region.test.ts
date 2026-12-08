import { describe, expect, it } from "vitest";

import {
  currencyForCountry,
  parseCurrencyOverride,
  resolveDisplayCurrency,
} from "./region";

describe("currencyForCountry", () => {
  it.each([
    ["IN", "INR"],
    ["GB", "GBP"],
    ["DE", "EUR"],
    ["IE", "EUR"],
    ["AU", "AUD"],
    ["NZ", "NZD"],
    ["SG", "SGD"],
    ["AE", "AED"],
    ["US", "USD"],
  ])("maps %s to %s", (country, currency) => {
    expect(currencyForCountry(country)).toBe(currency);
  });

  it("falls back to USD for an unmapped country", () => {
    expect(currencyForCountry("JP")).toBe("USD");
    expect(currencyForCountry("XX")).toBe("USD");
  });

  it("falls back to USD when the country is missing", () => {
    expect(currencyForCountry(null)).toBe("USD");
    expect(currencyForCountry(undefined)).toBe("USD");
    expect(currencyForCountry("")).toBe("USD");
  });

  it("ignores case and stray whitespace in the header", () => {
    expect(currencyForCountry(" in ")).toBe("INR");
  });
});

describe("currency override", () => {
  it("accepts a currency from the price table, in any case", () => {
    expect(parseCurrencyOverride("gbp")).toBe("GBP");
    expect(parseCurrencyOverride(["EUR", "USD"])).toBe("EUR");
  });

  it("ignores anything outside the price table", () => {
    expect(parseCurrencyOverride("JPY")).toBeNull();
    expect(parseCurrencyOverride("<script>")).toBeNull();
    expect(parseCurrencyOverride(undefined)).toBeNull();
    expect(parseCurrencyOverride(42)).toBeNull();
  });

  it("wins over the country only when it is valid", () => {
    expect(resolveDisplayCurrency("IN", "usd")).toBe("USD");
    expect(resolveDisplayCurrency("IN", "JPY")).toBe("INR");
    expect(resolveDisplayCurrency(null, undefined)).toBe("USD");
  });
});
