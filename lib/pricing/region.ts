// Which currency to show prices in, from the visitor's country.
//
// Display only. Checkout always charges INR (see lib/plans/regional-prices.ts
// and lib/payments/catalog.ts), so getting a country wrong here can only
// change which approximate figure someone sees, never what they pay.
//
// Pure: the request-reading half lives in ./request-currency.ts, so this file
// can be imported by tests and client code without next/headers.

import {
  isDisplayCurrency,
  type DisplayCurrency,
} from "@/lib/plans/regional-prices";

/** Shown when the country is missing or not one we price for. */
export const FALLBACK_CURRENCY: DisplayCurrency = "USD";

// Countries that use the euro: the 21 eurozone members (Bulgaria joined on
// 1 January 2026) and the microstates and territories that use it as their
// own currency.
const EURO_COUNTRIES = [
  "AT", "BE", "BG", "CY", "DE", "EE", "ES", "FI", "FR", "GR", "HR", "IE",
  "IT", "LT", "LU", "LV", "MT", "NL", "PT", "SI", "SK",
  "AD", "MC", "ME", "SM", "VA", "XK",
];

const COUNTRY_CURRENCY: Record<string, DisplayCurrency> = {
  IN: "INR",
  US: "USD",
  GB: "GBP",
  AU: "AUD",
  NZ: "NZD",
  SG: "SGD",
  AE: "AED",
  ...Object.fromEntries(EURO_COUNTRIES.map((code) => [code, "EUR" as const])),
};

/**
 * ISO 3166-1 alpha-2 country code (as Vercel's `x-vercel-ip-country` header
 * gives it) to display currency. Missing or unmapped countries get USD.
 */
export function currencyForCountry(country: string | null | undefined): DisplayCurrency {
  if (!country) return FALLBACK_CURRENCY;
  return COUNTRY_CURRENCY[country.trim().toUpperCase()] ?? FALLBACK_CURRENCY;
}

/**
 * A `?currency=` value as a currency we show, or null. Anything outside the
 * price table is ignored rather than trusted, so the override can only pick
 * between figures we already publish.
 */
export function parseCurrencyOverride(value: unknown): DisplayCurrency | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string") return null;
  const upper = raw.trim().toUpperCase();
  return isDisplayCurrency(upper) ? upper : null;
}

/** The override when it is valid, otherwise the country's currency. */
export function resolveDisplayCurrency(
  country: string | null | undefined,
  override?: unknown,
): DisplayCurrency {
  return parseCurrencyOverride(override) ?? currencyForCountry(country);
}
