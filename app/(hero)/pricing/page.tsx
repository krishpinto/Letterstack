import type { Metadata } from "next";

import { Pricing02 } from "@/components/pricing-02";
import { displayCurrencyForRequest } from "@/lib/pricing/request-currency";
import { Footer } from "../_components/footer";

// Lives inside the (hero) route group — the URL is still /pricing, but it
// now inherits the marketing shell, so the page has the navbar people used
// to get here. As its own top-level route it rendered with no nav and no
// footer at all, which made it a dead end.

// No amounts here. This is what search results and link previews show, to
// visitors in every country, and it had already gone stale once quoting ₹499
// after the tier moved. The page itself shows prices in the visitor's
// currency.
export const metadata: Metadata = {
  title: "Pricing — LetterStack",
  description:
    "Plans sized by contacts and monthly sends. Free to start, paid plans " +
    "for a few thousand subscribers and up, and a Business tier for " +
    "high-volume senders.",
};

// Dynamic: the currency is picked per request from the visitor's country
// (or ?currency= for testing). See lib/pricing/region.ts.
export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ currency?: string | string[] }>;
}) {
  const currency = await displayCurrencyForRequest((await searchParams).currency);
  return (
    <div className="flex flex-1 flex-col">
      <Pricing02 currency={currency} />
      <Footer />
    </div>
  );
}
