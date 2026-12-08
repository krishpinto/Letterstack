// What a paid tier costs in each currency we show prices in.
//
// Set, rounded price points, not live exchange rates: a price that moves
// every time the rupee does reads as unstable, and a visitor comparing us
// with a competitor wants a number that stays put. Change a figure here and
// every pricing surface follows.
//
// Only currencies marked `chargeable` can actually be paid in. Today that is
// INR alone: Razorpay international payments are off on this account, so
// every other figure is a guide to what the rupee price is roughly worth,
// and is always shown with "≈" and the rupee amount that will be billed.
// lib/payments/catalog.ts refuses a checkout in a non-chargeable currency and
// asserts that every chargeable currency here matches what it charges.
//
// INR is read from PLAN_LIMITS rather than typed out again, so an Indian
// visitor sees exactly the figure the plan table holds.
//
// Yearly is ten times monthly in every currency, the same "two months free"
// rule PLAN_LIMITS uses. The tests hold every row to it.

import { PLAN_LIMITS, type PlanKey } from "./limits";

export const DISPLAY_CURRENCIES = [
  "INR",
  "USD",
  "GBP",
  "EUR",
  "AUD",
  "NZD",
  "SGD",
  "AED",
] as const;

export type DisplayCurrency = (typeof DISPLAY_CURRENCIES)[number];

/** The currency every checkout is charged in. */
export const CHARGE_CURRENCY = "INR" satisfies DisplayCurrency;

/** The self-serve tiers. Free costs nothing anywhere; Business is quoted. */
export type PricedPlan = Extract<PlanKey, "pro" | "growth">;
export const PRICED_PLANS: PricedPlan[] = ["pro", "growth"];

export type BillingPeriod = "monthly" | "yearly";

type CurrencyPrices = {
  /** True only when checkout can take payment in this currency. */
  chargeable: boolean;
  /**
   * Written before the number. Fixed strings rather than Intl currency
   * formatting, so the server render and the browser render can't disagree,
   * and so "A$" and "NZ$" never collapse into a bare "$".
   */
  symbol: string;
  /** Digit grouping. en-IN for rupees (1,00,000), en-US for the rest. */
  locale: string;
  /** Whole units of the currency, not minor units. */
  prices: Record<PricedPlan, Record<BillingPeriod, number>>;
};

function rupees(plan: PricedPlan): Record<BillingPeriod, number> {
  const { monthlyPrice, yearlyPrice } = PLAN_LIMITS[plan];
  if (monthlyPrice === null || yearlyPrice === null) {
    throw new Error(`Plan "${plan}" is self-serve but has no rupee price`);
  }
  return { monthly: monthlyPrice, yearly: yearlyPrice };
}

export const REGIONAL_PRICES: Record<DisplayCurrency, CurrencyPrices> = {
  INR: {
    chargeable: true,
    symbol: "₹",
    locale: "en-IN",
    prices: { pro: rupees("pro"), growth: rupees("growth") },
  },
  USD: {
    chargeable: false,
    symbol: "$",
    locale: "en-US",
    prices: {
      pro: { monthly: 12, yearly: 120 },
      growth: { monthly: 29, yearly: 290 },
    },
  },
  GBP: {
    chargeable: false,
    symbol: "£",
    locale: "en-US",
    prices: {
      pro: { monthly: 9, yearly: 90 },
      growth: { monthly: 23, yearly: 230 },
    },
  },
  EUR: {
    chargeable: false,
    symbol: "€",
    locale: "en-US",
    prices: {
      pro: { monthly: 11, yearly: 110 },
      growth: { monthly: 27, yearly: 270 },
    },
  },
  AUD: {
    chargeable: false,
    symbol: "A$",
    locale: "en-US",
    prices: {
      pro: { monthly: 18, yearly: 180 },
      growth: { monthly: 45, yearly: 450 },
    },
  },
  NZD: {
    chargeable: false,
    symbol: "NZ$",
    locale: "en-US",
    prices: {
      pro: { monthly: 20, yearly: 200 },
      growth: { monthly: 49, yearly: 490 },
    },
  },
  SGD: {
    chargeable: false,
    symbol: "S$",
    locale: "en-US",
    prices: {
      pro: { monthly: 15, yearly: 150 },
      growth: { monthly: 39, yearly: 390 },
    },
  },
  AED: {
    chargeable: false,
    symbol: "AED ",
    locale: "en-US",
    prices: {
      pro: { monthly: 44, yearly: 440 },
      growth: { monthly: 109, yearly: 1_090 },
    },
  },
};

export function isDisplayCurrency(value: unknown): value is DisplayCurrency {
  return (
    typeof value === "string" &&
    (DISPLAY_CURRENCIES as readonly string[]).includes(value)
  );
}

export function isChargeableCurrency(value: unknown): value is DisplayCurrency {
  return isDisplayCurrency(value) && REGIONAL_PRICES[value].chargeable;
}

/** Every currency checkout can take payment in. */
export const CHARGEABLE_CURRENCIES: DisplayCurrency[] = DISPLAY_CURRENCIES.filter(
  (currency) => REGIONAL_PRICES[currency].chargeable,
);

export function isPricedPlan(plan: PlanKey): plan is PricedPlan {
  return (PRICED_PLANS as PlanKey[]).includes(plan);
}

/** Digit grouping for counts shown next to prices (contacts, emails). */
export function numberLocale(currency: DisplayCurrency): string {
  return REGIONAL_PRICES[currency].locale;
}

/** "₹1,000", "$12", "A$18". Whole units, no decimals. */
export function formatPrice(amount: number, currency: DisplayCurrency): string {
  const { symbol, locale } = REGIONAL_PRICES[currency];
  return `${symbol}${amount.toLocaleString(locale)}`;
}

/**
 * What a tier costs in `currency`, in whole units. Free is 0 everywhere;
 * Business, which is quoted per deal, is null.
 */
export function planPrice(
  plan: PlanKey,
  period: BillingPeriod,
  currency: DisplayCurrency,
): number | null {
  if (isPricedPlan(plan)) return REGIONAL_PRICES[currency].prices[plan][period];
  const limits = PLAN_LIMITS[plan];
  return period === "monthly" ? limits.monthlyPrice : limits.yearlyPrice;
}

/** Twelve monthly payments: the crossed-out figure next to a yearly price. */
export function yearlyListPrice(
  plan: PlanKey,
  currency: DisplayCurrency,
): number | null {
  const monthly = planPrice(plan, "monthly", currency);
  return monthly ? monthly * 12 : null;
}

/**
 * The line a non-INR visitor sees next to every converted price. Kept here so
 * the pricing page, the home page and the billing panel all say the same
 * thing, and so the wording is one edit away.
 */
export function billedInRupeesNote(rupeeAmounts: string): string {
  return `Billed in Indian rupees (${rupeeAmounts}). Your card provider converts it and may add a fee.`;
}
