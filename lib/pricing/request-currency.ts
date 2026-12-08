// The display currency for the current request. Server components only.
//
// Vercel sets `x-vercel-ip-country` on every request it serves. It is absent
// locally, which falls back to USD; use `?currency=INR` (or any currency in
// lib/plans/regional-prices.ts) to see another one.

import { headers } from "next/headers";

import type { DisplayCurrency } from "@/lib/plans/regional-prices";
import { resolveDisplayCurrency } from "./region";

export async function displayCurrencyForRequest(
  override?: unknown,
): Promise<DisplayCurrency> {
  const country = (await headers()).get("x-vercel-ip-country");
  return resolveDisplayCurrency(country, override);
}
