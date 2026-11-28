import { activePlan, getOrganizationPlan } from "@/db/organizations";
import { getMailboxSendUsage, type ConnectedMailbox } from "@/db/connected-mailboxes";
import { mailboxDailyCap, windowEndsAt, type MailboxCap } from "./gmail-limits";

/**
 * The daily cap for one connected Gmail account right now: the lower of its
 * provider cap (daily_limit) and its workspace's plan cap. See
 * lib/send/gmail-limits.ts.
 */
export async function mailboxCapFor(
  mailbox: Pick<ConnectedMailbox, "organizationId" | "dailyLimit">,
): Promise<MailboxCap> {
  const stored = await getOrganizationPlan(mailbox.organizationId);
  return mailboxDailyCap(activePlan(stored ?? {}), mailbox.dailyLimit);
}

export type MailboxAllowance = MailboxCap & {
  used: number;
  remaining: number;
  /** When the current window ends and the full cap is back. Null if unused. */
  resetsAt: Date | null;
};

/** Cap, usage and what is left in the current window, for one mailbox. */
export async function mailboxAllowance(
  mailbox: Pick<ConnectedMailbox, "id" | "organizationId" | "dailyLimit">,
): Promise<MailboxAllowance> {
  const [cap, usage] = await Promise.all([mailboxCapFor(mailbox), getMailboxSendUsage(mailbox.id)]);
  return {
    ...cap,
    used: usage.used,
    remaining: Math.max(0, cap.limit - usage.used),
    resetsAt: windowEndsAt(usage.windowStart, usage.used, Date.now()),
  };
}
