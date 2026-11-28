// Gmail clips a message whose HTML is over about 102KB: everything after the
// cut hides behind "View entire message", including the unsubscribe link and
// the open-tracking pixel. The compiled size is a floor, not the final size:
// at send time link tracking lengthens every link.

export const GMAIL_CLIP_BYTES = 102 * 1024;
/** Warn from here: tracked links and merge fields add to the sent size. */
export const GMAIL_CLIP_WARN_BYTES = 90 * 1024;

export const GMAIL_CLIP_MESSAGE = "Gmail may cut off the end of this email";

export type GmailClipRisk = "ok" | "near" | "over";

export function htmlBytes(html: string): number {
  return new TextEncoder().encode(html).length;
}

export function gmailClipRisk(bytes: number): GmailClipRisk {
  if (bytes > GMAIL_CLIP_BYTES) return "over";
  if (bytes >= GMAIL_CLIP_WARN_BYTES) return "near";
  return "ok";
}

/** "34 KB", one decimal under 10 KB. */
export function formatKb(bytes: number): string {
  const kb = bytes / 1024;
  return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
}
