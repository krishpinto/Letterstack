import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { isAllowedFromEmail } from "./sender-identity";
import {
  checkLocalPart,
  effectiveSharedAddress,
  formatFromAddress,
  isReservedAddressOwner,
  isSharedDomainAddress,
  isSharedInboxAddress,
  nextChangeAllowedAt,
  parseReservedAddressOwners,
  resolveReplyTo,
  sharedAddressFor,
  shouldPauseSharedSender,
  suggestLocalPart,
} from "./shared-sender";

const ORIGINAL_MAIL_FROM = process.env.MAIL_FROM;

beforeEach(() => {
  process.env.MAIL_FROM = "newsletter@letterstack.site";
});
afterEach(() => {
  process.env.MAIL_FROM = ORIGINAL_MAIL_FROM;
});

describe("checkLocalPart", () => {
  it("accepts and normalizes a plain name", () => {
    expect(checkLocalPart("  Kripsy ")).toEqual({ ok: true, value: "kripsy" });
    expect(checkLocalPart("kripsy.foods")).toEqual({ ok: true, value: "kripsy.foods" });
    expect(checkLocalPart("cafe-42")).toEqual({ ok: true, value: "cafe-42" });
  });

  it("enforces 3 to 30 characters", () => {
    expect(checkLocalPart("ab").ok).toBe(false);
    expect(checkLocalPart("abc").ok).toBe(true);
    expect(checkLocalPart("a".repeat(30)).ok).toBe(true);
    expect(checkLocalPart("a".repeat(31)).ok).toBe(false);
  });

  it("allows only a-z, 0-9, dot and hyphen", () => {
    for (const bad of ["kri psy", "kripsy_foods", "kripsy+news", "kripsy@x", "krípsy", "kripsy!"]) {
      expect(checkLocalPart(bad).ok, bad).toBe(false);
    }
  });

  it("refuses edge punctuation and double dots", () => {
    for (const bad of [".kripsy", "kripsy.", "-kripsy", "kripsy-", "krip..sy"]) {
      expect(checkLocalPart(bad).ok, bad).toBe(false);
    }
  });

  it("refuses reserved role addresses", () => {
    for (const name of [
      "newsletter", "noreply", "no-reply", "admin", "support", "help", "info", "hello",
      "billing", "security", "abuse", "postmaster", "hostmaster", "webmaster",
      "mailer-daemon", "privacy", "legal", "team", "letterstack",
    ]) {
      const result = checkLocalPart(name);
      expect(result.ok, name).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/reserved/);
    }
  });

  it("refuses reserved names regardless of case", () => {
    expect(checkLocalPart("Admin").ok).toBe(false);
    expect(checkLocalPart("NEWSLETTER").ok).toBe(false);
  });

  it("refuses brand names exactly, but not names that merely contain one", () => {
    expect(checkLocalPart("paypal").ok).toBe(false);
    expect(checkLocalPart("google").ok).toBe(false);
    expect(checkLocalPart("hdfc").ok).toBe(false);
    expect(checkLocalPart("applecart-bakery").ok).toBe(true);
  });

  it("refuses names that contain us or mail-infrastructure words", () => {
    expect(checkLocalPart("letterstack-support").ok).toBe(false);
    expect(checkLocalPart("acme-noreply").ok).toBe(false);
    expect(checkLocalPart("paypal-billing").ok).toBe(false);
  });
});

describe("suggestLocalPart", () => {
  it("slugs the workspace name", () => {
    expect(suggestLocalPart("Kripsy")).toBe("kripsy");
    expect(suggestLocalPart("Kripsy Foods Pvt. Ltd.")).toBe("kripsy-foods-pvt-ltd");
    expect(suggestLocalPart("Café Rêve")).toBe("cafe-reve");
    expect(suggestLocalPart("Salt & Pepper")).toBe("salt-and-pepper");
  });

  it("caps the length without leaving a trailing hyphen", () => {
    const slug = suggestLocalPart("The Cornerstone Business Alumni Association");
    expect(slug).toBe("the-cornerstone-business-alumn");
    expect(slug!.length).toBeLessThanOrEqual(30);
    expect(suggestLocalPart("abcdefghijklmnopqrstuvwxyz abc def")).toBe("abcdefghijklmnopqrstuvwxyz-abc");
    expect(suggestLocalPart("abcdefghijklmnopqrstuvwxyzabc def")).toBe("abcdefghijklmnopqrstuvwxyzabc");
  });

  it("returns null when nothing usable is left", () => {
    expect(suggestLocalPart("!!!")).toBeNull();
    expect(suggestLocalPart("AB")).toBeNull();
    expect(suggestLocalPart("Support")).toBeNull();
  });
});

describe("addresses", () => {
  it("builds the address on the shared domain", () => {
    expect(sharedAddressFor("kripsy")).toBe("kripsy@letterstack.site");
  });

  it("falls back to MAIL_FROM until a local part is claimed", () => {
    expect(effectiveSharedAddress(null)).toBe("newsletter@letterstack.site");
    expect(effectiveSharedAddress("kripsy")).toBe("kripsy@letterstack.site");
  });

  it("recognizes any address on the shared domain", () => {
    expect(isSharedDomainAddress("kripsy@letterstack.site")).toBe(true);
    expect(isSharedDomainAddress("newsletter@LetterStack.site")).toBe(true);
    expect(isSharedDomainAddress("hello@acme.org")).toBe(false);
    expect(isSharedDomainAddress("news@kripsy.letterstack.site")).toBe(false);
    expect(isSharedDomainAddress("not-an-email")).toBe(false);
  });

  it("allows a change again 7 days after the last one", () => {
    expect(nextChangeAllowedAt(null)).toBeNull();
    expect(nextChangeAllowedAt(new Date("2026-11-01T00:00:00Z"))?.toISOString()).toBe(
      "2026-11-08T00:00:00.000Z",
    );
  });
});

describe("isAllowedFromEmail with a shared-domain address", () => {
  it("allows the workspace's own address and the shared default", () => {
    expect(isAllowedFromEmail("kripsy@letterstack.site", [], [], "kripsy@letterstack.site")).toBe(true);
    expect(isAllowedFromEmail("newsletter@letterstack.site", [], [], "kripsy@letterstack.site")).toBe(true);
  });

  it("refuses another workspace's address and any other local part", () => {
    expect(isAllowedFromEmail("other@letterstack.site", [], [], "kripsy@letterstack.site")).toBe(false);
    expect(isAllowedFromEmail("billing@letterstack.site", [], [], "kripsy@letterstack.site")).toBe(false);
    expect(isAllowedFromEmail("kripsy@letterstack.site", [], [], null)).toBe(false);
  });
});

describe("formatFromAddress", () => {
  it("leaves a plain name bare", () => {
    expect(formatFromAddress("Kripsy", "kripsy@letterstack.site")).toBe(
      "Kripsy <kripsy@letterstack.site>",
    );
  });

  it("quotes a name with header punctuation", () => {
    expect(formatFromAddress("Kripsy, Inc.", "kripsy@letterstack.site")).toBe(
      '"Kripsy, Inc." <kripsy@letterstack.site>',
    );
    expect(formatFromAddress('The "Best" Cafe', "a@b.co")).toBe('"The \\"Best\\" Cafe" <a@b.co>');
  });

  it("encodes a non-ASCII name", () => {
    expect(formatFromAddress("Café Rêve", "a@b.co")).toBe(
      `=?UTF-8?B?${Buffer.from("Café Rêve").toString("base64")}?= <a@b.co>`,
    );
  });

  it("drops line breaks and falls back to the bare address", () => {
    expect(formatFromAddress("Kripsy\r\nBcc: x@y.z", "a@b.co")).toBe('"Kripsy Bcc: x@y.z" <a@b.co>');
    expect(formatFromAddress("  ", "a@b.co")).toBe("a@b.co");
  });
});

describe("checkLocalPart with allowReserved", () => {
  it("refuses hello by default", () => {
    expect(checkLocalPart("hello").ok).toBe(false);
    expect(checkLocalPart("hello", {}).ok).toBe(false);
    expect(checkLocalPart("hello", { allowReserved: false }).ok).toBe(false);
  });

  it("allows hello for an allowlisted workspace", () => {
    expect(checkLocalPart("hello", { allowReserved: true })).toEqual({ ok: true, value: "hello" });
    expect(checkLocalPart("  HELLO ", { allowReserved: true })).toEqual({ ok: true, value: "hello" });
  });

  it("still refuses every other reserved word, brand and blocked fragment", () => {
    for (const name of [
      "support",
      "admin",
      "newsletter",
      "noreply",
      "letterstack",
      "letterstack-hello",
      "hello-letterstack",
      "paypal",
      "google",
    ]) {
      expect(checkLocalPart(name, { allowReserved: true }).ok, name).toBe(false);
    }
  });

  it("changes nothing for ordinary names", () => {
    expect(checkLocalPart("kripsy", { allowReserved: true })).toEqual({ ok: true, value: "kripsy" });
    expect(checkLocalPart("ab", { allowReserved: true }).ok).toBe(false);
  });
});

describe("parseReservedAddressOwners", () => {
  it("splits, trims and lowercases", () => {
    expect([...parseReservedAddressOwners(" Owner@Example.com , second@example.org,,")]).toEqual([
      "owner@example.com",
      "second@example.org",
    ]);
  });

  it("is empty when the env var is empty or unset", () => {
    expect(parseReservedAddressOwners(undefined).size).toBe(0);
    expect(parseReservedAddressOwners(null).size).toBe(0);
    expect(parseReservedAddressOwners("").size).toBe(0);
    expect(parseReservedAddressOwners(" , ").size).toBe(0);
  });
});

describe("isReservedAddressOwner", () => {
  const ORIGINAL = process.env.SHARED_RESERVED_ADDRESS_OWNERS;
  afterEach(() => {
    if (ORIGINAL === undefined) delete process.env.SHARED_RESERVED_ADDRESS_OWNERS;
    else process.env.SHARED_RESERVED_ADDRESS_OWNERS = ORIGINAL;
  });

  it("matches case-insensitively", () => {
    expect(isReservedAddressOwner("OWNER@example.com", "owner@example.com")).toBe(true);
    expect(isReservedAddressOwner(" owner@example.com ", "Owner@Example.COM")).toBe(true);
    expect(isReservedAddressOwner("someone@example.com", "owner@example.com")).toBe(false);
  });

  it("allows nobody when the list is empty or the owner is unknown", () => {
    expect(isReservedAddressOwner("owner@example.com", "")).toBe(false);
    expect(isReservedAddressOwner("owner@example.com", undefined)).toBe(false);
    expect(isReservedAddressOwner(null, "owner@example.com")).toBe(false);
    expect(isReservedAddressOwner("", "owner@example.com")).toBe(false);
  });

  it("reads SHARED_RESERVED_ADDRESS_OWNERS by default", () => {
    delete process.env.SHARED_RESERVED_ADDRESS_OWNERS;
    expect(isReservedAddressOwner("owner@example.com")).toBe(false);
    process.env.SHARED_RESERVED_ADDRESS_OWNERS = "owner@example.com";
    expect(isReservedAddressOwner("Owner@example.com")).toBe(true);
  });
});

describe("isSharedInboxAddress", () => {
  it("is true only for inbox local parts on the shared domain", () => {
    expect(isSharedInboxAddress("hello@letterstack.site")).toBe(true);
    expect(isSharedInboxAddress("Hello@LetterStack.site")).toBe(true);
    expect(isSharedInboxAddress("kripsy@letterstack.site")).toBe(false);
    expect(isSharedInboxAddress("newsletter@letterstack.site")).toBe(false);
    expect(isSharedInboxAddress("hello@acme.org")).toBe(false);
  });
});

describe("resolveReplyTo", () => {
  const owner = "owner@example.com";

  it("keeps an explicit reply-to on any sender", () => {
    expect(
      resolveReplyTo({ fromEmail: "kripsy@letterstack.site", replyTo: "desk@kripsy.in", ownerEmail: owner }),
    ).toBe("desk@kripsy.in");
    expect(resolveReplyTo({ fromEmail: "hello@acme.org", replyTo: "desk@acme.org" })).toBe("desk@acme.org");
  });

  it("falls back to the workspace default, then the owner, on the shared domain", () => {
    expect(
      resolveReplyTo({
        fromEmail: "kripsy@letterstack.site",
        replyTo: "  ",
        defaultReplyTo: "team@kripsy.in",
        ownerEmail: owner,
      }),
    ).toBe("team@kripsy.in");
    expect(resolveReplyTo({ fromEmail: "kripsy@letterstack.site", replyTo: null, ownerEmail: owner })).toBe(owner);
    expect(resolveReplyTo({ fromEmail: "newsletter@letterstack.site", ownerEmail: owner })).toBe(owner);
  });

  it("sends replies to hello@ itself, never to the default or the owner", () => {
    expect(
      resolveReplyTo({
        fromEmail: "hello@letterstack.site",
        defaultReplyTo: "team@kripsy.in",
        ownerEmail: owner,
      }),
    ).toBe("hello@letterstack.site");
    expect(resolveReplyTo({ fromEmail: "Hello@letterstack.site", replyTo: "  ", ownerEmail: owner })).toBe(
      "hello@letterstack.site",
    );
    expect(resolveReplyTo({ fromEmail: "hello@letterstack.site" })).toBe("hello@letterstack.site");
  });

  it("keeps an explicit reply-to on hello@", () => {
    expect(
      resolveReplyTo({
        fromEmail: "hello@letterstack.site",
        replyTo: "desk@kripsy.in",
        defaultReplyTo: "team@kripsy.in",
        ownerEmail: owner,
      }),
    ).toBe("desk@kripsy.in");
  });

  it("adds nothing for a workspace's own verified domain", () => {
    expect(
      resolveReplyTo({ fromEmail: "hello@acme.org", defaultReplyTo: "x@y.z", ownerEmail: owner }),
    ).toBeUndefined();
  });

  it("returns undefined when there is nowhere to send replies", () => {
    expect(resolveReplyTo({ fromEmail: "kripsy@letterstack.site" })).toBeUndefined();
  });
});

describe("shouldPauseSharedSender", () => {
  it("pauses at 0.5% complaints", () => {
    expect(shouldPauseSharedSender(5, 1000)).toBe(true);
    expect(shouldPauseSharedSender(4, 1000)).toBe(false);
  });

  it("never pauses on fewer than three complaints", () => {
    expect(shouldPauseSharedSender(2, 60)).toBe(false);
    expect(shouldPauseSharedSender(3, 60)).toBe(true);
  });

  it("ignores an empty audience", () => {
    expect(shouldPauseSharedSender(3, 0)).toBe(false);
  });
});
