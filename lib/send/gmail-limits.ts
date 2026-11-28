// How much one connected Gmail account may send, kept free of I/O so it can
// be tested directly. lib/send/mailbox-cap.ts reads the plan and the mailbox
// and calls these.
//
// Two ceilings apply, and the lower one wins:
//
//   - The provider cap: Gmail's own limit for the kind of account, less a
//     10% margin. Gmail allows about 500 a day on a consumer @gmail.com
//     address and 2,000 on Google Workspace. The person also sends their own
//     mail from that account, and hitting Gmail's limit locks ALL of their
//     sending for up to 24 hours, so we stop short of it.
//   - The plan cap: PLAN_LIMITS[plan].gmailSendsPerDay. Low on Free, and
//     Infinity on paid plans, where the provider cap is the only limit.
//
// Gmail counts its limit over a rolling 24 hours, not per calendar day, so
// our window does too: it starts at the first send after the last window
// ran out and lasts GMAIL_WINDOW_MS.

import { limitsFor, type PlanKey } from "@/lib/plans/limits";

export const GMAIL_WINDOW_MS = 24 * 60 * 60 * 1000;

/** 90% of Gmail's 500/day for consumer accounts. */
export const CONSUMER_GMAIL_DAILY_CAP = 450;
/** 90% of Google Workspace's 2,000/day. A Workspace trial allows only 500;
 *  if this account is on one, Gmail refuses past that and the campaign
 *  pauses until Gmail's window ends (see lib/send/gmail-errors.ts). */
export const WORKSPACE_GMAIL_DAILY_CAP = 1_800;

const CONSUMER_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

/** Whether an address is a consumer Gmail account rather than Workspace. */
export function isConsumerGmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split("@").pop() ?? "";
  return CONSUMER_DOMAINS.has(domain);
}

/** The provider cap for an address, stored as connected_mailboxes.daily_limit. */
export function providerDailyCap(email: string): number {
  return isConsumerGmail(email) ? CONSUMER_GMAIL_DAILY_CAP : WORKSPACE_GMAIL_DAILY_CAP;
}

export type MailboxCap = {
  /** Sends allowed in one 24-hour window. Always a finite integer. */
  limit: number;
  /** Which ceiling set `limit`, so a refusal can say what would raise it. */
  setBy: "plan" | "provider";
};

/** The cap that applies to one mailbox on one plan. */
export function mailboxDailyCap(plan: PlanKey | string, providerCap: number): MailboxCap {
  const planCap = limitsFor(plan).gmailSendsPerDay;
  if (planCap < providerCap) return { limit: planCap, setBy: "plan" };
  return { limit: providerCap, setBy: "provider" };
}

/**
 * When the current window ends, or null when nothing has been sent in it.
 * `windowStart` is connected_mailboxes.quota_reset_at.
 */
export function windowEndsAt(windowStart: Date, sentInWindow: number, nowMs: number): Date | null {
  const end = windowStart.getTime() + GMAIL_WINDOW_MS;
  if (sentInWindow <= 0 || end <= nowMs) return null;
  return new Date(end);
}
