import { describe, expect, it } from "vitest";

import { PLAN_LIMITS } from "./limits";
import {
  billedInRupeesNote,
  CHARGEABLE_CURRENCIES,
  DISPLAY_CURRENCIES,
  formatPrice,
  planPrice,
  PRICED_PLANS,
  REGIONAL_PRICES,
} from "./regional-prices";

describe("regional price table", () => {
  it.each(DISPLAY_CURRENCIES)(
    "%s has all four prices as positive whole numbers, yearly ten times monthly",
    (currency) => {
      for (const plan of PRICED_PLANS) {
        const { monthly, yearly } = REGIONAL_PRICES[currency].prices[plan];
        for (const price of [monthly, yearly]) {
          expect(Number.isInteger(price)).toBe(true);
          expect(price).toBeGreaterThan(0);
        }
        expect(yearly).toBe(monthly * 10);
      }
    },
  );

  it("prices Growth above Starter in every currency", () => {
    for (const currency of DISPLAY_CURRENCIES) {
      const { pro, growth } = REGIONAL_PRICES[currency].prices;
      expect(growth.monthly).toBeGreaterThan(pro.monthly);
    }
  });

  it("reads INR straight from the plan table", () => {
    for (const plan of PRICED_PLANS) {
      expect(planPrice(plan, "monthly", "INR")).toBe(PLAN_LIMITS[plan].monthlyPrice);
      expect(planPrice(plan, "yearly", "INR")).toBe(PLAN_LIMITS[plan].yearlyPrice);
    }
  });

  it("lets checkout charge INR and nothing else", () => {
    expect(CHARGEABLE_CURRENCIES).toEqual(["INR"]);
  });

  it("keeps Free at zero and Business quoted in every currency", () => {
    expect(planPrice("free", "monthly", "GBP")).toBe(0);
    expect(planPrice("business", "monthly", "USD")).toBeNull();
  });

  it("formats rupees exactly as the pricing page always has", () => {
    expect(formatPrice(1_000, "INR")).toBe("₹1,000");
    expect(formatPrice(25_000, "INR")).toBe("₹25,000");
    expect(formatPrice(12, "USD")).toBe("$12");
    expect(formatPrice(18, "AUD")).toBe("A$18");
    expect(formatPrice(1_090, "AED")).toBe("AED 1,090");
  });

  it("says plainly how a converted price is billed", () => {
    expect(billedInRupeesNote("₹1,000")).toBe(
      "Billed in Indian rupees (₹1,000). Your card provider converts it and may add a fee.",
    );
  });
});
