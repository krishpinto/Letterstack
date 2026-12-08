import { describe, expect, it } from "vitest";

import { PLAN_LIMITS } from "@/lib/plans/limits";
import {
  assertCatalogMatchesAdvertisedPrices,
  chargeFor,
  checkoutItemsFor,
} from "./catalog";

describe("payment catalog", () => {
  it("charges INR at exactly the plan table's prices, in paise", () => {
    for (const plan of ["pro", "growth"] as const) {
      const items = checkoutItemsFor(plan)!;
      const monthly = chargeFor(items.monthly, "INR");
      const yearly = chargeFor(items.yearly, "INR");
      expect(monthly).toMatchObject({ ok: true, currency: "INR" });
      expect(yearly).toMatchObject({ ok: true, currency: "INR" });
      if (!monthly.ok || !yearly.ok) throw new Error("unreachable");
      expect(monthly.amount).toBe(PLAN_LIMITS[plan].monthlyPrice! * 100);
      expect(yearly.amount).toBe(PLAN_LIMITS[plan].yearlyPrice! * 100);
    }
  });

  it("defaults to INR when no currency is named", () => {
    expect(chargeFor("pro_monthly")).toMatchObject({
      ok: true,
      currency: "INR",
      amount: 100_000,
    });
  });

  it("refuses a currency that is only displayed", () => {
    for (const currency of ["USD", "GBP", "EUR", "AUD", "NZD", "SGD", "AED"]) {
      expect(chargeFor("pro_monthly", currency)).toEqual({
        ok: false,
        reason: "currency_not_chargeable",
      });
    }
  });

  it("refuses a currency it has never heard of", () => {
    expect(chargeFor("pro_monthly", "JPY")).toEqual({
      ok: false,
      reason: "currency_not_chargeable",
    });
  });

  it("refuses an unknown item", () => {
    expect(chargeFor("pro_lifetime", "INR")).toEqual({
      ok: false,
      reason: "unknown_item",
    });
    expect(chargeFor("__proto__", "INR")).toEqual({
      ok: false,
      reason: "unknown_item",
    });
  });

  it("holds every chargeable currency to the advertised price", () => {
    expect(() => assertCatalogMatchesAdvertisedPrices()).not.toThrow();
  });
});
