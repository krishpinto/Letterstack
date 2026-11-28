import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db/mailbox-invites", () => ({
  createMailboxInvite: vi.fn(),
  listMailboxInvites: vi.fn(async () => []),
}));
vi.mock("@/lib/auth-helpers", () => ({ currentOrganizationId: vi.fn(), currentUserId: vi.fn() }));
vi.mock("@/lib/organizations/require-owner", () => ({ requireManager: vi.fn() }));
vi.mock("@/lib/send/qstash", () => ({ appBaseUrl: () => "https://app.test" }));

import { NextResponse } from "next/server";
import { createMailboxInvite } from "@/db/mailbox-invites";
import { currentOrganizationId, currentUserId } from "@/lib/auth-helpers";
import { requireManager } from "@/lib/organizations/require-owner";
import { GET, POST } from "./route";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(currentUserId).mockResolvedValue("member-1");
  vi.mocked(currentOrganizationId).mockResolvedValue("org-1");
  vi.mocked(requireManager).mockResolvedValue({ userId: "member-1", organization: {} } as never);
});

describe("/api/senders/gmail/invites", () => {
  it("answers 401 when signed out, before looking at the workspace", async () => {
    vi.mocked(currentUserId).mockResolvedValue(null as never);

    expect((await GET()).status).toBe(401);
    expect(currentOrganizationId).not.toHaveBeenCalled();
  });

  it("refuses a plain member, so the card can hide the section", async () => {
    vi.mocked(requireManager).mockResolvedValue({
      error: NextResponse.json({ ok: false }, { status: 403 }),
    } as never);

    expect((await GET()).status).toBe(403);
  });

  it("makes a link for a manager and returns its URL once", async () => {
    vi.mocked(createMailboxInvite).mockResolvedValue({
      invite: { id: "inv-1", label: "Priya", expiresAt: new Date("2026-12-06T00:00:00Z") },
      token: "tok",
    } as never);

    const response = await POST(
      new Request("https://app.test/api/senders/gmail/invites", {
        method: "POST",
        body: JSON.stringify({ label: "  Priya  " }),
      }),
    );
    const body = await response.json();

    expect(body.url).toBe("https://app.test/connect-gmail/tok");
    expect(createMailboxInvite).toHaveBeenCalledWith({
      organizationId: "org-1",
      createdBy: "member-1",
      label: "Priya",
    });
  });
});
