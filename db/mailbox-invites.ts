import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "./client";
import { mailboxInvites, organizations, users } from "./schema";
import { hashInviteToken, INVITE_TTL_MS, newInviteToken } from "@/lib/send/gmail-invite";

export type MailboxInvite = typeof mailboxInvites.$inferSelect;

/**
 * Make a "Connect your Gmail" link. Returns the token once, for the link;
 * only its hash is stored.
 */
export async function createMailboxInvite(input: {
  organizationId: string;
  createdBy: string;
  label: string | null;
}) {
  const token = newInviteToken();
  const [invite] = await db
    .insert(mailboxInvites)
    .values({
      organizationId: input.organizationId,
      createdBy: input.createdBy,
      label: input.label,
      tokenHash: hashInviteToken(token),
      expiresAt: new Date(Date.now() + INVITE_TTL_MS),
    })
    .returning();
  return { invite, token };
}

/** A workspace's links, newest first, with nothing secret in them. */
export async function listMailboxInvites(organizationId: string, limit = 20) {
  return db
    .select({
      id: mailboxInvites.id,
      label: mailboxInvites.label,
      createdBy: mailboxInvites.createdBy,
      createdByName: users.name,
      expiresAt: mailboxInvites.expiresAt,
      usedAt: mailboxInvites.usedAt,
      revokedAt: mailboxInvites.revokedAt,
      mailboxId: mailboxInvites.mailboxId,
      createdAt: mailboxInvites.createdAt,
    })
    .from(mailboxInvites)
    .leftJoin(users, eq(users.id, mailboxInvites.createdBy))
    .where(eq(mailboxInvites.organizationId, organizationId))
    .orderBy(desc(mailboxInvites.createdAt))
    .limit(limit);
}

/**
 * The invite a link's token names, with what the client's page shows: the
 * workspace and who sent it. Null when no invite has that token.
 */
export async function getMailboxInviteByToken(token: string) {
  const [row] = await db
    .select({
      invite: mailboxInvites,
      organizationName: organizations.name,
      createdByName: users.name,
    })
    .from(mailboxInvites)
    .innerJoin(organizations, eq(organizations.id, mailboxInvites.organizationId))
    .leftJoin(users, eq(users.id, mailboxInvites.createdBy))
    .where(eq(mailboxInvites.tokenHash, hashInviteToken(token)))
    .limit(1);
  return row ?? null;
}

export async function getMailboxInvite(id: string) {
  const [row] = await db.select().from(mailboxInvites).where(eq(mailboxInvites.id, id)).limit(1);
  return row ?? null;
}

/** Cancel an unused link. Returns whether this call cancelled it. */
export async function revokeMailboxInvite(id: string, organizationId: string): Promise<boolean> {
  const rows = await db
    .update(mailboxInvites)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(mailboxInvites.id, id),
        eq(mailboxInvites.organizationId, organizationId),
        isNull(mailboxInvites.usedAt),
        isNull(mailboxInvites.revokedAt),
      ),
    )
    .returning({ id: mailboxInvites.id });
  return rows.length > 0;
}

/**
 * Spend the link: one guarded UPDATE, so two browsers finishing the flow at
 * once cannot both use it. Returns the invite if this call used it, or null
 * if it was already used, revoked or expired.
 */
export async function claimMailboxInvite(id: string) {
  const [row] = await db
    .update(mailboxInvites)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(mailboxInvites.id, id),
        isNull(mailboxInvites.usedAt),
        isNull(mailboxInvites.revokedAt),
        gt(mailboxInvites.expiresAt, sql`now()`),
      ),
    )
    .returning();
  return row ?? null;
}

/** Record which mailbox a used link connected. */
export async function setMailboxInviteMailbox(id: string, mailboxId: string) {
  await db.update(mailboxInvites).set({ mailboxId }).where(eq(mailboxInvites.id, id));
}
