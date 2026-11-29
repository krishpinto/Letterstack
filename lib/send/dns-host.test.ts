import { describe, expect, it } from "vitest";

import { dnsZoneFor, normalizeDnsName, relativeDnsHost } from "./dns-host";

describe("dnsZoneFor", () => {
  it("returns a root domain unchanged", () => {
    expect(dnsZoneFor("example.com")).toBe("example.com");
  });

  it("returns the registrable domain for a subdomain", () => {
    expect(dnsZoneFor("news.example.com")).toBe("example.com");
    expect(dnsZoneFor("a.b.example.com")).toBe("example.com");
  });

  it("understands multi-part public suffixes", () => {
    expect(dnsZoneFor("cibamumbai.org.in")).toBe("cibamumbai.org.in");
    expect(dnsZoneFor("krishpinto.co.in")).toBe("krishpinto.co.in");
    expect(dnsZoneFor("news.krishpinto.co.in")).toBe("krishpinto.co.in");
    expect(dnsZoneFor("example.co.uk")).toBe("example.co.uk");
    expect(dnsZoneFor("shop.example.com.au")).toBe("example.com.au");
  });

  it("ignores case and trailing dots", () => {
    expect(dnsZoneFor("News.Example.COM.")).toBe("example.com");
    expect(dnsZoneFor("  KrishPinto.co.in.. ")).toBe("krishpinto.co.in");
  });

  it("does not treat private suffixes as zones the customer can't edit", () => {
    // github.io is a private-section suffix; with ICANN rules only, the zone
    // is github.io itself. Nobody can send from these anyway; we just must
    // not crash or return an empty string.
    expect(dnsZoneFor("someone.github.io")).toBe("github.io");
  });

  it("falls back to the name when it is itself a public suffix", () => {
    expect(dnsZoneFor("co.in")).toBe("co.in");
  });
});

describe("relativeDnsHost", () => {
  it("strips the zone from a name inside it", () => {
    expect(relativeDnsHost("mail.example.com", "example.com")).toBe("mail");
    expect(relativeDnsHost("abc123._domainkey.example.com", "example.com")).toBe(
      "abc123._domainkey",
    );
  });

  it("returns @ for the zone apex", () => {
    expect(relativeDnsHost("example.com", "example.com")).toBe("@");
  });

  it("keeps the subdomain part when the domain is below the zone", () => {
    const zone = dnsZoneFor("news.example.com");
    expect(relativeDnsHost("mail.news.example.com", zone)).toBe("mail.news");
    expect(relativeDnsHost("tok._domainkey.news.example.com", zone)).toBe(
      "tok._domainkey.news",
    );
    expect(relativeDnsHost("news.example.com", zone)).toBe("news");
  });

  it("works with multi-part suffixes", () => {
    const zone = dnsZoneFor("cibamumbai.org.in");
    expect(relativeDnsHost("mail.cibamumbai.org.in", zone)).toBe("mail");
    expect(relativeDnsHost("x._domainkey.cibamumbai.org.in", zone)).toBe(
      "x._domainkey",
    );
  });

  it("ignores case and trailing dots on both sides", () => {
    expect(relativeDnsHost("MAIL.Example.com.", "example.COM.")).toBe("mail");
    expect(relativeDnsHost("Example.com.", "example.com")).toBe("@");
  });

  it("only strips on a label boundary", () => {
    // "notexample.com" is not inside "example.com".
    expect(relativeDnsHost("mail.notexample.com", "example.com")).toBe(
      "mail.notexample.com",
    );
  });
});

describe("normalizeDnsName", () => {
  it("lowercases, trims and drops trailing dots", () => {
    expect(normalizeDnsName(" Mail.Example.com. ")).toBe("mail.example.com");
  });
});

describe("dnsRecordsForDomain hosts", () => {
  it("keeps full names and values, and adds hosts relative to the zone", async () => {
    const { dnsRecordsForDomain } = await import("./domain-identity");
    const records = dnsRecordsForDomain("news.example.com", ["tok1"]);
    expect(records.map((r) => [r.type, r.host, r.relativeHost])).toEqual([
      ["CNAME", "tok1._domainkey.news.example.com", "tok1._domainkey.news"],
      ["MX", "mail.news.example.com", "mail.news"],
      ["TXT", "mail.news.example.com", "mail.news"],
    ]);
    expect(records[0].value).toBe("tok1.dkim.amazonses.com");
    expect(records[2].value).toBe("v=spf1 include:amazonses.com ~all");
  });

  it("gives plain hosts for a root domain under a multi-part suffix", async () => {
    const { dnsRecordsForDomain } = await import("./domain-identity");
    const records = dnsRecordsForDomain("cibamumbai.org.in", ["tok1"]);
    expect(records.map((r) => r.relativeHost)).toEqual([
      "tok1._domainkey",
      "mail",
      "mail",
    ]);
  });
});
