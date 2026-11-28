import { describe, expect, it } from "vitest";
import {
  BURST_LIMIT_PAUSE_MS,
  classifyGmailError,
  mailboxErrorMessage,
  parseRetryAfter,
  SENDING_LIMIT_PAUSE_MS,
} from "./gmail-errors";

const now = Date.parse("2026-11-29T10:00:00.000Z");

/** The shape gaxios gives a Gmail API error. */
function apiError(
  status: number,
  message: string,
  extra: { reason?: string; googleStatus?: string } = {},
) {
  return Object.assign(new Error(message), {
    status,
    response: {
      status,
      data: {
        error: {
          code: status,
          message,
          status: extra.googleStatus,
          errors: extra.reason ? [{ reason: extra.reason, message }] : [],
        },
      },
    },
  });
}

/** The shape google-auth-library gives a failed token refresh. */
function oauthError(error: string, description: string) {
  return Object.assign(new Error(error), {
    status: 400,
    response: { status: 400, data: { error, error_description: description } },
  });
}

describe("classifyGmailError", () => {
  it("reads a revoked or expired refresh token as reauth", () => {
    const verdict = classifyGmailError(oauthError("invalid_grant", "Token has been expired or revoked."), now);
    expect(verdict.kind).toBe("reauth");
  });

  it("never fails a recipient over our own OAuth client being misconfigured", () => {
    const verdict = classifyGmailError(oauthError("invalid_client", "The OAuth client was not found."), now);
    expect(verdict.kind).toBe("transient");
  });

  it("reads a 401 on send as reauth, so the whole list is not failed", () => {
    // Password change or revoke while the cached access token is still in date.
    const verdict = classifyGmailError(
      apiError(401, "Request had invalid authentication credentials.", { reason: "authError" }),
      now,
    );
    expect(verdict.kind).toBe("reauth");
  });

  it("reads a missing gmail.send grant as scope", () => {
    const verdict = classifyGmailError(
      apiError(403, "Request had insufficient authentication scopes.", { reason: "insufficientPermissions" }),
      now,
    );
    expect(verdict.kind).toBe("scope");
  });

  it("reads Gmail's daily sending limit as a rate limit, resuming when Gmail says", () => {
    const verdict = classifyGmailError(
      apiError(
        429,
        "User-rate limit exceeded.  Retry after 2026-11-29T18:30:00.000Z (Mail sending)",
        { reason: "rateLimitExceeded" },
      ),
      now,
    );
    expect(verdict.kind).toBe("rate_limit");
    expect(verdict.retryAt).toBe(Date.parse("2026-11-29T18:30:00.000Z"));
  });

  it("falls back to an hour for a sending limit with no retry time", () => {
    const verdict = classifyGmailError(apiError(429, "User-rate limit exceeded (Mail sending)"), now);
    expect(verdict).toMatchObject({ kind: "rate_limit", retryAt: now + SENDING_LIMIT_PAUSE_MS });
  });

  it("reads a 403 per-user rate limit as a short pause", () => {
    const verdict = classifyGmailError(
      apiError(403, "User Rate Limit Exceeded", { reason: "userRateLimitExceeded" }),
      now,
    );
    expect(verdict).toMatchObject({ kind: "rate_limit", retryAt: now + BURST_LIMIT_PAUSE_MS });
  });

  it("ignores a retry time already in the past", () => {
    const verdict = classifyGmailError(
      apiError(429, "Rate limit exceeded. Retry after 2026-11-29T09:00:00.000Z"),
      now,
    );
    expect(verdict.retryAt).toBe(now + BURST_LIMIT_PAUSE_MS);
  });

  it("reads a suspended or mail-less account as account", () => {
    expect(
      classifyGmailError(
        apiError(400, "Precondition check failed.", { reason: "failedPrecondition", googleStatus: "FAILED_PRECONDITION" }),
        now,
      ).kind,
    ).toBe("account");
    expect(classifyGmailError(apiError(400, "Mail service not enabled"), now).kind).toBe("account");
  });

  it("reads 5xx and network failures as transient", () => {
    expect(classifyGmailError(apiError(503, "Backend Error", { reason: "backendError" }), now).kind).toBe(
      "transient",
    );
    expect(classifyGmailError(Object.assign(new Error("socket hang up"), { code: "ECONNRESET" }), now).kind).toBe(
      "transient",
    );
  });

  it("reads anything else as a refusal of this one recipient", () => {
    const verdict = classifyGmailError(apiError(400, "Invalid To header", { reason: "invalidArgument" }), now);
    expect(verdict).toEqual({ kind: "recipient", reason: "Invalid To header" });
  });
});

describe("parseRetryAfter", () => {
  it("finds the time in Gmail's wording, or nothing", () => {
    expect(parseRetryAfter("Retry after 2026-11-29T18:30:00.000Z (Mail sending)")).toBe(
      Date.parse("2026-11-29T18:30:00.000Z"),
    );
    expect(parseRetryAfter("User-rate limit exceeded")).toBeNull();
  });
});

describe("mailboxErrorMessage", () => {
  it("tells the owner what to do for each account-level error", () => {
    expect(mailboxErrorMessage({ kind: "reauth", reason: "x" })).toMatch(/Reconnect this account/);
    expect(mailboxErrorMessage({ kind: "scope", reason: "x" })).toMatch(/Send email on your behalf/);
    expect(mailboxErrorMessage({ kind: "account", reason: "Mail service not enabled" })).toMatch(
      /Mail service not enabled/,
    );
  });
});
