import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/lib/auth-helpers", () => ({ currentUserId: vi.fn() }));
vi.mock("@/db/campaigns", () => ({ getCampaignForUser: vi.fn() }));
vi.mock("@/db/campaign-recipients", () => ({
  addCampaignRecipient: vi.fn(),
  deleteCampaignRecipient: vi.fn(),
  listCampaignRecipients: vi.fn(),
}));
vi.mock("@/db/events", () => ({ campaignBouncedEmails: vi.fn() }));
// The workspace suppression list says every one of these addresses bounced
// (on some campaign). The report must not read it.
vi.mock("@/db/suppression", () => ({
  isSuppressedForOrganization: vi.fn(),
  listBouncedEmailsForOrganization: vi.fn(
    async () => new Set(["a@x.test", "b@x.test", "c@x.test"]),
  ),
}));

import { currentUserId } from "@/lib/auth-helpers";
import { getCampaignForUser } from "@/db/campaigns";
import { listCampaignRecipients } from "@/db/campaign-recipients";
import { campaignBouncedEmails } from "@/db/events";
import { GET } from "./route";

const row = (email: string, status = "sent") => ({
  id: email,
  email,
  name: null,
  status,
  sentAt: null,
  error: null,
});

function call() {
  return GET(new Request("https://app.test/api/campaigns/c1/recipients"), {
    params: Promise.resolve({ id: "c1" }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(currentUserId).mockResolvedValue("u1");
  vi.mocked(getCampaignForUser).mockResolvedValue({
    id: "c1",
    organizationId: "org1",
  } as never);
  vi.mocked(listCampaignRecipients).mockResolvedValue([
    row("a@x.test"),
    row("b@x.test"),
    row("c@x.test", "failed"),
  ] as never);
});

describe("GET /api/campaigns/[id]/recipients", () => {
  it("marks only the addresses that bounced on this campaign", async () => {
    // b bounced on this campaign; a and c bounced on other campaigns only.
    vi.mocked(campaignBouncedEmails).mockResolvedValue(new Set(["b@x.test"]));

    const res = await call();
    const body = await res.json();

    expect(campaignBouncedEmails).toHaveBeenCalledWith("c1");
    expect(body.recipients.map((r: { email: string; status: string }) => [r.email, r.status])).toEqual([
      ["a@x.test", "sent"],
      ["b@x.test", "bounced"],
      ["c@x.test", "failed"],
    ]);
  });

  it("matches bounce events whatever the address's case", async () => {
    vi.mocked(campaignBouncedEmails).mockResolvedValue(new Set(["a@x.test"]));
    vi.mocked(listCampaignRecipients).mockResolvedValue([row("A@X.test")] as never);

    const body = await (await call()).json();

    expect(body.recipients[0].status).toBe("bounced");
  });

  it("404s for a campaign the user cannot see", async () => {
    vi.mocked(getCampaignForUser).mockResolvedValue(null as never);

    const res = await call();

    expect(res.status).toBe(404);
    expect(campaignBouncedEmails).not.toHaveBeenCalled();
  });
});
