import {
  claimCampaignForSending,
  claimDispatchRound,
  getCampaign,
  markCampaignFailed,
  revertCampaignClaim,
} from "@/db/campaigns";
import {
  failAllPendingForCampaign,
  failPendingRecipients,
  listRecipientStates,
  readSendableAudience,
  recipientStatusCounts,
} from "@/db/campaign-recipients";
import {
  getSendUsage,
  releaseSendQuota,
  startTrialClockOnFirstSend,
  tryReserveSendQuota,
} from "@/db/organizations";
import {
  getMailbox,
  releaseMailboxQuota,
  tryReserveMailboxQuota,
} from "@/db/connected-mailboxes";
import { listVerifiedSendingDomains } from "@/db/sending-domains";
import { getSharedSender, replyToForSend } from "@/db/shared-sender";
import { notifyAdminsOfCampaignSend } from "@/lib/admin-notify";
import { notifyCampaignFailed } from "@/lib/notifications/campaign-notifications";
import { publishSesBatches, type FrozenContent, type QueueResult } from "./send-campaign";
import { publishGmailRun } from "./gmail-campaign";
import { settleCampaign } from "./qstash-worker";
import { RESUME_COOLDOWN_MS } from "./send-policy";
import { isAllowedFromEmail } from "./sender-identity";
import { mailboxAllowance, mailboxCapFor } from "./mailbox-cap";
import { PLAN_LIMITS } from "@/lib/plans/limits";
import { isSharedDomainAddress, SHARED_SENDER_PAUSED_MESSAGE } from "./shared-sender";

/**
 * A send the user has to fix before it can go: no recipients, not enough
 * quota, a sender that cannot send. The message is written for the person
 * who pressed Send.
 */
export class SendRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SendRefusedError";
  }
}

/**
 * The campaign is sending, but some of this round's batches did not make it
 * onto the queue. Nothing is lost: the rows are still pending, and running
 * the round again (a QStash retry of the scheduled dispatch, or Resume)
 * queues only what is missing.
 */
export class QueueIncompleteError extends Error {
  constructor(public result: QueueResult) {
    super(
      `Queued ${result.queued} of ${result.total} batches. The rest are still pending; press Resume to queue them.`,
    );
    this.name = "QueueIncompleteError";
  }
}

/** Who asked for the send. A schedule can only start a campaign still "scheduled". */
export type DispatchTrigger = "now" | "schedule";

export type DispatchResult =
  | { outcome: "started"; total: number; batches: number }
  /** Another request claimed the campaign first; this one did nothing. */
  | { outcome: "already_sending" };

type Campaign = NonNullable<Awaited<ReturnType<typeof getCampaign>>>;

/** One channel's quota and queueing, so each sequence below is written once. */
type Channel = {
  reserve(count: number): Promise<void>;
  release(count: number): Promise<void>;
  /** Queue this round's pending work. Never reserves anything. */
  queue(dispatchKey: string): Promise<QueueResult>;
};

function overQuotaMessage(count: number, used: number, limit: number) {
  const remaining = Math.max(0, limit - used);
  return (
    `This send is ${count.toLocaleString()} emails but only ${remaining.toLocaleString()} of your ${limit.toLocaleString()} monthly emails are left. ` +
    `Upgrade in Settings → Billing, or send to a smaller group.`
  );
}

async function reserveOrgQuota(organizationId: string, count: number) {
  // All-or-nothing: reserve the whole audience up front so a campaign is
  // never cut off partway through its list for no reason the sender can see.
  if (await tryReserveSendQuota(organizationId, count)) return;
  // Read usage only on the refusal path, so the happy path stays one query.
  const usage = await getSendUsage(organizationId);
  throw new SendRefusedError(overQuotaMessage(count, usage.used, usage.limit));
}

async function sesChannel(campaign: Campaign): Promise<Channel> {
  // The From address has to be one SES will send for: the shared address
  // or one on this org's verified domains. A Gmail address here (a reused
  // Gmail campaign that lost its sender type) would be rejected by SES for
  // every recipient, one quota unit at a time, so refuse before reserving.
  const [verifiedDomains, shared] = await Promise.all([
    listVerifiedSendingDomains(campaign.organizationId),
    getSharedSender(campaign.organizationId),
  ]);
  if (!isAllowedFromEmail(campaign.fromEmail, verifiedDomains, [], shared?.ownAddress ?? null)) {
    throw new SendRefusedError(
      `This campaign sends from ${campaign.fromEmail}, which isn't a verified sender for this workspace. ` +
        `Choose a sender on the campaign, then send again.`,
    );
  }
  if (shared?.pausedAt && isSharedDomainAddress(campaign.fromEmail)) {
    throw new SendRefusedError(SHARED_SENDER_PAUSED_MESSAGE);
  }

  const content: FrozenContent = {
    subject: campaign.subject,
    html: campaign.htmlSnapshot,
    text: campaign.textSnapshot,
    fromName: campaign.fromName,
    fromEmail: campaign.fromEmail,
    // sendCampaignBatch passes this to SES as ReplyToAddresses. On the
    // shared domain, which has no inbox, an empty one falls back to the
    // workspace default and then the owner (see resolveReplyTo).
    replyTo: await replyToForSend(
      campaign.organizationId,
      campaign.fromEmail,
      campaign.replyTo,
      shared?.defaultReplyTo,
    ),
  };
  return {
    reserve: (count) => reserveOrgQuota(campaign.organizationId, count),
    release: (count) => releaseSendQuota(campaign.organizationId, count),
    queue: async (dispatchKey) =>
      publishSesBatches({
        content,
        userId: campaign.userId,
        organizationId: campaign.organizationId,
        campaignId: campaign.id,
        dispatchKey,
        recipients: await listRecipientStates(campaign.id),
      }),
  };
}

/** "29 Nov, 18:30 UTC": the server has no idea of the reader's time zone. */
function formatUtc(date: Date) {
  const day = date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${day}, ${time} UTC`;
}

/** Why a Gmail send was refused for its daily cap, and what would help. */
export function mailboxOverCapMessage(
  count: number,
  allowance: { limit: number; remaining: number; setBy: "plan" | "provider" },
) {
  const head =
    `This send is ${count.toLocaleString()} emails but this Gmail account can send ` +
    `${allowance.remaining.toLocaleString()} more in the next 24 hours`;
  if (allowance.setBy === "plan") {
    return (
      `${head} (${allowance.limit.toLocaleString()} a day on the ${PLAN_LIMITS.free.label} plan). ` +
      `Upgrade in Settings → Billing to send up to Gmail's own limit, or send to a smaller group.`
    );
  }
  return (
    `${head} (${allowance.limit.toLocaleString()} a day, just under Gmail's own limit). ` +
    `Send to a smaller group, or send the rest tomorrow.`
  );
}

async function gmailChannel(campaign: Campaign, actingUserId?: string): Promise<Channel> {
  if (!campaign.mailboxId) {
    throw new SendRefusedError("This campaign isn't set to send through a connected Gmail account");
  }
  const mailbox = await getMailbox(campaign.mailboxId);
  if (!mailbox || mailbox.organizationId !== campaign.organizationId) {
    throw new SendRefusedError("The connected Gmail account for this campaign was not found");
  }
  if (mailbox.status !== "active") {
    throw new SendRefusedError(
      mailbox.status === "revoked"
        ? "This Gmail account is no longer connected. Reconnect it or choose a different sender."
        : "This Gmail account needs to be reconnected before it can send.",
    );
  }
  // Gmail refused a send for its sending limit and set a time to try again.
  // Starting or resuming now would only hit the same wall; a held campaign
  // already has its chunk queued for that time.
  if (mailbox.pausedUntil && mailbox.pausedUntil.getTime() > Date.now()) {
    throw new SendRefusedError(
      `Gmail paused sending from ${mailbox.email} until ${formatUtc(mailbox.pausedUntil)}, ` +
        `after it reached Gmail's own sending limit. A paused campaign carries on by itself then; ` +
        `anything new can be sent after that time.`,
    );
  }
  // A connected mailbox belongs to the member who connected it (the
  // campaign create and edit routes only offer a member their own), unlike
  // a verified domain, which is org-wide. Checked here too, at the moment
  // of sending, because the editor only checks when the From address
  // changes: a teammate opening someone else's Gmail campaign could
  // otherwise send through that person's account. The schedule route makes
  // the same check when the schedule is set; the scheduled dispatch itself
  // has no acting user.
  if (actingUserId && mailbox.userId !== actingUserId) {
    throw new SendRefusedError(
      `This campaign sends through ${mailbox.email}, which another member connected. ` +
        `Only they can send it. Choose a different sender to send it yourself.`,
    );
  }

  const content: FrozenContent = {
    subject: campaign.subject,
    html: campaign.htmlSnapshot,
    text: campaign.textSnapshot,
    fromName: campaign.fromName,
    fromEmail: mailbox.email,
    replyTo: campaign.replyTo ?? undefined,
  };

  return {
    async reserve(count) {
      // Two ceilings, both enforced: the mailbox's own daily cap (checked
      // first — cheaper to fail) and the org's monthly plan allowance.
      // Skipping the second would let one connected mailbox send far more
      // per month than the org's plan allows.
      const cap = await mailboxCapFor(mailbox);
      if (!(await tryReserveMailboxQuota(mailbox.id, count, cap.limit))) {
        throw new SendRefusedError(mailboxOverCapMessage(count, await mailboxAllowance(mailbox)));
      }
      try {
        await reserveOrgQuota(campaign.organizationId, count);
      } catch (err) {
        await releaseMailboxQuota(mailbox.id, count);
        throw err;
      }
    },
    async release(count) {
      await releaseMailboxQuota(mailbox.id, count);
      await releaseSendQuota(campaign.organizationId, count);
    },
    queue: async (dispatchKey) =>
      publishGmailRun({
        content,
        userId: campaign.userId,
        organizationId: campaign.organizationId,
        mailboxId: mailbox.id,
        campaignId: campaign.id,
        dispatchKey,
        recipients: await listRecipientStates(campaign.id),
      }),
  };
}

/**
 * The channel a campaign sends through, after checking it can: throws
 * SendRefusedError if the sender is unusable or not the acting user's to
 * use. `actingUserId` is the member who pressed Send, Resume or Schedule;
 * unset for QStash-driven steps, which have no user.
 */
function channelFor(campaign: Campaign, actingUserId?: string): Promise<Channel> {
  return campaign.senderType === "mailbox"
    ? gmailChannel(campaign, actingUserId)
    : sesChannel(campaign);
}

/**
 * Check, without reserving or queueing anything, that this member could
 * send this campaign as it is set up now. For the schedule route, so a
 * schedule that is bound to fail says so when it is set, not when it fires.
 */
export async function assertCampaignCanSend(campaign: Campaign, actingUserId: string) {
  await channelFor(campaign, actingUserId);
}

/** The key that names a dispatch round in QStash deduplication ids. */
function dispatchKeyOf(dispatchedAt: Date): string {
  return String(dispatchedAt.getTime());
}

/**
 * Single entry point for "Send now" and the scheduled dispatch. Routes to
 * the SES or Gmail channel based on the campaign's own senderType, so
 * neither caller has to know or duplicate that branch.
 *
 * Order matters:
 *   1. read the audience and reserve quota for it,
 *   2. claim the campaign with one guarded UPDATE,
 *   3. only the winner fails suppressed rows and queues batches.
 * Reserving before claiming means a crash between the two can only ever
 * over-count quota, never send without it. A request that loses the claim
 * hands its reservation straight back.
 */
export async function dispatchCampaign(
  campaignId: string,
  trigger: DispatchTrigger,
  actingUserId?: string,
): Promise<DispatchResult> {
  const campaign = await getCampaign(campaignId);
  if (!campaign) throw new Error("Campaign not found");

  // "failed" is startable by hand: a scheduled send refused at fire time
  // (over quota, say) keeps its pending rows, and once the owner has fixed
  // the cause, Send now should just work. Only pending rows are sent, so a
  // campaign whose recipients all failed has nothing to resend.
  const from = trigger === "schedule" ? ["scheduled"] : ["draft", "scheduled", "failed"];
  if (!from.includes(campaign.status)) return { outcome: "already_sending" };

  const channel = await channelFor(campaign, actingUserId);

  const { allowed, suppressed } = await readSendableAudience(campaignId, campaign.organizationId);
  if (allowed.length === 0) {
    throw new SendRefusedError(
      suppressed.length > 0
        ? "Every recipient on this campaign is on the suppression list, so there is no one to send to."
        : "Add at least one recipient before sending",
    );
  }

  await channel.reserve(allowed.length);

  const dispatchedAt = await claimCampaignForSending(campaignId, from);
  if (!dispatchedAt) {
    await channel.release(allowed.length);
    return { outcome: "already_sending" };
  }

  await failPendingRecipients(
    suppressed.map((row) => row.id),
    "suppressed",
  );

  // First send starts the free Pro countdown. After the first this is a
  // no-op: the guard lives in the statement.
  await startTrialClockOnFirstSend(campaign.organizationId);

  const queued = await channel.queue(dispatchKeyOf(dispatchedAt));

  if (queued.queued === 0 && trigger === "now") {
    // Nothing reached the queue (QStash down), so no worker can be holding
    // a row: put the campaign back and hand the quota back, and the person
    // who pressed Send gets an error they can retry. A scheduled dispatch
    // keeps its claim instead and lets QStash retry it; see
    // ensureCampaignQueued.
    await revertCampaignClaim(campaignId, campaign.status);
    await channel.release(allowed.length);
    throw new Error("Could not queue the send. Nothing was sent; try again in a minute.");
  }

  // After the send is committed, never before: a notification for a send
  // that did not happen is worse than none. Awaited because a serverless
  // function can freeze the moment it returns; the call swallows its own
  // errors, so it cannot fail the send it reports.
  if (queued.queued > 0) await notifyAdminsOfCampaignSend(campaignId);

  if (queued.queued < queued.total) throw new QueueIncompleteError(queued);

  return { outcome: "started", total: allowed.length, batches: queued.total };
}

export type ResumeResult =
  | { outcome: "resumed"; pending: number; batches: number }
  /** Every row is sent, failed, or in a worker's hands right now. */
  | { outcome: "nothing_to_resume"; inFlight: number }
  /** A round started less than RESUME_COOLDOWN_MS ago. */
  | { outcome: "too_soon" }
  | { outcome: "not_sending" };

/**
 * Re-queue whatever a sending campaign has left — the server side of the
 * "Resume send" button. Safe to call at any time:
 *
 *   - It reserves no quota. Every pending row was reserved when the send
 *     started, and is released only when it fails without reaching the
 *     provider, at which point it is no longer pending.
 *   - It queues only rows still "pending". A row a worker is sending right
 *     now is "sending" and is left alone, and if a batch it re-queues is
 *     also still sitting in QStash's retry backoff, whichever copy runs
 *     first claims each row and the other skips it.
 *   - Two Resumes in a row start one round, not two (claimDispatchRound).
 */
export async function resumeCampaign(
  campaignId: string,
  actingUserId?: string,
): Promise<ResumeResult> {
  const campaign = await getCampaign(campaignId);
  if (!campaign || campaign.status !== "sending") return { outcome: "not_sending" };

  // Settle first: fails claims whose worker is long gone, and closes the
  // campaign if that was all it was waiting for.
  const { inFlight } = await settleCampaign(campaignId);
  const counts = await recipientStatusCounts(campaignId);
  if (counts.pending === 0) return { outcome: "nothing_to_resume", inFlight };

  // Validate the sender before starting a round: a Gmail account that still
  // needs reconnecting should say so, not queue a run that halts at once.
  const channel = await channelFor(campaign, actingUserId);

  const dispatchedAt = await claimDispatchRound(campaignId, RESUME_COOLDOWN_MS);
  if (!dispatchedAt) return { outcome: "too_soon" };

  const queued = await channel.queue(dispatchKeyOf(dispatchedAt));
  if (queued.queued < queued.total) throw new QueueIncompleteError(queued);

  return { outcome: "resumed", pending: counts.pending, batches: queued.total };
}

/**
 * Make sure the current round of a sending campaign is fully queued.
 *
 * For the scheduled dispatch when QStash retries it after a partial publish:
 * by then the campaign is already "sending", so dispatchCampaign would do
 * nothing and the batches that never made it would be stranded. Reusing the
 * round's key means QStash drops every batch it already holds, so only the
 * missing ones go out. No quota is reserved; the first attempt did that.
 */
export async function ensureCampaignQueued(campaignId: string): Promise<QueueResult> {
  const campaign = await getCampaign(campaignId);
  if (!campaign || campaign.status !== "sending" || !campaign.lastDispatchedAt) {
    return { queued: 0, total: 0 };
  }
  let channel: Channel;
  try {
    channel = await channelFor(campaign);
  } catch (err) {
    // The sender stopped being usable between the claim and this retry
    // (the Gmail account was disconnected). Nothing will ever send the
    // rest, so end the campaign instead of retrying forever.
    if (err instanceof SendRefusedError) {
      await failCampaign(campaignId, err.message, ["sending"]);
      return { queued: 0, total: 0 };
    }
    throw err;
  }
  const queued = await channel.queue(dispatchKeyOf(campaign.lastDispatchedAt));
  if (queued.queued < queued.total) throw new QueueIncompleteError(queued);
  return queued;
}

/**
 * End a campaign as "failed" with a reason its owner can act on, and tell
 * them. Returns whether this call made the transition; only that call
 * notifies, so a QStash redelivery cannot mail twice.
 *
 * From "sending", rows no worker has claimed are failed with the same
 * reason and their quota is handed back: they were reserved when the send
 * started and will now never reach the provider. Rows a worker holds right
 * now finish normally; no new row can be claimed once the campaign is not
 * "sending".
 */
export async function failCampaign(
  campaignId: string,
  reason: string,
  from: readonly string[],
): Promise<boolean> {
  const campaign = await getCampaign(campaignId);
  if (!campaign) return false;
  if (!(await markCampaignFailed(campaignId, reason, from))) return false;

  if (campaign.status === "sending") {
    const unsent = await failAllPendingForCampaign(campaignId, reason);
    await releaseSendQuota(campaign.organizationId, unsent);
    if (campaign.senderType === "mailbox" && campaign.mailboxId) {
      await releaseMailboxQuota(campaign.mailboxId, unsent);
    }
  }

  await notifyCampaignFailed(campaignId, reason);
  return true;
}
