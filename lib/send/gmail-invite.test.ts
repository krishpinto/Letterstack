import { describe, expect, it } from "vitest";
import {
  hashInviteToken,
  INVITE_TTL_MS,
  inviteStatus,
  inviteStatusMessage,
  inviteUrl,
  newInviteToken,
  parseInviteToken,
} from "./gmail-invite";

const now = Date.parse("2026-11-29T10:00:00.000Z");
const fresh = { usedAt: null, revokedAt: null, expiresAt: new Date(now + INVITE_TTL_MS) };

describe("invite tokens", () => {
  it("makes distinct url-safe tokens that parse back", () => {
    const a = newInviteToken();
    expect(parseInviteToken(a)).toBe(a);
    expect(newInviteToken()).not.toBe(a);
  });

  it("stores a hash, never the token", () => {
    const token = newInviteToken();
    const hash = hashInviteToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(token);
    expect(hashInviteToken(token)).toBe(hash);
  });

  it("rejects anything that can't be one of ours", () => {
    expect(parseInviteToken("")).toBeNull();
    expect(parseInviteToken("short")).toBeNull();
    expect(parseInviteToken(`${newInviteToken()}x`)).toBeNull();
    expect(parseInviteToken("../../etc/passwd/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")).toBeNull();
  });

  it("builds the link on the app's own host", () => {
    expect(inviteUrl("https://letterstack.site/", "tok")).toBe("https://letterstack.site/connect-gmail/tok");
  });
});

describe("inviteStatus", () => {
  it("is active until it expires, a week out", () => {
    expect(inviteStatus(fresh, now)).toBe("active");
    expect(inviteStatus(fresh, now + INVITE_TTL_MS)).toBe("expired");
    expect(INVITE_TTL_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it("works once", () => {
    expect(inviteStatus({ ...fresh, usedAt: new Date(now) }, now)).toBe("used");
  });

  it("reads revoked over everything else", () => {
    expect(inviteStatus({ ...fresh, usedAt: new Date(now), revokedAt: new Date(now) }, now)).toBe("revoked");
  });

  it("tells the client what to do for each dead link", () => {
    expect(inviteStatusMessage("used")).toMatch(/already been used/);
    expect(inviteStatusMessage("expired")).toMatch(/expired/);
    expect(inviteStatusMessage("revoked")).toMatch(/cancelled/);
  });
});
