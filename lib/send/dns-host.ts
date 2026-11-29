// DNS host names as a customer types them into their registrar.
//
// Most DNS panels (GoDaddy, Namecheap, Hostinger, Squarespace, ...) append the
// zone to whatever is in the "Host"/"Name" field. A full name pasted there,
// like "mail.example.com", becomes "mail.example.com.example.com" and never
// verifies. So we show the host relative to the zone the customer edits, and
// keep the full name for panels that take either (Cloudflare, Route 53).
//
// The zone is the registrable domain from the Public Suffix List (tldts, ICANN
// section only), so "news.example.co.in" lives in the "example.co.in" zone.
// Limit: a customer who delegated a subdomain as its own zone (for example a
// separate Route 53 hosted zone for "news.example.com") edits that zone
// instead. The page names the zone the short hosts are relative to, and the
// full name is always shown too, so that case stays recoverable.

import { getDomain } from "tldts";

/** Lowercase, trimmed, no trailing dot(s). */
export function normalizeDnsName(name: string): string {
  return name.trim().toLowerCase().replace(/\.+$/, "");
}

/**
 * The zone a customer edits for `domain`: its registrable domain
 * ("news.example.com" -> "example.com", "mail.krishpinto.co.in" ->
 * "krishpinto.co.in"). Falls back to the domain itself when the suffix list
 * gives no answer (for example when the name is itself a public suffix).
 */
export function dnsZoneFor(domain: string): string {
  const name = normalizeDnsName(domain);
  return getDomain(name, { allowPrivateDomains: false }) ?? name;
}

/**
 * `fqdn` relative to `zone`: "mail.example.com" in "example.com" -> "mail",
 * the zone apex -> "@". A name outside the zone is returned in full, since
 * there is no shorter form a panel for that zone would accept.
 */
export function relativeDnsHost(fqdn: string, zone: string): string {
  const name = normalizeDnsName(fqdn);
  const apex = normalizeDnsName(zone);
  if (name === apex) return "@";
  if (name.endsWith(`.${apex}`)) return name.slice(0, -(apex.length + 1));
  return name;
}
