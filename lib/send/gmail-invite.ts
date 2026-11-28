// "Connect your Gmail" invite links, kept free of database I/O so they can
// be tested directly. db/mailbox-invites.ts stores them.
//
// Only the owner of a Gmail account can approve Google's consent screen, so
// to send from a client's Gmail, a member sends the client a link. The link
// carries a random token; only its SHA-256 hash is stored, so a database
// leak does not leak working links. A link works once, for INVITE_TTL_MS,
// and not after it is revoked.

import crypto from "node:crypto";

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** 32 random bytes, base64url: what goes in the link. */
export function newInviteToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/** What is stored, and what a link's token is looked up by. */
export function hashInviteToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/** A token from a URL, or null when it can't be one of ours. */
export function parseInviteToken(raw: string | null | undefined): string | null {
  const token = (raw ?? "").trim();
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export function inviteUrl(baseUrl: string, token: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/connect-gmail/${token}`;
}

export type InviteStatus = "active" | "used" | "expired" | "revoked";

export function inviteStatus(
  invite: { usedAt: Date | null; revokedAt: Date | null; expiresAt: Date },
  nowMs: number,
): InviteStatus {
  if (invite.revokedAt) return "revoked";
  if (invite.usedAt) return "used";
  if (invite.expiresAt.getTime() <= nowMs) return "expired";
  return "active";
}

/** What the client sees when a link can't be used, in words for them. */
export function inviteStatusMessage(status: Exclude<InviteStatus, "active">): string {
  switch (status) {
    case "used":
      return "This link has already been used to connect a Gmail account. Ask the person who sent it for a new one if you need to connect again.";
    case "expired":
      return "This link has expired. Ask the person who sent it for a new one.";
    case "revoked":
      return "This link was cancelled by the person who sent it. Ask them for a new one.";
  }
}
