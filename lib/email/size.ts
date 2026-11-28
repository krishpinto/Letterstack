// Gmail clips a message whose HTML is over about 102KB: everything after the
// cut hides behind "View entire message", including the unsubscribe link and
// the open-tracking pixel. The compiled size is a floor, not the final size:
// at send time link tracking lengthens every link.

export const GMAIL_CLIP_BYTES = 102 * 1024;
/** Warn from here, on the estimated sent size. */
export const GMAIL_CLIP_WARN_BYTES = 80 * 1024;
/** Say Gmail may cut the email off from here: a margin under the real clip. */
export const GMAIL_CLIP_RISK_BYTES = 100 * 1024;
/**
 * What click tracking adds per link: SES rewrites every link (except
 * ses:no-track ones) into a much longer redirect URL. A generous average.
 */
export const TRACKED_LINK_BYTES = 300;

export const GMAIL_CLIP_MESSAGE = "Gmail may cut off the end of this email";

export type GmailClipRisk = "ok" | "near" | "over";

export function htmlBytes(html: string): number {
  return new TextEncoder().encode(html).length;
}

export function gmailClipRisk(bytes: number): GmailClipRisk {
  if (bytes >= GMAIL_CLIP_RISK_BYTES) return "over";
  if (bytes >= GMAIL_CLIP_WARN_BYTES) return "near";
  return "ok";
}

/** Links click tracking will rewrite: every http(s) href on a link not marked ses:no-track. */
export function trackedLinkCount(html: string): number {
  return (html.match(/<a\s[^>]*>/gi) ?? []).filter(
    (tag) => /\shref="https?:/i.test(tag) && !/\sses:no-track(?=[\s>=])/i.test(tag),
  ).length;
}

/** About what Gmail receives: the compiled HTML plus what tracking adds to each link. */
export function estimateSentBytes(html: string): number {
  return htmlBytes(html) + trackedLinkCount(html) * TRACKED_LINK_BYTES;
}

/** "34 KB", one decimal under 10 KB. */
export function formatKb(bytes: number): string {
  const kb = bytes / 1024;
  return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
}
