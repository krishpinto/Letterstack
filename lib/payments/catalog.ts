// What can actually be bought, and for how much.
//
// Prices live here, on the server, and are looked up by item key and
// currency — the browser sends "which item", never "how much". A client that
// could name its own amount could pay ₹1 for anything, and no amount of
// signature checking downstream would catch it, because the signature would
// be perfectly valid for the cheap order it asked for.
//
// Each item carries an amount per currency it can be charged in, in that
// currency's minor units. Only currencies marked `chargeable` in
// lib/plans/regional-prices.ts can be charged, and today that is INR alone
// (Razorpay international payments are off). Every other currency the
// pricing page shows is display only, and chargeFor() refuses it.
//
// Amounts are duplicated from the advertised prices on purpose — that table
// is what a tier promises, this one is what we charge, and a price change has
// to be a deliberate edit here rather than something a marketing tweak can do
// by accident. The assertion at the bottom fails the build if the two ever
// disagree, for every chargeable currency.
//
// Business has no entry: it is quoted per deal and provisioned by an admin
// grant, so there is deliberately nothing here for a browser to buy.

import { PLAN_LIMITS, PLAN_ORDER, type PlanKey } from "@/lib/plans/limits";
import {
  CHARGE_CURRENCY,
  CHARGEABLE_CURRENCIES,
  isChargeableCurrency,
  isDisplayCurrency,
  planPrice,
  type DisplayCurrency,
} from "@/lib/plans/regional-prices";

export type PaymentItemKey = keyof typeof PAYMENT_ITEMS;

export const PAYMENT_ITEMS = {
  internal_test: {
    /** Minor units (paise for INR). Razorpay\'s floor is 100 (₹1). */
    prices: { INR: 100 },
    label: "Internal test payment",
    description: "LetterStack test payment",
    /** Founder-only: beta workspaces must not be able to buy this. */
    adminOnly: true,
    /** No entitlement — this one only proves the rail works. */
    grantsPlan: null,
    planDays: 0,
  },
  pro_monthly: {
    prices: { INR: 100_000 },
    label: "Pro — 1 month",
    description: "LetterStack Pro (1 month)",
    adminOnly: false,
    grantsPlan: "pro",
    planDays: 30,
  },
  // Ten months' price for twelve. yearlyPricing() in lib/plans/limits.ts
  // derives the crossed-out list price from that same ratio, so the discount
  // shown on the pricing card and the amount charged here can't disagree.
  //
  // Annual runs on the one-time payment rail — no mandate, no Razorpay
  // Subscriptions — which is why it's the option worth steering people toward
  // until recurring billing exists.
  pro_yearly: {
    prices: { INR: 1_000_000 },
    label: "Pro — 12 months",
    description: "LetterStack Pro (1 year)",
    adminOnly: false,
    grantsPlan: "pro",
    planDays: 365,
  },
  growth_monthly: {
    prices: { INR: 250_000 },
    label: "Growth — 1 month",
    description: "LetterStack Growth (1 month)",
    adminOnly: false,
    grantsPlan: "growth",
    planDays: 30,
  },
  growth_yearly: {
    prices: { INR: 2_500_000 },
    label: "Growth — 12 months",
    description: "LetterStack Growth (1 year)",
    adminOnly: false,
    grantsPlan: "growth",
    planDays: 365,
  },
  // The ₹5 item the rail was first proven with. Kept, founder-only, so the
  // live payment path can still be exercised end to end without spending
  // a month's subscription each time.
  pro_smoke_test: {
    prices: { INR: 500 },
    label: "Pro — smoke test",
    description: "LetterStack Pro (test purchase)",
    adminOnly: true,
    grantsPlan: "pro",
    planDays: 30,
  },
} as const;

type PaymentItem = (typeof PAYMENT_ITEMS)[PaymentItemKey];

export function getPaymentItem(key: string): PaymentItem | null {
  if (!Object.prototype.hasOwnProperty.call(PAYMENT_ITEMS, key)) return null;
  return PAYMENT_ITEMS[key as PaymentItemKey];
}

/** An item's amount in `currency`, in minor units, or null if it has none. */
function amountIn(item: PaymentItem, currency: DisplayCurrency): number | null {
  const prices: Partial<Record<DisplayCurrency, number>> = item.prices;
  return prices[currency] ?? null;
}

export type ChargeLookup =
  | {
      ok: true;
      item: PaymentItem;
      /** Minor units of `currency`. What Razorpay is asked to charge. */
      amount: number;
      currency: DisplayCurrency;
    }
  | {
      ok: false;
      reason: "unknown_item" | "currency_not_chargeable" | "no_price";
    };

/**
 * What the server charges for `key` in `currency`. The only way an amount
 * reaches Razorpay. Refuses an unknown item, a currency we only display
 * (everything but INR today), and a chargeable currency the item has no
 * price in.
 */
export function chargeFor(
  key: string,
  currency: string = CHARGE_CURRENCY,
): ChargeLookup {
  const item = getPaymentItem(key);
  if (!item) return { ok: false, reason: "unknown_item" };
  if (!isChargeableCurrency(currency)) {
    return { ok: false, reason: "currency_not_chargeable" };
  }
  const amount = amountIn(item, currency);
  if (amount === null) return { ok: false, reason: "no_price" };
  return { ok: true, item, amount, currency };
}

/**
 * The two things a workspace can buy to get onto `plan`, or null when that
 * tier isn't self-serve. Lets the billing panel offer any tier without
 * knowing the item keys by hand.
 */
export function checkoutItemsFor(
  plan: PlanKey,
): { monthly: PaymentItemKey; yearly: PaymentItemKey } | null {
  if (plan === "pro") return { monthly: "pro_monthly", yearly: "pro_yearly" };
  if (plan === "growth") {
    return { monthly: "growth_monthly", yearly: "growth_yearly" };
  }
  return null;
}

/**
 * What to call this purchase in front of a customer.
 *
 * Derived from the plan table rather than read off the item's own `description`
 * string, because those strings were written when the paid tier was called Pro
 * and kept saying so after it was renamed to Starter — so the checkout modal
 * and the invoice both advertised a plan name that appears nowhere else in the
 * product. The stored key is still `pro` (live rows and settled payments carry
 * it), and that's exactly why the display name can't be inferred from it.
 *
 * `description` survives for the items that grant no plan and so have no label
 * to borrow.
 */
export function itemDisplayName(key: PaymentItemKey | string): string {
  const item = getPaymentItem(key);
  if (!item) return "LetterStack subscription";
  if (!item.grantsPlan) return item.description;

  const label = PLAN_LIMITS[item.grantsPlan as PlanKey].label;
  const period =
    item.planDays >= 365
      ? "1 year"
      : item.planDays >= 28
        ? "1 month"
        : `${item.planDays} days`;
  return `LetterStack ${label} (${period})`;
}

// Fails at import time — so in the build, not in front of a customer — if an
// advertised price ever stops matching the amount actually charged, in any
// currency checkout can take. Minor units, so the comparison is exact: no
// float rounding to explain away.
export function assertCatalogMatchesAdvertisedPrices(): void {
  for (const key of Object.keys(PAYMENT_ITEMS) as PaymentItemKey[]) {
    for (const currency of Object.keys(PAYMENT_ITEMS[key].prices)) {
      if (!isDisplayCurrency(currency)) {
        throw new Error(`Item ${key} is priced in unknown currency ${currency}`);
      }
    }
    for (const currency of CHARGEABLE_CURRENCIES) {
      if (amountIn(PAYMENT_ITEMS[key], currency) === null) {
        throw new Error(`Item ${key} has no price in chargeable currency ${currency}`);
      }
    }
  }

  for (const plan of PLAN_ORDER) {
    const items = checkoutItemsFor(plan);
    const limits = PLAN_LIMITS[plan];
    if (!items) {
      if (limits.monthlyPrice !== null && plan !== "free") {
        throw new Error(`Plan "${plan}" advertises a price but cannot be bought`);
      }
      continue;
    }
    for (const currency of CHARGEABLE_CURRENCIES) {
      const expected: Array<[PaymentItemKey, number | null]> = [
        [items.monthly, planPrice(plan, "monthly", currency)],
        [items.yearly, planPrice(plan, "yearly", currency)],
      ];
      for (const [key, advertised] of expected) {
        if (advertised === null) {
          throw new Error(`Plan "${plan}" is purchasable but advertises no ${currency} price`);
        }
        const charged = amountIn(PAYMENT_ITEMS[key], currency);
        if (charged !== advertised * 100) {
          throw new Error(
            `Price drift: ${key} charges ${charged} minor units of ${currency}, ` +
              `but the ${plan} plan advertises ${advertised} ${currency}`,
          );
        }
      }
    }
  }
}

assertCatalogMatchesAdvertisedPrices();
