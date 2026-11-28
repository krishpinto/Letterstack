import {
  claimCampaignRecipient,
  finishCampaignRecipient,
  returnCampaignRecipientToPending,
} from "@/db/campaign-recipients";
import { clearCampaignHold, holdCampaign } from "@/db/campaigns";
import { isSuppressedForOrganization } from "@/db/suppression";
import {
  getMailbox,
  markMailboxError,
  pauseMailboxUntil,
  releaseMailboxQuota,
} from "@/db/connected-mailboxes";
import { releaseSendQuota } from "@/db/organizations";
import { notifyCampaignPaused } from "@/lib/notifications/campaign-notifications";
import { getValidAccessToken, MailboxReauthRequiredError } from "./gmail-auth";
import { sendGmailMessage } from "./gmail";
import { classifyGmailError, mailboxErrorMessage, type GmailErrorVerdict } from "./gmail-errors";
import { appBaseUrl, publishQstashJSON, qstashNotBefore } from "./qstash";
import {
  personalizeUnsubscribe,
  unsubscribeOneClickUrl,
  unsubscribePageUrl,
} from "@/lib/email/unsubscribe";
import {
  recordSent,
  releaseClaimAndThrow,
  releaseUnreachedQuota,
  settleProviderError,
  type FrozenContent,
  type QueueResult,
  type UnreachedTally,
} from "./send-campaign";
import {
  GMAIL_CHUNK_SIZE,
  gmailDeduplicationId,
  nextGmailChunk,
  pendingIdsInOrder,
  type RecipientState,
} from "./send-policy";

/**
 * Gmail's own send path — deliberately separate functions from
 * send-campaign.ts rather than a branch inside it. The two differ in kind,
 * not just configuration: a Gmail account that can't send has to halt the
 * whole run, where SES's per-recipient catch-and-continue would instead
 * mismark dozens of people "failed" for what is really one problem.
 *
 * Every Gmail error goes through classifyGmailError (./gmail-errors.ts):
 *   - reauth, scope, account: the account can't send. The row goes back to
 *     pending, the mailbox is marked "error", and the run halts. The
 *     campaign is held for "reconnect" until its owner reconnects and
 *     presses Resume.
 *   - rate_limit: Gmail's sending limit. The row goes back to pending, the
 *     mailbox is paused until Gmail's retry time, and the same chunk is
 *     queued again for then. The campaign is held for "quota" meanwhile.
 *   - transient: QStash retries the chunk (RetryableSendError).
 *   - recipient: that one row fails with Gmail's reason; the run goes on.
 */

// Gmail's real constraint is roughly 1 message/second per account — a short
// gap between sends, not a batch size, since (unlike SES) there's no
// multi-message fan-out for a Gmail campaign at all; see publishGmailRun.
const SEND_GAP_MS = 1100;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Why a run stopped early. Everything not yet sent is still "pending". */
export type GmailHalt =
  /** The account can't send until it is reconnected. */
  | { kind: "reconnect"; message: string }
  /** Gmail's sending limit: try again at `until` (epoch ms). */
  | { kind: "quota"; until: number };

export type GmailBatchResult = {
  sent: number;
  failed: number;
  unrecorded: number;
  halt: GmailHalt | null;
};

export async function sendGmailCampaignBatch(
  content: FrozenContent,
  recipientIds: string[],
  userId: string,
  organizationId: string,
  mailboxId: string,
  campaignId?: string,
): Promise<GmailBatchResult> {
  const tally: UnreachedTally = { unreached: 0 };
  try {
    return await sendGmailRows(
      content,
      recipientIds,
      userId,
      organizationId,
      mailboxId,
      campaignId,
      tally,
    );
  } finally {
    // Both ceilings were reserved for these rows; give both back.
    await releaseUnreachedQuota(tally, async (count) => {
      await releaseMailboxQuota(mailboxId, count);
      await releaseSendQuota(organizationId, count);
    });
  }
}

/** The account can't send: say why on the mailbox, and halt for reconnect. */
async function haltForReconnect(
  mailboxId: string,
  verdict: GmailErrorVerdict,
  alreadyMarked: boolean,
): Promise<GmailHalt> {
  const message = mailboxErrorMessage(verdict);
  // getValidAccessToken marks the mailbox itself for a dead refresh token.
  if (!alreadyMarked) await markMailboxError(mailboxId, message);
  return { kind: "reconnect", message };
}

async function sendGmailRows(
  content: FrozenContent,
  recipientIds: string[],
  userId: string,
  organizationId: string,
  mailboxId: string,
  campaignId: string | undefined,
  tally: UnreachedTally,
): Promise<GmailBatchResult> {
  let sent = 0;
  let failed = 0;
  let unrecorded = 0;
  const base = appBaseUrl();
  const done = (halt: GmailHalt | null): GmailBatchResult => ({ sent, failed, unrecorded, halt });

  const mailbox = await getMailbox(mailboxId);
  if (!mailbox || mailbox.status !== "active") {
    // Disconnected, or another run already found it broken. Leave every row
    // pending so a Resume after reconnecting picks up from here.
    return done({
      kind: "reconnect",
      message:
        mailbox?.lastError ||
        "The Gmail account for this campaign was disconnected. Reconnect it to keep sending.",
    });
  }
  if (mailbox.pausedUntil && mailbox.pausedUntil.getTime() > Date.now()) {
    // This account hit Gmail's limit, maybe on another campaign. Wait it out.
    return done({ kind: "quota", until: mailbox.pausedUntil.getTime() });
  }
  if (campaignId) await clearCampaignHold(campaignId, "quota");

  // One token for the chunk: a chunk takes well under the hour it lives.
  let accessToken: string | null = null;

  for (const id of recipientIds) {
    // Claimed one at a time, right before its own send — see
    // sendCampaignBatch. Matters more here: a Gmail run is long, and a
    // claim taken up front for all of it would strand every unsent row if
    // the function were killed.
    const row = await claimCampaignRecipient(id);
    if (!row) continue;

    let suppressed: boolean;
    try {
      suppressed = await isSuppressedForOrganization(organizationId, row.email);
    } catch (err) {
      return releaseClaimAndThrow(row.id, err);
    }
    if (suppressed) {
      if (await finishCampaignRecipient(row.id, "failed", "suppressed")) tally.unreached++;
      failed++;
      continue;
    }

    const personalized = personalizeUnsubscribe(
      content,
      unsubscribePageUrl(base, organizationId, userId, row.email),
    );
    const message = {
      to: row.email,
      subject: content.subject,
      html: personalized.html,
      text: personalized.text,
      fromName: content.fromName,
      fromEmail: mailbox.email,
      replyTo: content.replyTo,
      listUnsubscribeUrl: unsubscribeOneClickUrl(base, organizationId, userId, row.email),
    };

    try {
      accessToken ??= await getValidAccessToken(mailbox);
      try {
        await sendGmailMessage(accessToken, message);
      } catch (err) {
        // A 401 with an in-date token: access was revoked or the password
        // changed. Refresh once. If the refresh token is dead too, that
        // throws MailboxReauthRequiredError, handled below.
        if (classifyGmailError(err, Date.now()).kind !== "reauth") throw err;
        accessToken = await getValidAccessToken(mailbox, { forceRefresh: true });
        await sendGmailMessage(accessToken, message);
      }
    } catch (err) {
      const refreshDied = err instanceof MailboxReauthRequiredError;
      const verdict: GmailErrorVerdict = refreshDied
        ? { kind: "reauth", reason: err.message }
        : classifyGmailError(err, Date.now());

      switch (verdict.kind) {
        case "reauth":
        case "scope":
        case "account":
          // Not this recipient's fault: put the row back and stop.
          await returnCampaignRecipientToPending(row.id);
          return done(await haltForReconnect(mailbox.id, verdict, refreshDied));
        case "rate_limit": {
          const until = verdict.retryAt ?? Date.now();
          await returnCampaignRecipientToPending(row.id);
          await pauseMailboxUntil(mailbox.id, new Date(until));
          return done({ kind: "quota", until });
        }
        case "transient":
          // Row back to pending, and QStash retries the chunk. Always throws.
          await settleProviderError(row.id, err, { sent, failed, unrecorded }, { retryable: true });
          throw err;
        case "recipient":
          if (await finishCampaignRecipient(row.id, "failed", verdict.reason)) tally.unreached++;
          failed++;
          await sleep(SEND_GAP_MS);
          continue;
      }
    }

    if (await recordSent(row.id)) sent++;
    else unrecorded++;
    await sleep(SEND_GAP_MS);
  }

  return done(null);
}

/**
 * One QStash message of a Gmail run: the run's full id list, where this
 * message starts in it, and the dispatch round it belongs to. Messages
 * queued before chunking existed carry neither offset nor dispatchKey, and
 * are read as offset 0 of a "legacy" round.
 */
export type GmailRunPayload = {
  content: FrozenContent;
  userId: string;
  organizationId: string;
  mailboxId: string;
  campaignId?: string;
  campaignRecipientIds: string[];
  offset?: number;
  dispatchKey?: string;
};

type QueuedGmailPayload = GmailRunPayload & { campaignId: string; offset: number; dispatchKey: string };

function publishGmailMessage(payload: QueuedGmailPayload, notBeforeMs?: number) {
  const base = gmailDeduplicationId(payload.campaignId, payload.dispatchKey, payload.offset);
  return publishQstashJSON({
    url: `${appBaseUrl()}/api/send/gmail-campaign-worker`,
    // A chunk re-queued after a Gmail pause starts where it did before, so
    // its id needs the pause time too, or QStash would drop it as a copy.
    deduplicationId: notBeforeMs ? `${base}-p${Math.floor(notBeforeMs / 1000)}` : base,
    ...(notBeforeMs ? { notBefore: qstashNotBefore(notBeforeMs) } : {}),
    body: payload,
  });
}

/**
 * Queue a Gmail campaign's pending rows as a run: one QStash message for
 * the first chunk, which queues the next when it is done. No parallel
 * fan-out: Gmail's real constraint is roughly 1/sec on one account, and
 * QStash gives no guarantee against two fanned-out messages for the same
 * mailbox running concurrently, which would defeat the serial pacing.
 */
export async function publishGmailRun(input: {
  content: FrozenContent;
  userId: string;
  organizationId: string;
  mailboxId: string;
  campaignId: string;
  dispatchKey: string;
  recipients: RecipientState[];
}): Promise<QueueResult> {
  const ids = pendingIdsInOrder(input.recipients);
  if (ids.length === 0) return { queued: 0, total: 0 };

  try {
    await publishGmailMessage({
      content: input.content,
      userId: input.userId,
      organizationId: input.organizationId,
      mailboxId: input.mailboxId,
      campaignId: input.campaignId,
      campaignRecipientIds: ids,
      offset: 0,
      dispatchKey: input.dispatchKey,
    });
    return { queued: 1, total: 1 };
  } catch (err) {
    console.error(`publishGmailRun: campaign ${input.campaignId}`, err);
    return { queued: 0, total: 1 };
  }
}

/**
 * Send one chunk of a Gmail run, then queue the next chunk.
 *
 * A whole run used to be one invocation: up to 450 recipients at 1.1s or
 * more each, against a function limit of 60s, so long runs were killed
 * partway through. GMAIL_CHUNK_SIZE keeps every invocation well inside it.
 *
 * The next chunk is queued after this one finishes, never before, so the
 * run stays serial. Its deduplication id depends only on where it starts,
 * so a retried chunk queues the same next message and QStash drops the
 * copy.
 *
 * A halted chunk queues no next chunk. For "reconnect" the campaign is held
 * until Resume starts a new run. For "quota" the same chunk is queued again
 * for when Gmail allows sending; it re-claims only rows still pending.
 */
export async function sendGmailChunk(payload: GmailRunPayload) {
  const ids = payload.campaignRecipientIds ?? [];
  const offset = payload.offset ?? 0;
  const dispatchKey = payload.dispatchKey ?? "legacy";
  const { chunk, nextOffset } = nextGmailChunk(ids, offset, GMAIL_CHUNK_SIZE);

  const result = await sendGmailCampaignBatch(
    payload.content,
    chunk,
    payload.userId,
    payload.organizationId,
    payload.mailboxId,
    payload.campaignId,
  );

  const campaignId = payload.campaignId;
  let continued = false;
  if (campaignId && result.halt?.kind === "reconnect") {
    // Awaited: a serverless function can freeze the moment it returns. The
    // call swallows its own errors.
    if (await holdCampaign(campaignId, "reconnect", null)) {
      await notifyCampaignPaused(campaignId, result.halt.message);
    }
  } else if (campaignId && result.halt?.kind === "quota") {
    await holdCampaign(campaignId, "quota", new Date(result.halt.until));
    await publishGmailMessage({ ...payload, campaignId, offset, dispatchKey }, result.halt.until);
    continued = true;
  } else if (campaignId && !result.halt && nextOffset !== null) {
    await publishGmailMessage({ ...payload, campaignId, offset: nextOffset, dispatchKey });
    continued = true;
  }

  return { ...result, chunk, continued };
}
