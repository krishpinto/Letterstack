// What a Gmail API error means for a campaign, kept free of I/O so it can be
// tested directly. lib/send/gmail-campaign.ts acts on the verdict.
//
// The point is to tell "this one recipient can't be sent to" apart from
// "this whole account can't send right now". v1 treated almost everything as
// the first, so a revoked token or Gmail's daily limit marked every remaining
// recipient "failed", one API call at a time.
//
// Errors come from googleapis (gaxios): `status` is the HTTP status, and
// `response.data.error` is Google's JSON error with `errors[].reason`. A
// failed token refresh is also a gaxios error, with `response.data.error`
// set to the OAuth error string ("invalid_grant").

import { classifySendError } from "./send-policy";

export type GmailErrorKind =
  /** The account's access is gone: revoked, expired, or the password changed. */
  | "reauth"
  /** The account was connected without permission to send. */
  | "scope"
  /** Gmail won't let this account send at all (suspended, or no Gmail). */
  | "account"
  /** Gmail's sending or rate limit. Nothing sends until retryAt. */
  | "rate_limit"
  /** A server or network blip. Retry the batch later. */
  | "transient"
  /** This one recipient was refused. Fail the row, carry on. */
  | "recipient";

export type GmailErrorVerdict = {
  kind: GmailErrorKind;
  /** Gmail's own words, for the campaign report and the mailbox status. */
  reason: string;
  /** For rate_limit: when Gmail says sending may resume, epoch ms. */
  retryAt?: number;
};

/** When Gmail gives no retry time for its daily sending limit. */
export const SENDING_LIMIT_PAUSE_MS = 60 * 60 * 1000;
/** When Gmail gives no retry time for a short burst limit. */
export const BURST_LIMIT_PAUSE_MS = 2 * 60 * 1000;

const RATE_LIMIT_REASONS = new Set([
  "rateLimitExceeded",
  "userRateLimitExceeded",
  "dailyLimitExceeded",
  "quotaExceeded",
]);
const SCOPE_REASONS = new Set(["insufficientPermissions", "ACCESS_TOKEN_SCOPE_INSUFFICIENT"]);
const AUTH_REASONS = new Set(["authError", "invalidCredentials", "invalid_grant"]);

type GoogleErrorBody = {
  error?:
    | string
    | {
        message?: string;
        status?: string;
        errors?: { reason?: string; message?: string }[];
        details?: { reason?: string }[];
      };
  error_description?: string;
};

function readError(err: unknown) {
  const e = (err ?? {}) as {
    status?: unknown;
    message?: unknown;
    response?: { status?: unknown; data?: unknown };
  };
  const status = [e.status, e.response?.status].find(
    (v): v is number => typeof v === "number",
  );
  const body = (e.response?.data ?? {}) as GoogleErrorBody;
  const reasons = new Set<string>();
  let googleStatus = "";
  let oauthError = "";
  let message = typeof e.message === "string" ? e.message : "";

  if (typeof body.error === "string") {
    oauthError = body.error;
    reasons.add(body.error);
    message = body.error_description ? `${body.error}: ${body.error_description}` : message || body.error;
  } else if (body.error) {
    for (const item of body.error.errors ?? []) if (item.reason) reasons.add(item.reason);
    for (const item of body.error.details ?? []) if (item.reason) reasons.add(item.reason);
    googleStatus = body.error.status ?? "";
    if (body.error.message) message = body.error.message;
  }
  return { status, reasons, googleStatus, oauthError, message: message || "Unknown Gmail error" };
}

/** "Retry after 2026-11-29T12:34:56.789Z" in a Gmail rate-limit message. */
export function parseRetryAfter(message: string): number | null {
  const match = /retry after (\d{4}-\d{2}-\d{2}T[\d:.]+Z)/i.exec(message);
  if (!match) return null;
  const at = Date.parse(match[1]);
  return Number.isNaN(at) ? null : at;
}

export function classifyGmailError(err: unknown, nowMs: number): GmailErrorVerdict {
  const { status, reasons, googleStatus, oauthError, message } = readError(err);
  const has = (set: Set<string>) => [...reasons].some((r) => set.has(r));
  const lower = message.toLowerCase();

  if (status === 401 || has(AUTH_REASONS) || lower.includes("invalid_grant")) {
    return { kind: "reauth", reason: message };
  }

  // Any other OAuth error (invalid_client, unauthorized_client) is our own
  // configuration, not this recipient and not the account: retry later, and
  // never fail a recipient for it.
  if (oauthError) return { kind: "transient", reason: message };

  if (has(SCOPE_REASONS) || /insufficient (authentication )?scopes|insufficient permission/.test(lower)) {
    return { kind: "scope", reason: message };
  }

  if (status === 429 || has(RATE_LIMIT_REASONS) || lower.includes("rate limit exceeded")) {
    const sendingLimit = lower.includes("mail sending") || lower.includes("sending limit");
    const fallback = sendingLimit ? SENDING_LIMIT_PAUSE_MS : BURST_LIMIT_PAUSE_MS;
    const retryAt = parseRetryAfter(message);
    return {
      kind: "rate_limit",
      reason: message,
      retryAt: retryAt && retryAt > nowMs ? retryAt : nowMs + fallback,
    };
  }

  if (
    googleStatus === "FAILED_PRECONDITION" ||
    reasons.has("failedPrecondition") ||
    /precondition check failed|mail service not enabled|account.*(disabled|suspended)/.test(lower)
  ) {
    return { kind: "account", reason: message };
  }

  if (classifySendError(err).retryable) return { kind: "transient", reason: message };

  return { kind: "recipient", reason: message };
}

/** What the mailbox card and the campaign page say for an account-level error. */
export function mailboxErrorMessage(verdict: GmailErrorVerdict): string {
  switch (verdict.kind) {
    case "scope":
      return "This Gmail account was connected without permission to send email. Reconnect it and tick \"Send email on your behalf\".";
    case "account":
      return `Gmail won't let this account send right now (${verdict.reason}). Check the account at gmail.com, then reconnect it.`;
    default:
      return "Gmail access was revoked or expired, for example after a password change. Reconnect this account to keep sending.";
  }
}
