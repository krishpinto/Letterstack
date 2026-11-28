import { describe, expect, it, vi } from "vitest";

vi.mock("@/db/connected-mailboxes", () => ({
  decryptMailboxRefreshToken: vi.fn(),
  markMailboxError: vi.fn(),
  updateMailboxAccessToken: vi.fn(),
}));
vi.mock("./qstash", () => ({ appBaseUrl: () => "https://app.test" }));

import { GMAIL_SEND_SCOPE, grantAllowsSending } from "./gmail-auth";

describe("grantAllowsSending", () => {
  it("accepts a grant that includes gmail.send", () => {
    expect(
      grantAllowsSending(`https://www.googleapis.com/auth/userinfo.email ${GMAIL_SEND_SCOPE} openid`),
    ).toBe(true);
  });

  it("rejects a grant where the person unticked sending", () => {
    expect(grantAllowsSending("https://www.googleapis.com/auth/userinfo.email openid")).toBe(false);
    expect(grantAllowsSending(undefined)).toBe(false);
  });

  it("does not accept a scope that only starts with gmail.send", () => {
    expect(grantAllowsSending(`${GMAIL_SEND_SCOPE}.extra`)).toBe(false);
  });
});
