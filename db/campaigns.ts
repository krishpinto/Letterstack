import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "./client";
import { campaigns, organizationMembers } from "./schema";
import { toStoredDocument, type EmailDocument } from "@/lib/email/document";

export async function createCampaign(
  userId: string,
  organizationId: string,
  input: {
    name: string;
    subject: string;
    fromName: string;
    fromEmail: string;
    html: string;
    text: string;
    document?: EmailDocument;
    replyTo?: string | null;
    senderType?: string;
    mailboxId?: string | null;
  },
) {
  const [row] = await db
    .insert(campaigns)
    .values({
      organizationId,
      userId,
      name: input.name,
      subject: input.subject,
      fromName: input.fromName,
      fromEmail: input.fromEmail,
      // Written in its stored shape: v1 unless it uses sections.
      document: input.document ? toStoredDocument(input.document) : undefined,
      htmlSnapshot: input.html,
      textSnapshot: input.text,
      status: "draft",
      replyTo: input.replyTo ?? null,
      senderType: input.senderType ?? "shared",
      mailboxId: input.mailboxId ?? null,
    })
    .returning();

  return row;
}

export async function updateCampaignDraft(
  id: string,
  userId: string,
  input: {
    name?: string;
    subject?: string;
    fromName?: string;
    fromEmail?: string;
    html: string;
    text: string;
    document: EmailDocument;
    replyTo?: string | null;
    senderType?: string;
    mailboxId?: string | null;
  },
) {
  const campaign = await getCampaignForUser(id, userId);
  if (!campaign) return null;

  const [row] = await db
    .update(campaigns)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.subject !== undefined ? { subject: input.subject } : {}),
      ...(input.fromName !== undefined ? { fromName: input.fromName } : {}),
      ...(input.fromEmail ? { fromEmail: input.fromEmail } : {}),
      ...(input.replyTo !== undefined ? { replyTo: input.replyTo } : {}),
      ...(input.senderType !== undefined ? { senderType: input.senderType } : {}),
      ...(input.mailboxId !== undefined ? { mailboxId: input.mailboxId } : {}),
      document: toStoredDocument(input.document),
      htmlSnapshot: input.html,
      textSnapshot: input.text,
    })
    .where(
      and(
        eq(campaigns.id, id),
        eq(campaigns.organizationId, campaign.organizationId),
        // Scheduled campaigns stay editable — the send reads the snapshot at
        // fire time, so edits before then are exactly what the user expects.
        sql`${campaigns.status} in ('draft', 'scheduled')`,
      ),
    )
    .returning();

  return row ?? null;
}

export async function listCampaignsForOrganization(organizationId: string) {
  return db
    .select({
      id: campaigns.id,
      name: campaigns.name,
      subject: campaigns.subject,
      fromName: campaigns.fromName,
      fromEmail: campaigns.fromEmail,
      status: campaigns.status,
      createdAt: campaigns.createdAt,
      scheduledAt: campaigns.scheduledAt,
      sentAt: campaigns.sentAt,
      // Hand-qualified: drizzle renders interpolated columns unqualified here,
      // so `${campaigns.id}` becomes bare "id" and correlates against the
      // INNER table (always 0 matches). Qualify the outer reference by hand.
      audienceCount: sql<number>`(
        select count(*)::int from campaign_recipients cr
        where cr.campaign_id = campaigns.id
      )`,
      sentCount: sql<number>`(
        select count(*)::int from campaign_recipients cr
        where cr.campaign_id = campaigns.id
          and cr.status = 'sent'
      )`,
    })
    .from(campaigns)
    .where(eq(campaigns.organizationId, organizationId))
    .orderBy(desc(campaigns.createdAt));
}

export async function getCampaign(id: string) {
  const [row] = await db.select().from(campaigns).where(eq(campaigns.id, id)).limit(1);
  return row ?? null;
}

export async function getCampaignForUser(id: string, userId: string) {
  const [row] = await db
    .select({ campaign: campaigns })
    .from(campaigns)
    .innerJoin(
      organizationMembers,
      eq(campaigns.organizationId, organizationMembers.organizationId),
    )
    .where(
      and(
        eq(campaigns.id, id),
        eq(organizationMembers.userId, userId),
      ),
    )
    .limit(1);

  return row?.campaign ?? null;
}

export async function deleteCampaign(id: string, userId: string): Promise<boolean> {
  const campaign = await getCampaignForUser(id, userId);
  if (!campaign) return false;

  const rows = await db
    .delete(campaigns)
    .where(and(eq(campaigns.id, id), eq(campaigns.organizationId, campaign.organizationId)))
    .returning({ id: campaigns.id });

  return rows.length > 0;
}

export async function markCampaignScheduled(id: string, scheduledAt: Date) {
  const [row] = await db
    .update(campaigns)
    .set({ status: "scheduled", scheduledAt })
    .where(
      and(
        eq(campaigns.id, id),
        sql`${campaigns.status} in ('draft', 'scheduled')`,
      ),
    )
    .returning();

  return row ?? null;
}

export async function cancelCampaignSchedule(id: string) {
  const [row] = await db
    .update(campaigns)
    .set({ status: "draft", scheduledAt: null })
    .where(and(eq(campaigns.id, id), eq(campaigns.status, "scheduled")))
    .returning();

  return row ?? null;
}

/**
 * Claim the right to send this campaign: move it to "sending" only if it is
 * still in one of `from`. Returns the new dispatch round's key (see
 * claimDispatchRound) to the call that made the move, null to everyone else.
 *
 * This guarded UPDATE is the only thing that decides who sends. Two "Send
 * now" clicks a second apart, or "Send now" racing the scheduled dispatch,
 * both read "draft" or "scheduled"; Postgres serialises the two UPDATEs on
 * the row lock and re-checks the WHERE for the second, so exactly one of them
 * gets a row back. The loser must not publish anything.
 */
export async function claimCampaignForSending(
  id: string,
  from: readonly string[],
): Promise<Date | null> {
  const [row] = await db
    .update(campaigns)
    .set({
      status: "sending",
      sentAt: new Date(),
      lastDispatchedAt: sql`now()`,
      failureReason: null,
      holdReason: null,
      holdUntil: null,
    })
    .where(and(eq(campaigns.id, id), inArray(campaigns.status, [...from])))
    .returning({ dispatchedAt: campaigns.lastDispatchedAt });
  return row?.dispatchedAt ?? null;
}

/**
 * Start a new dispatch round for a campaign that is already sending — the
 * server side of "Resume". Returns the round's key, or null when the
 * campaign is not sending or the last round started less than `cooldownMs`
 * ago.
 *
 * One guarded UPDATE, so two Resume clicks racing each other cannot both
 * start a round. The timestamps are the database's own now() on both sides
 * of the comparison, so app-server clock skew cannot open the window early.
 */
export async function claimDispatchRound(id: string, cooldownMs: number): Promise<Date | null> {
  const seconds = Math.max(1, Math.floor(cooldownMs / 1000));
  const [row] = await db
    .update(campaigns)
    // A new round replaces whatever paused the last one.
    .set({ lastDispatchedAt: sql`now()`, holdReason: null, holdUntil: null })
    .where(
      and(
        eq(campaigns.id, id),
        eq(campaigns.status, "sending"),
        sql`(${campaigns.lastDispatchedAt} is null or ${campaigns.lastDispatchedAt} < now() - interval '${sql.raw(String(seconds))} seconds')`,
      ),
    )
    .returning({ dispatchedAt: campaigns.lastDispatchedAt });
  return row?.dispatchedAt ?? null;
}

/**
 * Undo claimCampaignForSending when not a single batch could be queued, so
 * the campaign is back where it was and can be sent again. Guarded on
 * "sending" so it can never pull a campaign back out of "sent".
 */
export async function revertCampaignClaim(id: string, to: string): Promise<void> {
  await db
    .update(campaigns)
    .set({ status: to, sentAt: null, lastDispatchedAt: null })
    .where(and(eq(campaigns.id, id), eq(campaigns.status, "sending")));
}

/**
 * Mark a campaign fully sent.
 *
 * Returns whether THIS call performed the transition. The guard on
 * status = 'sending' already made the write idempotent, but callers could not
 * tell the difference between "I finished it" and "it was already finished",
 * and anything that should happen exactly once at completion needs that
 * distinction: QStash delivers at least once and several workers can see the
 * last recipient drain at the same moment. See notifyCampaignFinished.
 */
export async function markCampaignSent(id: string): Promise<boolean> {
  const rows = await db
    .update(campaigns)
    .set({ status: "sent" })
    .where(and(eq(campaigns.id, id), eq(campaigns.status, "sending")))
    .returning({ id: campaigns.id });
  return rows.length > 0;
}

/**
 * Mark a campaign failed, with a reason its owner can act on, if it is still
 * in one of `from`. Returns whether THIS call made the move, so the failure
 * notification goes out once even when QStash delivers twice.
 */
export async function markCampaignFailed(
  id: string,
  reason: string,
  from: readonly string[],
): Promise<boolean> {
  const rows = await db
    .update(campaigns)
    .set({ status: "failed", failureReason: reason })
    .where(and(eq(campaigns.id, id), inArray(campaigns.status, [...from])))
    .returning({ id: campaigns.id });
  return rows.length > 0;
}

/**
 * reconnect: the Gmail account lost access. quota: Gmail's own sending
 * limit. daily_cap: our daily cap for the account; the campaign is bigger
 * than one day's allowance and carries on in the next window.
 */
export type CampaignHoldReason = "reconnect" | "quota" | "daily_cap";

/**
 * Pause a sending campaign with a reason its owner can see. Returns whether
 * this call moved it into this reason, so a notification for it goes out
 * once even when QStash delivers twice. A repeat with the same reason only
 * moves holdUntil.
 */
export async function holdCampaign(
  id: string,
  reason: CampaignHoldReason,
  until: Date | null,
): Promise<boolean> {
  const rows = await db
    .update(campaigns)
    .set({ holdReason: reason, holdUntil: until })
    .where(
      and(
        eq(campaigns.id, id),
        eq(campaigns.status, "sending"),
        sql`${campaigns.holdReason} is distinct from ${reason}`,
      ),
    )
    .returning({ id: campaigns.id });
  if (rows.length > 0) return true;
  await db
    .update(campaigns)
    .set({ holdUntil: until })
    .where(and(eq(campaigns.id, id), eq(campaigns.holdReason, reason)));
  return false;
}

/** Lift a hold once sending picks up again. Only those reasons are cleared. */
export async function clearCampaignHold(
  id: string,
  reasons: CampaignHoldReason | CampaignHoldReason[],
): Promise<void> {
  const list = Array.isArray(reasons) ? reasons : [reasons];
  await db
    .update(campaigns)
    .set({ holdReason: null, holdUntil: null })
    .where(and(eq(campaigns.id, id), inArray(campaigns.holdReason, list)));
}

/**
 * Claim the right to send this campaign's one deliverability alert.
 *
 * The alert fires from the SES webhook, which is invoked once per bounce and
 * has no idea whether a sibling invocation is doing the same thing right now.
 * Stamping the campaign inside the same statement that checks the stamp makes
 * the claim atomic, so exactly one caller gets a row back and everyone else
 * gets null.
 *
 * Returns the campaign facts the alert needs, so the winner does not need a
 * second read.
 */
export async function claimDeliverabilityAlert(id: string) {
  const [row] = await db
    .update(campaigns)
    .set({ deliverabilityAlertSentAt: new Date() })
    .where(
      and(eq(campaigns.id, id), isNull(campaigns.deliverabilityAlertSentAt)),
    )
    .returning({
      name: campaigns.name,
      subject: campaigns.subject,
      organizationId: campaigns.organizationId,
    });
  return row ?? null;
}