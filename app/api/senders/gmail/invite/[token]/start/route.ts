// Step one of the invite flow: the client pressed "Continue with Google" on
// /connect-gmail/[token]. Checks the link is still usable, then sends the
// browser to Google's consent screen with an invite state. No session: the
// client has no LetterStack account.

import { NextResponse } from "next/server";
import { getMailboxInviteByToken } from "@/db/mailbox-invites";
import { buildGmailConsentUrl } from "@/lib/send/gmail-auth";
import { inviteStatus, parseInviteToken } from "@/lib/send/gmail-invite";
import { GMAIL_NONCE_COOKIE, GMAIL_STATE_MAX_AGE_MS, newGmailNonce } from "@/lib/send/gmail-state";
import { appBaseUrl } from "@/lib/send/qstash";

export const runtime = "nodejs";

export async function GET(_request: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token: raw } = await ctx.params;
  const token = parseInviteToken(raw);
  const row = token ? await getMailboxInviteByToken(token) : null;

  if (!token || !row || inviteStatus(row.invite, Date.now()) !== "active") {
    // The page explains what is wrong with the link.
    return NextResponse.redirect(new URL(`/connect-gmail/${encodeURIComponent(raw)}`, appBaseUrl()));
  }

  // Same nonce cookie as the member flow: only the browser that opened the
  // link can finish it (see lib/send/gmail-state.ts).
  const nonce = newGmailNonce();
  const response = NextResponse.redirect(
    buildGmailConsentUrl({ inviteId: row.invite.id }, row.invite.organizationId, nonce),
  );
  response.cookies.set(GMAIL_NONCE_COOKIE, nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/senders/gmail/callback",
    maxAge: Math.floor(GMAIL_STATE_MAX_AGE_MS / 1000),
  });
  return response;
}
