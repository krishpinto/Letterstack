// How long a Gmail campaign takes to go out, for the sender picker and the
// confirm dialog. Pure, and safe to import from client components.
//
// Two things stretch a Gmail send: the account's daily cap (a campaign
// bigger than what is left today carries over to the next 24-hour window;
// see lib/send/gmail-campaign.ts) and the pacing between chunks.

import { GMAIL_CHUNK_GAP_MS, GMAIL_CHUNK_SIZE, GMAIL_SEND_GAP_MS } from "./send-policy";

/** Roughly how many a paced run sends in an hour, with a second per send for the API call. */
export const GMAIL_SENDS_PER_HOUR = Math.floor(
  (60 * 60 * 1000 * GMAIL_CHUNK_SIZE) /
    (GMAIL_CHUNK_SIZE * (GMAIL_SEND_GAP_MS + 1000) + GMAIL_CHUNK_GAP_MS),
);

export type GmailSchedule = {
  /** 24-hour windows the campaign uses, counting today's if it sends today. */
  days: number;
  /** How many go out in the first window. 0 when today's allowance is used up. */
  first: number;
  /** The cap for every later window. */
  perDay: number;
  /** Hours the first window's sends take at the paced rate. */
  firstHours: number;
};

export function estimateGmailSchedule(input: {
  recipients: number;
  dailyLimit: number;
  /** What is left of the current window. For a scheduled send, pass dailyLimit. */
  remainingToday: number;
}): GmailSchedule | null {
  const recipients = Math.max(0, Math.floor(input.recipients));
  const perDay = Math.max(1, Math.floor(input.dailyLimit));
  if (recipients === 0) return null;

  const first = Math.min(recipients, Math.max(0, Math.floor(input.remainingToday)));
  const rest = recipients - first;
  const days = (first > 0 ? 1 : 0) + Math.ceil(rest / perDay);
  return { days, first, perDay, firstHours: first / GMAIL_SENDS_PER_HOUR };
}

function duration(hours: number): string {
  if (hours < 1) {
    const minutes = Math.max(5, Math.ceil((hours * 60) / 5) * 5);
    return `${minutes} minutes`;
  }
  const rounded = Math.round(hours * 2) / 2;
  return `${rounded} ${rounded === 1 ? "hour" : "hours"}`;
}

/** One sentence: how this campaign will go out through Gmail. */
export function describeGmailSchedule(
  schedule: GmailSchedule | null,
  options: { scheduled?: boolean } = {},
): string | null {
  if (!schedule) return null;
  const perDay = schedule.perDay.toLocaleString();

  if (schedule.first === 0) {
    return (
      `Today's Gmail allowance is used up, so this starts when it resets and takes ` +
      `${schedule.days} ${schedule.days === 1 ? "day" : "days"}, up to ${perDay} a day.`
    );
  }
  if (schedule.days <= 1) {
    const when = options.scheduled ? "Goes out in one day" : "Goes out today";
    return `${when}, paced over about ${duration(schedule.firstHours)}.`;
  }
  const first = schedule.first.toLocaleString();
  return options.scheduled
    ? `This campaign will take ${schedule.days} days, up to ${perDay} a day.`
    : `This campaign will take ${schedule.days} days: ${first} today, then up to ${perDay} a day.`;
}
