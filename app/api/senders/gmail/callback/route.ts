import { NextResponse, type NextRequest } from "next/server";
import {
  exchangeGmailCode,
  revokeRefreshToken,
  verifyGmailState,
  type GmailTokenGrant,
} from "@/lib/send/gmail-auth";
import { GMAIL_NONCE_COOKIE, safeEqual, type GmailStateClaim } from "@/lib/send/gmail-state";
import { inviteStatus, inviteStatusMessage } from "@/lib/send/gmail-invite";
import { sendGmailMessage } from "@/lib/send/gmail";
import { upsertConnectedMailbox } from "@/db/connected-mailboxes";
import {
  claimMailboxInvite,
  getMailboxInvite,
  setMailboxInviteMailbox,
} from "@/db/mailbox-invites";
import { getMemberRole } from "@/db/organizations";
import { currentUserId } from "@/lib/auth-helpers";
import { appBaseUrl } from "@/lib/send/qstash";

export const runtime = "nodejs";

const DOMAINS_PAGE = "/dashboard/domains";
const INVITE_DONE_PAGE = "/connect-gmail/done";

function finish(url: URL) {
  const response = NextResponse.redirect(url);
  // One attempt per nonce, whatever the outcome.
  response.cookies.delete({ name: GMAIL_NONCE_COOKIE, path: "/api/senders/gmail/callback" });
  return response;
}

function redirectWithStatus(status: "connected" | "error", message?: string) {
  const url = new URL(DOMAINS_PAGE, appBaseUrl());
  url.searchParams.set("gmail", status);
  if (message) url.searchParams.set("gmail_error", message);
  return finish(url);
}

/**
 * Whether a state that failed verification was an invite flow, only to pick
 * which page shows the error. Nothing else trusts it.
 */
function looksLikeInviteState(state: string | null): boolean {
  try {
    const payload = JSON.parse(Buffer.from((state ?? "").split(".")[0], "base64url").toString("utf8"));
    return typeof payload?.i === "string";
  } catch {
    return false;
  }
}

/** The invite flow ends on its own public page: the client has no dashboard. */
function redirectInvite(status: "connected" | "error", message?: string) {
  const url = new URL(INVITE_DONE_PAGE, appBaseUrl());
  url.searchParams.set("status", status);
  if (message) url.searchParams.set("message", message);
  return finish(url);
}

/**
 * Prove the grant actually works, not just that Google issued tokens: a
 * real Gmail API call either succeeds or throws. Sent to the connected
 * address itself, so its owner sees proof without spending it on anyone.
 */
async function sendConfirmation(grant: GmailTokenGrant) {
  await sendGmailMessage(grant.accessToken, {
    to: grant.email,
    subject: "LetterStack is connected to your Gmail",
    fromName: "LetterStack",
    fromEmail: grant.email,
    html: "<p>This confirms LetterStack can send campaigns through this Gmail account. You're all set.</p>",
    text: "This confirms LetterStack can send campaigns through this Gmail account. You're all set.",
  });
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const googleError = url.searchParams.get("error");

  // Read before anything else, so an error lands on the right page.
  const claim = state ? verifyGmailState(state) : null;
  const fail = claim?.inviteId || looksLikeInviteState(state) ? redirectInvite : redirectWithStatus;

  if (googleError) {
    // The person declined consent, or Google refused for its own reason —
    // not a bug, just not a connection.
    return fail("error", "Google sign-in was cancelled.");
  }
  if (!code || !state) {
    return fail("error", "Missing authorization code.");
  }

  // All of these run before the code is exchanged, so a request that fails
  // them never touches Google or a mailbox. See lib/send/gmail-state.ts.
  if (!claim) {
    return fail("error", "This took too long or the link was changed. Start again from the page you came from.");
  }

  // Only the browser that started the flow has this cookie.
  const cookieNonce = request.cookies.get(GMAIL_NONCE_COOKIE)?.value ?? "";
  if (!cookieNonce || !safeEqual(cookieNonce, claim.nonce)) {
    return fail(
      "error",
      "This connection was started in a different browser — try connecting again.",
    );
  }

  if (claim.inviteId !== undefined) return finishInvite(claim, code);

  // The person finishing the flow must be the one who started it, and must
  // still belong to the workspace the mailbox will be attached to.
  const userId = await currentUserId();
  if (!userId || userId !== claim.userId) {
    return redirectWithStatus(
      "error",
      "You're signed in as a different account than the one that started this connection.",
    );
  }
  if (!(await getMemberRole(claim.userId, claim.organizationId))) {
    return redirectWithStatus("error", "You're no longer a member of that workspace.");
  }

  try {
    const grant = await exchangeGmailCode(code);
    await sendConfirmation(grant);
    await upsertConnectedMailbox({
      organizationId: claim.organizationId,
      userId: claim.userId,
      email: grant.email,
      displayName: grant.displayName,
      refreshToken: grant.refreshToken,
      accessToken: grant.accessToken,
      accessTokenExpiresAt: grant.accessTokenExpiresAt,
      scope: grant.scope,
    });
    return redirectWithStatus("connected");
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not connect this Gmail account.";
    return redirectWithStatus("error", message);
  }
}

/**
 * A client finishing an invite link. There is no session to check: the
 * signed state, the nonce cookie and the invite itself are what prove this
 * is the flow the link started. The mailbox goes to the link's workspace,
 * owned by the member who made the link.
 */
async function finishInvite(claim: GmailStateClaim & { inviteId: string }, code: string) {
  const invite = await getMailboxInvite(claim.inviteId);
  if (!invite || invite.organizationId !== claim.organizationId) {
    return redirectInvite("error", "This link isn't valid. Ask the person who sent it for a new one.");
  }
  const status = inviteStatus(invite, Date.now());
  if (status !== "active") return redirectInvite("error", inviteStatusMessage(status));
  if (!(await getMemberRole(invite.createdBy, invite.organizationId))) {
    return redirectInvite(
      "error",
      "The person who sent this link is no longer in that workspace, so it can't be used.",
    );
  }

  let grant: GmailTokenGrant;
  try {
    grant = await exchangeGmailCode(code);
    await sendConfirmation(grant);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not connect this Gmail account.";
    return redirectInvite("error", message);
  }

  // Spent only now, once the grant is known to work, so a cancelled or
  // failed attempt leaves the link usable. If another browser spent it
  // first, this grant is not kept.
  if (!(await claimMailboxInvite(invite.id))) {
    await revokeRefreshToken(grant.refreshToken);
    return redirectInvite("error", inviteStatusMessage("used"));
  }

  try {
    const mailbox = await upsertConnectedMailbox({
      organizationId: invite.organizationId,
      userId: invite.createdBy,
      email: grant.email,
      displayName: grant.displayName,
      refreshToken: grant.refreshToken,
      accessToken: grant.accessToken,
      accessTokenExpiresAt: grant.accessTokenExpiresAt,
      scope: grant.scope,
      connectedVia: "invite",
    });
    await setMailboxInviteMailbox(invite.id, mailbox.id);
    return redirectInvite("connected");
  } catch (err) {
    console.error(`gmail callback: invite ${invite.id} could not be stored`, err);
    return redirectInvite("error", "Your Gmail was approved but couldn't be saved. Ask for a new link and try again.");
  }
}
