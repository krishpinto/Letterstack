// A workspace's address on the shared sending domain: reading it for the send
// path, and claiming or changing it. Rules live in lib/send/shared-sender.ts.

import { and, eq, inArray, ne, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { db } from "./client";
import { listVerifiedSendingDomains } from "./sending-domains";
import { automations, campaigns, organizationMembers, organizations, users } from "./schema";
import { retargetFlowSender } from "@/lib/automations/senders";
import type { AutomationFlow } from "@/lib/automations/flow";
import {
  effectiveSharedAddress,
  isSharedDomainAddress,
  nextChangeAllowedAt,
  resolveReplyTo,
  sharedAddressFor,
} from "@/lib/send/shared-sender";

export type SharedSender = {
  organizationName: string;
  /** The claimed local part, or null while the workspace uses the shared default. */
  localPart: string | null;
  /** The workspace's own address when claimed, else null. */
  ownAddress: string | null;
  /** What a "shared" send goes out as: ownAddress, else MAIL_FROM. */
  address: string;
  changedAt: Date | null;
  pausedAt: Date | null;
  defaultFromName: string | null;
  defaultReplyTo: string | null;
};

export async function getSharedSender(organizationId: string): Promise<SharedSender | null> {
  const [row] = await db
    .select({
      name: organizations.name,
      localPart: organizations.sharedLocalPart,
      changedAt: organizations.sharedLocalPartChangedAt,
      pausedAt: organizations.sharedSenderPausedAt,
      defaultFromName: organizations.defaultFromName,
      defaultReplyTo: organizations.defaultReplyTo,
    })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  if (!row) return null;
  return {
    organizationName: row.name,
    localPart: row.localPart,
    ownAddress: row.localPart ? sharedAddressFor(row.localPart) : null,
    address: effectiveSharedAddress(row.localPart),
    changedAt: row.changedAt,
    pausedAt: row.pausedAt,
    defaultFromName: row.defaultFromName,
    defaultReplyTo: row.defaultReplyTo,
  };
}

/**
 * Everything the From check needs for one workspace: its verified domains and
 * its own shared-domain address. One helper so the campaign routes, the
 * dispatch and the automation runner cannot disagree about what is allowed.
 */
export async function getSenderPolicy(organizationId: string) {
  const [verifiedDomains, shared] = await Promise.all([
    listVerifiedSendingDomains(organizationId),
    getSharedSender(organizationId),
  ]);
  return {
    verifiedDomains,
    sharedAddress: shared?.ownAddress ?? null,
    sharedPaused: Boolean(shared?.pausedAt),
    shared,
  };
}

/**
 * The owner's account email: where replies to shared-domain mail go by
 * default, and who SHARED_RESERVED_ADDRESS_OWNERS is matched against.
 */
export async function getOwnerEmail(organizationId: string): Promise<string | null> {
  const [row] = await db
    .select({ email: users.email })
    .from(organizationMembers)
    .innerJoin(users, eq(organizationMembers.userId, users.id))
    .where(
      and(
        eq(organizationMembers.organizationId, organizationId),
        eq(organizationMembers.role, "owner"),
      ),
    )
    .limit(1);
  return row?.email ?? null;
}

/**
 * The Reply-To for one send (see resolveReplyTo). Looks the owner up only
 * when nothing else applies, so sends with a Reply-To, and sends from a
 * shared inbox address (hello@), cost no extra query.
 */
export async function replyToForSend(
  organizationId: string,
  fromEmail: string,
  replyTo: string | null | undefined,
  defaultReplyTo: string | null | undefined,
): Promise<string | undefined> {
  const known = resolveReplyTo({ fromEmail, replyTo, defaultReplyTo });
  if (known || !isSharedDomainAddress(fromEmail)) return known;
  return resolveReplyTo({ fromEmail, ownerEmail: await getOwnerEmail(organizationId) });
}

/** Whether another workspace already holds `localPart`. */
export async function isLocalPartTaken(localPart: string, organizationId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(and(eq(organizations.sharedLocalPart, localPart), ne(organizations.id, organizationId)))
    .limit(1);
  return Boolean(row);
}

export type ClaimResult =
  | { ok: true; sender: SharedSender; moved: { campaigns: number; automations: number } }
  | { ok: false; reason: "taken" }
  | { ok: false; reason: "cooldown"; until: Date }
  | { ok: false; reason: "missing" };

function isUniqueViolation(err: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = err;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const e = current as { code?: unknown; message?: unknown; cause?: unknown };
    if (e.code === "23505") return true;
    if (typeof e.message === "string" && e.message.includes("organizations_shared_local_part_key")) {
      return true;
    }
    current = e.cause;
  }
  return false;
}

/**
 * Claim or change the workspace's local part.
 *
 * In the same transaction, draft and scheduled campaigns and automation steps
 * that send as the previous address move to the new one. Without that, a
 * draft written before the change would be refused at send time, because the
 * old address is no longer this workspace's. The first claim moves content
 * off the shared default (MAIL_FROM) the same way. Sent campaigns keep the
 * address they went out as.
 */
export async function claimSharedLocalPart(
  organizationId: string,
  localPart: string,
  now: Date = new Date(),
): Promise<ClaimResult> {
  const current = await getSharedSender(organizationId);
  if (!current) return { ok: false, reason: "missing" };
  if (current.localPart === localPart) {
    return { ok: true, sender: current, moved: { campaigns: 0, automations: 0 } };
  }

  if (current.localPart) {
    const until = nextChangeAllowedAt(current.changedAt);
    if (until && until > now) return { ok: false, reason: "cooldown", until };
  }
  if (await isLocalPartTaken(localPart, organizationId)) return { ok: false, reason: "taken" };

  const oldAddress = current.address.toLowerCase();
  const newAddress = sharedAddressFor(localPart);

  const movable = await db
    .select({ id: campaigns.id })
    .from(campaigns)
    .where(
      and(
        eq(campaigns.organizationId, organizationId),
        sql`lower(${campaigns.fromEmail}) = ${oldAddress}`,
        inArray(campaigns.status, ["draft", "scheduled"]),
      ),
    );

  const flows = await db
    .select({ id: automations.id, flow: automations.flow })
    .from(automations)
    .where(eq(automations.organizationId, organizationId));
  const retargeted = flows
    .map((row) => ({
      id: row.id,
      flow: retargetFlowSender(row.flow as AutomationFlow, oldAddress, newAddress),
    }))
    .filter((row): row is { id: string; flow: AutomationFlow } => row.flow !== null);

  const statements: BatchItem<"pg">[] = [
    db
      .update(organizations)
      .set({
        sharedLocalPart: localPart,
        // The first claim does not start the cooldown, so a typo in it can
        // be fixed straight away; every change after that does.
        sharedLocalPartChangedAt: current.localPart ? now : null,
      })
      .where(eq(organizations.id, organizationId)),
  ];
  if (movable.length > 0) {
    statements.push(
      db
        .update(campaigns)
        .set({
          fromEmail: newAddress,
          senderType: "shared",
          // The editor reads From off the document too; keep the copy equal.
          document: sql`case when ${campaigns.document} is null then null
            else jsonb_set(${campaigns.document}, '{fromEmail}', to_jsonb(${newAddress}::text)) end`,
        })
        .where(
          and(
            eq(campaigns.organizationId, organizationId),
            inArray(
              campaigns.id,
              movable.map((c) => c.id),
            ),
            inArray(campaigns.status, ["draft", "scheduled"]),
          ),
        ),
    );
  }
  for (const row of retargeted) {
    statements.push(
      db
        .update(automations)
        .set({ flow: row.flow, updatedAt: now })
        .where(and(eq(automations.id, row.id), eq(automations.organizationId, organizationId))),
    );
  }

  try {
    const [first, ...rest] = statements;
    await db.batch([first, ...rest]);
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, reason: "taken" };
    throw err;
  }

  const sender = await getSharedSender(organizationId);
  return {
    ok: true,
    sender: sender!,
    moved: { campaigns: movable.length, automations: retargeted.length },
  };
}

/**
 * Pause the shared sender of the workspace that sent `campaignId`, if that
 * campaign went out from the shared domain. A campaign from the workspace's
 * own domain or Gmail only hurts that domain or mailbox, so it pauses
 * nothing here. Returns whether a pause was newly set.
 */
export async function pauseSharedSenderForCampaign(campaignId: string): Promise<boolean> {
  const [row] = await db
    .select({
      organizationId: campaigns.organizationId,
      fromEmail: campaigns.fromEmail,
      senderType: campaigns.senderType,
    })
    .from(campaigns)
    .where(eq(campaigns.id, campaignId))
    .limit(1);
  if (!row || row.senderType === "mailbox" || !isSharedDomainAddress(row.fromEmail)) return false;
  return pauseSharedSender(row.organizationId);
}

/**
 * Stop the workspace sending from the shared domain. Idempotent: the first
 * pause's timestamp is kept. Returns whether this call did the pausing.
 */
export async function pauseSharedSender(organizationId: string): Promise<boolean> {
  const rows = await db
    .update(organizations)
    .set({ sharedSenderPausedAt: new Date() })
    .where(and(eq(organizations.id, organizationId), sql`${organizations.sharedSenderPausedAt} is null`))
    .returning({ id: organizations.id });
  return rows.length > 0;
}
