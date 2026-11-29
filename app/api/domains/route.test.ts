import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-helpers", () => ({
  currentUserId: vi.fn().mockResolvedValue("u1"),
  currentOrganizationId: vi.fn().mockResolvedValue("org1"),
}));
vi.mock("@/lib/organizations/require-owner", () => ({
  requireMember: vi.fn().mockResolvedValue({ userId: "u1", organization: { id: "org1" } }),
  requireManager: vi.fn(),
}));
vi.mock("@/lib/organizations/sending-domains", () => ({
  disconnectSendingDomain: vi.fn(),
}));
vi.mock("@/db/sending-domains", () => ({
  addSendingDomain: vi.fn(),
  listSendingDomains: vi.fn(),
  removeSendingDomain: vi.fn(),
  sendingDomainLimitFor: vi.fn().mockResolvedValue(2),
  setSendingDomainVerified: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/send/domain-identity", () => ({
  configureDomainIdentity: vi.fn(),
  createDomainIdentity: vi.fn(),
  getDomainIdentityStatus: vi.fn(),
  isValidDomain: vi.fn(),
  releaseDomainIdentity: vi.fn(),
}));

import { listSendingDomains, setSendingDomainVerified } from "@/db/sending-domains";
import { getDomainIdentityStatus } from "@/lib/send/domain-identity";
import { GET } from "./route";

function row(domain: string, verified: boolean) {
  return {
    id: domain,
    organizationId: "org1",
    domain,
    verifiedAt: verified ? new Date("2026-01-01") : null,
    createdAt: new Date("2026-01-01"),
  };
}

function sesError(name: string) {
  const err = new Error(name);
  err.name = name;
  return err;
}

describe("GET /api/domains", () => {
  beforeEach(() => {
    vi.mocked(setSendingDomainVerified).mockClear();
  });

  it("reports one domain missing from SES without failing the others", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(listSendingDomains).mockResolvedValue([
      row("good.test", true),
      row("gone.test", true),
      row("slow.test", true),
    ]);
    vi.mocked(getDomainIdentityStatus).mockImplementation(async (domain) => {
      if (domain === "gone.test") throw sesError("NotFoundException");
      if (domain === "slow.test") throw sesError("TimeoutError");
      return {
        domain,
        zone: domain,
        dkimStatus: "SUCCESS",
        mailFromStatus: "SUCCESS",
        readyToSend: true,
        records: [],
      };
    });

    const response = await GET();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);

    const byDomain = Object.fromEntries(
      body.domains.map((d: { domain: string }) => [d.domain, d]),
    );
    expect(byDomain["good.test"]).toMatchObject({ identity: "found", readyToSend: true });
    expect(byDomain["gone.test"]).toMatchObject({ identity: "missing", readyToSend: false });
    expect(byDomain["slow.test"]).toMatchObject({ identity: "unavailable", readyToSend: false });

    // A missing identity can't send, so the stored verdict follows it. A
    // timeout says nothing about the domain, so its verdict is left alone.
    expect(setSendingDomainVerified).toHaveBeenCalledTimes(1);
    expect(setSendingDomainVerified).toHaveBeenCalledWith("org1", "gone.test", false);
  });

  it("still fails as a whole when the workspace's rows can't be read", async () => {
    vi.mocked(listSendingDomains).mockRejectedValue(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await GET();
    expect(response.status).toBe(502);
    expect((await response.json()).ok).toBe(false);
  });
});
