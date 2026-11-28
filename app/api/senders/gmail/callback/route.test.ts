import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/send/gmail-auth", () => ({
  exchangeGmailCode: vi.fn(),
  revokeRefreshToken: vi.fn(),
  verifyGmailState: vi.fn(),
}));
vi.mock("@/lib/send/gmail", () => ({ sendGmailMessage: vi.fn() }));
vi.mock("@/db/connected-mailboxes", () => ({ upsertConnectedMailbox: vi.fn() }));
vi.mock("@/db/mailbox-invites", () => ({
  claimMailboxInvite: vi.fn(),
  getMailboxInvite: vi.fn(),
  setMailboxInviteMailbox: vi.fn(),
}));
vi.mock("@/db/organizations", () => ({ getMemberRole: vi.fn() }));
vi.mock("@/lib/auth-helpers", () => ({ currentUserId: vi.fn() }));
vi.mock("@/lib/send/qstash", () => ({ appBaseUrl: () => "https://app.test" }));

import { NextRequest } from "next/server";
import { exchangeGmailCode, revokeRefreshToken, verifyGmailState } from "@/lib/send/gmail-auth";
import { upsertConnectedMailbox } from "@/db/connected-mailboxes";
import { claimMailboxInvite, getMailboxInvite, setMailboxInviteMailbox } from "@/db/mailbox-invites";
import { getMemberRole } from "@/db/organizations";
import { currentUserId } from "@/lib/auth-helpers";
import { GMAIL_NONCE_COOKIE } from "@/lib/send/gmail-state";
import { GET } from "./route";

const invite = {
  id: "inv-1",
  organizationId: "org-1",
  createdBy: "member-1",
  usedAt: null,
  revokedAt: null,
  expiresAt: new Date(Date.now() + 86_400_000),
};
const grant = {
  email: "client@example.com",
  displayName: "Client",
  refreshToken: "refresh",
  accessToken: "access",
  accessTokenExpiresAt: new Date(),
  scope: "https://www.googleapis.com/auth/gmail.send",
};

function callback() {
  const request = new NextRequest("https://app.test/api/senders/gmail/callback?code=c&state=s");
  request.cookies.set(GMAIL_NONCE_COOKIE, "nonce-1");
  return GET(request);
}

function landing(response: Response) {
  const url = new URL(response.headers.get("location")!);
  return { path: url.pathname, status: url.searchParams.get("status"), message: url.searchParams.get("message") };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(verifyGmailState).mockReturnValue({
    inviteId: "inv-1",
    organizationId: "org-1",
    nonce: "nonce-1",
    issuedAt: Date.now(),
  });
  vi.mocked(getMailboxInvite).mockResolvedValue(invite as never);
  vi.mocked(getMemberRole).mockResolvedValue("admin" as never);
  vi.mocked(exchangeGmailCode).mockResolvedValue(grant);
  vi.mocked(claimMailboxInvite).mockResolvedValue(invite as never);
  vi.mocked(upsertConnectedMailbox).mockResolvedValue({ id: "mb-1" } as never);
});

describe("Gmail callback, invite flow", () => {
  it("attaches the client's mailbox to the link's workspace, owned by its maker", async () => {
    const result = landing(await callback());

    expect(result).toMatchObject({ path: "/connect-gmail/done", status: "connected" });
    expect(currentUserId).not.toHaveBeenCalled();
    expect(upsertConnectedMailbox).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: "org-1", userId: "member-1", connectedVia: "invite" }),
    );
    expect(setMailboxInviteMailbox).toHaveBeenCalledWith("inv-1", "mb-1");
  });

  it("spends the link only after the grant works", async () => {
    vi.mocked(exchangeGmailCode).mockRejectedValue(new Error("Google said no"));

    const result = landing(await callback());

    expect(result).toMatchObject({ status: "error", message: "Google said no" });
    expect(claimMailboxInvite).not.toHaveBeenCalled();
  });

  it("revokes the grant when another browser used the link first", async () => {
    vi.mocked(claimMailboxInvite).mockResolvedValue(null as never);

    const result = landing(await callback());

    expect(result.status).toBe("error");
    expect(result.message).toMatch(/already been used/);
    expect(revokeRefreshToken).toHaveBeenCalledWith("refresh");
    expect(upsertConnectedMailbox).not.toHaveBeenCalled();
  });

  it("refuses an expired link before talking to Google", async () => {
    vi.mocked(getMailboxInvite).mockResolvedValue({ ...invite, expiresAt: new Date(Date.now() - 1) } as never);

    const result = landing(await callback());

    expect(result.message).toMatch(/expired/);
    expect(exchangeGmailCode).not.toHaveBeenCalled();
  });

  it("refuses a link whose maker has left the workspace", async () => {
    vi.mocked(getMemberRole).mockResolvedValue(null as never);

    const result = landing(await callback());

    expect(result.message).toMatch(/no longer in that workspace/);
    expect(exchangeGmailCode).not.toHaveBeenCalled();
  });

  it("refuses a state from a different browser", async () => {
    vi.mocked(verifyGmailState).mockReturnValue({
      inviteId: "inv-1",
      organizationId: "org-1",
      nonce: "someone-else",
      issuedAt: Date.now(),
    });

    const result = landing(await callback());

    expect(result).toMatchObject({ path: "/connect-gmail/done", status: "error" });
    expect(getMailboxInvite).not.toHaveBeenCalled();
  });
});
