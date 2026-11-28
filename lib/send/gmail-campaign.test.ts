import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db/campaign-recipients", () => ({
  claimCampaignRecipient: vi.fn(),
  finishCampaignRecipient: vi.fn(),
  returnCampaignRecipientToPending: vi.fn(),
}));
vi.mock("@/db/suppression", () => ({ isSuppressedForOrganization: vi.fn() }));
vi.mock("@/db/connected-mailboxes", () => ({
  getMailbox: vi.fn(),
  getMailboxSendUsage: vi.fn(),
  markMailboxError: vi.fn(),
  pauseMailboxUntil: vi.fn(),
  releaseMailboxQuota: vi.fn(),
  tryReserveMailboxQuota: vi.fn(),
}));
vi.mock("./mailbox-cap", () => ({
  mailboxCapFor: vi.fn(async () => ({ limit: 450, setBy: "provider" })),
}));
vi.mock("@/db/campaigns", () => ({ holdCampaign: vi.fn(), clearCampaignHold: vi.fn() }));
vi.mock("@/lib/notifications/campaign-notifications", () => ({ notifyCampaignPaused: vi.fn() }));
vi.mock("@/db/organizations", () => ({ releaseSendQuota: vi.fn() }));
vi.mock("./gmail-auth", () => ({
  getValidAccessToken: vi.fn(),
  MailboxReauthRequiredError: class extends Error {},
}));
vi.mock("./gmail", () => ({ sendGmailMessage: vi.fn() }));
vi.mock("./ses", () => ({ sendEmail: vi.fn() }));
vi.mock("./qstash", () => ({
  appBaseUrl: () => "https://app.test",
  publishQstashJSON: vi.fn(),
  qstashNotBefore: (ms: number) => Math.floor(ms / 1000),
}));
vi.mock("@/lib/email/unsubscribe", () => ({
  personalizeUnsubscribe: (content: { html: string; text: string }) => content,
  unsubscribeOneClickUrl: () => "https://app.test/u/one-click",
  unsubscribePageUrl: () => "https://app.test/u",
}));

import {
  claimCampaignRecipient,
  finishCampaignRecipient,
  returnCampaignRecipientToPending,
} from "@/db/campaign-recipients";
import { isSuppressedForOrganization } from "@/db/suppression";
import {
  getMailbox,
  getMailboxSendUsage,
  markMailboxError,
  pauseMailboxUntil,
  releaseMailboxQuota,
  tryReserveMailboxQuota,
} from "@/db/connected-mailboxes";
import { releaseSendQuota } from "@/db/organizations";
import { clearCampaignHold, holdCampaign } from "@/db/campaigns";
import { notifyCampaignPaused } from "@/lib/notifications/campaign-notifications";
import { getValidAccessToken, MailboxReauthRequiredError } from "./gmail-auth";
import { sendGmailMessage } from "./gmail";
import { publishQstashJSON } from "./qstash";
import { sendGmailChunk, type GmailRunPayload } from "./gmail-campaign";
import { GMAIL_CHUNK_SIZE } from "./send-policy";

const ids = Array.from({ length: GMAIL_CHUNK_SIZE + 5 }, (_, i) => `r${String(i).padStart(2, "0")}`);

const payload: GmailRunPayload = {
  content: { subject: "Hi", html: "<p>hi</p>", text: "hi", fromName: "Me", fromEmail: "me@gmail.test" },
  userId: "u1",
  organizationId: "org1",
  mailboxId: "m1",
  campaignId: "c1",
  campaignRecipientIds: ids,
  offset: 0,
  dispatchKey: "k1",
};

/** A Gmail API error, shaped the way gaxios throws it. */
function gmailError(status: number, message: string, reason?: string) {
  return Object.assign(new Error(message), {
    status,
    response: { status, data: { error: { code: status, message, errors: reason ? [{ reason }] : [] } } },
  });
}

/** Run the chunk with the pacing sleeps fast-forwarded. */
async function run(input: GmailRunPayload) {
  const pending = sendGmailChunk(input);
  pending.catch(() => {});
  await vi.runAllTimersAsync();
  return pending;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.mocked(getMailbox).mockResolvedValue({
    id: "m1",
    email: "me@gmail.test",
    status: "active",
    pausedUntil: null,
  } as never);
  vi.mocked(claimCampaignRecipient).mockImplementation(async (id: string) => ({
    id,
    email: `${id}@x.test`,
  }));
  vi.mocked(isSuppressedForOrganization).mockResolvedValue(false);
  vi.mocked(getValidAccessToken).mockResolvedValue("token");
  vi.mocked(sendGmailMessage).mockResolvedValue("g1");
  vi.mocked(finishCampaignRecipient).mockResolvedValue(true);
  vi.mocked(tryReserveMailboxQuota).mockResolvedValue(true);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("sendGmailChunk", () => {
  it("sends one chunk, then queues the next from where it stopped", async () => {
    const result = await run(payload);

    expect(sendGmailMessage).toHaveBeenCalledTimes(GMAIL_CHUNK_SIZE);
    expect(result.continued).toBe(true);
    expect(publishQstashJSON).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "https://app.test/api/send/gmail-campaign-worker",
        deduplicationId: `c1-k1-g${GMAIL_CHUNK_SIZE}`,
        body: expect.objectContaining({ offset: GMAIL_CHUNK_SIZE, campaignRecipientIds: ids }),
      }),
    );
  });

  it("paces the next chunk instead of starting it at once", async () => {
    const before = Math.floor(Date.now() / 1000);

    await run(payload);

    const args = vi.mocked(publishQstashJSON).mock.calls[0][0] as { notBefore?: number };
    // The fake clock moved by the run's own sleeps; the gap is on top.
    expect(args.notBefore).toBeGreaterThanOrEqual(before + 45);
  });

  it("takes one place in the daily cap per send, at the plan-aware limit", async () => {
    await run(payload);
    expect(tryReserveMailboxQuota).toHaveBeenCalledTimes(GMAIL_CHUNK_SIZE);
    expect(tryReserveMailboxQuota).toHaveBeenCalledWith("m1", 1, 450);
  });

  it("carries a campaign bigger than today's allowance over to the next window", async () => {
    const windowStart = new Date(Date.now() - 60 * 60 * 1000);
    vi.mocked(tryReserveMailboxQuota)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValue(false);
    vi.mocked(getMailboxSendUsage).mockResolvedValue({ used: 450, windowStart });
    const until = windowStart.getTime() + 24 * 60 * 60 * 1000;

    const result = await run(payload);

    expect(result).toMatchObject({ sent: 2, halt: { kind: "daily_cap", until, limit: 450 } });
    expect(returnCampaignRecipientToPending).toHaveBeenCalledWith("r02");
    expect(sendGmailMessage).toHaveBeenCalledTimes(2);
    expect(holdCampaign).toHaveBeenCalledWith("c1", "daily_cap", new Date(until));
    expect(publishQstashJSON).toHaveBeenCalledWith(
      expect.objectContaining({
        deduplicationId: `c1-k1-g0-p${Math.floor(until / 1000)}`,
        notBefore: Math.floor(until / 1000),
        body: expect.objectContaining({ offset: 0 }),
      }),
    );
    expect(notifyCampaignPaused).not.toHaveBeenCalled();
  });

  it("gives back the daily place of a row that Gmail stopped before it went", async () => {
    vi.mocked(sendGmailMessage).mockRejectedValue(gmailError(429, "User-rate limit exceeded (Mail sending)"));

    await run(payload);

    expect(releaseMailboxQuota).toHaveBeenCalledWith("m1", 1);
  });

  it("does not take a daily place for a suppressed address", async () => {
    vi.mocked(isSuppressedForOrganization).mockResolvedValueOnce(true).mockResolvedValue(false);

    await run(payload);

    expect(tryReserveMailboxQuota).toHaveBeenCalledTimes(GMAIL_CHUNK_SIZE - 1);
    expect(releaseSendQuota).toHaveBeenCalledWith("org1", 1);
    expect(releaseMailboxQuota).not.toHaveBeenCalled();
  });

  it("queues nothing after the last chunk", async () => {
    const result = await run({ ...payload, offset: GMAIL_CHUNK_SIZE });

    expect(sendGmailMessage).toHaveBeenCalledTimes(5);
    expect(result.continued).toBe(false);
    expect(publishQstashJSON).not.toHaveBeenCalled();
  });

  it("stops the run when the mailbox needs reconnecting", async () => {
    vi.mocked(getValidAccessToken).mockRejectedValue(new MailboxReauthRequiredError("reauth"));

    const result = await run(payload);

    expect(result.halt?.kind).toBe("reconnect");
    expect(returnCampaignRecipientToPending).toHaveBeenCalledWith("r00");
    expect(holdCampaign).toHaveBeenCalledWith("c1", "reconnect", null);
    expect(finishCampaignRecipient).not.toHaveBeenCalled();
    expect(publishQstashJSON).not.toHaveBeenCalled();
  });

  it("refreshes once on a 401, and keeps sending when the refresh works", async () => {
    vi.mocked(sendGmailMessage)
      .mockRejectedValueOnce(gmailError(401, "Request had invalid authentication credentials."))
      .mockResolvedValue("g1");
    vi.mocked(getValidAccessToken).mockResolvedValueOnce("stale").mockResolvedValue("fresh");

    const result = await run(payload);

    expect(getValidAccessToken).toHaveBeenLastCalledWith(expect.anything(), { forceRefresh: true });
    expect(result.halt).toBeNull();
    expect(result.sent).toBe(GMAIL_CHUNK_SIZE);
    expect(finishCampaignRecipient).not.toHaveBeenCalledWith(expect.anything(), "failed", expect.anything());
  });

  it("pauses instead of failing everyone when access dies mid-run", async () => {
    // Password changed: the in-date token gets 401 and the refresh is dead.
    vi.mocked(sendGmailMessage).mockRejectedValue(gmailError(401, "Invalid Credentials"));
    vi.mocked(getValidAccessToken)
      .mockResolvedValueOnce("stale")
      .mockRejectedValue(new MailboxReauthRequiredError("m1"));

    const result = await run(payload);

    expect(result.halt?.kind).toBe("reconnect");
    expect(finishCampaignRecipient).not.toHaveBeenCalled();
    expect(returnCampaignRecipientToPending).toHaveBeenCalledTimes(1);
    expect(holdCampaign).toHaveBeenCalledWith("c1", "reconnect", null);
  });

  it("tells the owner once, when the campaign first pauses for reconnect", async () => {
    vi.mocked(getValidAccessToken).mockRejectedValue(new MailboxReauthRequiredError("m1"));
    vi.mocked(holdCampaign).mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    await run(payload);
    await run(payload);

    expect(notifyCampaignPaused).toHaveBeenCalledTimes(1);
    expect(notifyCampaignPaused).toHaveBeenCalledWith("c1", expect.stringContaining("Reconnect"));
  });

  it("does not mail the owner for Gmail's sending limit", async () => {
    vi.mocked(sendGmailMessage).mockRejectedValue(gmailError(429, "User-rate limit exceeded (Mail sending)"));
    vi.mocked(holdCampaign).mockResolvedValue(true);

    await run(payload);

    expect(notifyCampaignPaused).not.toHaveBeenCalled();
  });

  it("marks the mailbox when the send permission is missing", async () => {
    vi.mocked(sendGmailMessage).mockRejectedValue(
      gmailError(403, "Request had insufficient authentication scopes.", "insufficientPermissions"),
    );

    const result = await run(payload);

    expect(result.halt?.kind).toBe("reconnect");
    expect(markMailboxError).toHaveBeenCalledWith("m1", expect.stringContaining("Send email on your behalf"));
  });

  it("waits out Gmail's sending limit, and queues the same chunk for then", async () => {
    vi.mocked(sendGmailMessage)
      .mockResolvedValueOnce("g1")
      .mockRejectedValueOnce(
        gmailError(429, "User-rate limit exceeded.  Retry after 2099-01-01T00:00:00.000Z (Mail sending)"),
      );
    const until = Date.parse("2099-01-01T00:00:00.000Z");

    const result = await run(payload);

    expect(result).toMatchObject({ sent: 1, failed: 0, halt: { kind: "quota", until } });
    expect(returnCampaignRecipientToPending).toHaveBeenCalledWith("r01");
    expect(pauseMailboxUntil).toHaveBeenCalledWith("m1", new Date(until));
    expect(holdCampaign).toHaveBeenCalledWith("c1", "quota", new Date(until));
    expect(publishQstashJSON).toHaveBeenCalledWith(
      expect.objectContaining({
        deduplicationId: `c1-k1-g0-p${until / 1000}`,
        notBefore: until / 1000,
        body: expect.objectContaining({ offset: 0 }),
      }),
    );
  });

  it("does not send through a mailbox Gmail has paused, and clears no hold", async () => {
    const until = Date.now() + 3_600_000;
    vi.mocked(getMailbox).mockResolvedValue({
      id: "m1",
      email: "me@gmail.test",
      status: "active",
      pausedUntil: new Date(until),
    } as never);

    const result = await run(payload);

    expect(claimCampaignRecipient).not.toHaveBeenCalled();
    expect(result.halt).toEqual({ kind: "quota", until });
    expect(clearCampaignHold).not.toHaveBeenCalled();
  });

  it("lifts a quota hold once the chunk can send again", async () => {
    await run(payload);
    expect(clearCampaignHold).toHaveBeenCalledWith("c1", ["quota", "daily_cap"]);
  });

  it("holds for reconnect when the mailbox was disconnected", async () => {
    vi.mocked(getMailbox).mockResolvedValue(null as never);

    const result = await run(payload);

    expect(result.halt?.kind).toBe("reconnect");
    expect(claimCampaignRecipient).not.toHaveBeenCalled();
    expect(holdCampaign).toHaveBeenCalledWith("c1", "reconnect", null);
  });

  it("fails only the one recipient Gmail refuses, and carries on", async () => {
    vi.mocked(sendGmailMessage)
      .mockRejectedValueOnce(gmailError(400, "Invalid To header", "invalidArgument"))
      .mockResolvedValue("g1");

    const result = await run(payload);

    expect(finishCampaignRecipient).toHaveBeenCalledWith("r00", "failed", "Invalid To header");
    expect(result).toMatchObject({ failed: 1, sent: GMAIL_CHUNK_SIZE - 1, halt: null, continued: true });
  });

  it("reads a message queued before chunking as the start of a run", async () => {
    const legacy = { ...payload, offset: undefined, dispatchKey: undefined };

    await run(legacy);

    expect(sendGmailMessage).toHaveBeenCalledTimes(GMAIL_CHUNK_SIZE);
    expect(publishQstashJSON).toHaveBeenCalledWith(
      expect.objectContaining({ deduplicationId: `c1-legacy-g${GMAIL_CHUNK_SIZE}` }),
    );
  });
});
