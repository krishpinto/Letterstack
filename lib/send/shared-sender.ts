// A workspace's own address on the shared sending domain, for workspaces
// that have no domain of their own: "Kripsy <kripsy@letterstack.site>".
//
// Why a local part on the parent domain and not a subdomain: SES signs every
// message with the letterstack.site DKIM key, so any local part on the parent
// domain aligns for DMARC. Branded subdomains (kripsy.letterstack.site) had no
// DKIM or SPF of their own, failed DMARC, and Gmail dropped them.
//
// Everything here is pure (no database, no SES) so it can be unit tested.

import { baseSendingDomain } from "./sender-identity";

export const SHARED_LOCAL_PART_MIN = 3;
export const SHARED_LOCAL_PART_MAX = 30;
/** Days a workspace must wait between two changes of its address. */
export const SHARED_ADDRESS_COOLDOWN_DAYS = 7;

/**
 * Local parts no workspace may claim: role addresses (RFC 2142 and common
 * ones), our own name, and the shared default itself. Matched exactly.
 */
const RESERVED = new Set([
  "newsletter",
  "noreply",
  "no-reply",
  "donotreply",
  "do-not-reply",
  "admin",
  "administrator",
  "root",
  "support",
  "help",
  "info",
  "hello",
  "contact",
  "billing",
  "payments",
  "invoice",
  "invoices",
  "accounts",
  "security",
  "abuse",
  "postmaster",
  "hostmaster",
  "webmaster",
  "mailer-daemon",
  "privacy",
  "legal",
  "team",
  "staff",
  "sales",
  "marketing",
  "news",
  "notifications",
  "alerts",
  "verify",
  "verification",
  "account",
  "login",
  "official",
  "letterstack",
  "dmarc",
  "bounce",
  "bounces",
]);

/**
 * Brands people get phished as. Matched exactly: "apple" is refused,
 * "applecart-bakery" is not. The list cannot be complete, so the claim is
 * also visible to us in the database and can be cleared by hand.
 */
const BRANDS = new Set([
  "google",
  "gmail",
  "youtube",
  "apple",
  "icloud",
  "microsoft",
  "outlook",
  "office365",
  "amazon",
  "aws",
  "facebook",
  "meta",
  "instagram",
  "whatsapp",
  "linkedin",
  "twitter",
  "netflix",
  "paypal",
  "stripe",
  "razorpay",
  "paytm",
  "phonepe",
  "gpay",
  "upi",
  "sbi",
  "hdfc",
  "icici",
  "axis",
  "kotak",
  "rbi",
  "incometax",
  "uidai",
  "aadhaar",
  "irctc",
  "flipkart",
  "swiggy",
  "zomato",
  "dhl",
  "fedex",
  "ups",
  "visa",
  "mastercard",
  "amex",
]);

/**
 * Fragments refused anywhere in the local part, for the cases where a prefix
 * or suffix still reads as us or as mail infrastructure
 * ("letterstack-support", "noreply-acme", "paypal-billing").
 */
const BLOCKED_FRAGMENTS = ["letterstack", "paypal", "noreply", "no-reply", "postmaster", "mailer-daemon"];

/**
 * Reserved local parts that an allowlisted account may still claim (see
 * isReservedAddressOwner). Only names the platform itself uses go here, never
 * a role address that customers could mistake for us in someone else's hands.
 * Brands and blocked fragments are refused for everyone, allowlist or not.
 */
export const UNLOCKABLE_RESERVED_LOCAL_PARTS: readonly string[] = ["hello"];

/**
 * Local parts on the shared domain that have a real inbox (Zoho). Replies to
 * these go back to the sender address itself. Every other local part on the
 * shared domain has no inbox, so its replies need a fallback (resolveReplyTo).
 */
export const SHARED_INBOX_LOCAL_PARTS: readonly string[] = ["hello"];

/**
 * The account emails in SHARED_RESERVED_ADDRESS_OWNERS: comma-separated,
 * trimmed and lowercased. Empty or unset means nobody.
 */
export function parseReservedAddressOwners(raw: string | null | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
}

/**
 * Whether a workspace whose owner signs in as `ownerEmail` may claim an
 * unlockable reserved local part. `raw` is the env value; it is a parameter
 * so the check stays pure.
 */
export function isReservedAddressOwner(
  ownerEmail: string | null | undefined,
  raw: string | null | undefined = process.env.SHARED_RESERVED_ADDRESS_OWNERS,
): boolean {
  const email = ownerEmail?.trim().toLowerCase();
  if (!email) return false;
  return parseReservedAddressOwners(raw).has(email);
}

const SHAPE = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/;

export type LocalPartCheck =
  | { ok: true; value: string }
  | { ok: false; error: string };

/** The canonical form a local part is compared and stored in. */
export function normalizeLocalPart(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * Whether `raw` may be claimed as a workspace's address, before uniqueness
 * (which only the database can answer). Returns the normalized value.
 *
 * `allowReserved` lets a local part in UNLOCKABLE_RESERVED_LOCAL_PARTS
 * through. Every other reserved word, brand and blocked fragment is still
 * refused.
 */
export function checkLocalPart(
  raw: string,
  options: { allowReserved?: boolean } = {},
): LocalPartCheck {
  const value = normalizeLocalPart(raw);
  if (value.length < SHARED_LOCAL_PART_MIN || value.length > SHARED_LOCAL_PART_MAX) {
    return {
      ok: false,
      error: `Use ${SHARED_LOCAL_PART_MIN} to ${SHARED_LOCAL_PART_MAX} characters.`,
    };
  }
  if (!/^[a-z0-9.-]+$/.test(value)) {
    return { ok: false, error: "Use only lowercase letters, numbers, dots and hyphens." };
  }
  if (!SHAPE.test(value)) {
    return { ok: false, error: "Start and end with a letter or a number." };
  }
  if (value.includes("..")) {
    return { ok: false, error: "Two dots in a row are not allowed in an email address." };
  }
  const unlocked = options.allowReserved === true && UNLOCKABLE_RESERVED_LOCAL_PARTS.includes(value);
  if (
    (RESERVED.has(value) && !unlocked) ||
    BRANDS.has(value) ||
    BLOCKED_FRAGMENTS.some((f) => value.includes(f))
  ) {
    return { ok: false, error: `"${value}" is reserved. Choose a name that is yours.` };
  }
  return { ok: true, value };
}

/**
 * A starting suggestion from the workspace name: "Kripsy Foods Pvt. Ltd." →
 * "kripsy-foods-pvt-ltd". Null when nothing usable is left (a name of only
 * symbols, or one that is reserved), so the field starts empty instead of
 * suggesting something the server will refuse.
 */
export function suggestLocalPart(name: string): string | null {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SHARED_LOCAL_PART_MAX)
    .replace(/-+$/g, "");
  return checkLocalPart(slug).ok ? slug : null;
}

/** "kripsy" → "kripsy@letterstack.site". */
export function sharedAddressFor(localPart: string): string {
  return `${localPart}@${baseSendingDomain()}`;
}

/**
 * The address a workspace's "shared" sender sends as: its own local part
 * when it has claimed one, otherwise the platform default (MAIL_FROM).
 */
export function effectiveSharedAddress(localPart: string | null | undefined): string {
  return localPart ? sharedAddressFor(localPart) : (process.env.MAIL_FROM ?? "");
}

/**
 * Whether `email` is a shared-domain address with a real inbox
 * (SHARED_INBOX_LOCAL_PARTS), such as hello@letterstack.site.
 */
export function isSharedInboxAddress(email: string): boolean {
  if (!isSharedDomainAddress(email)) return false;
  const local = email.slice(0, email.lastIndexOf("@")).trim().toLowerCase();
  return SHARED_INBOX_LOCAL_PARTS.includes(local);
}

/** Whether `email` is on the shared sending domain (any local part). */
export function isSharedDomainAddress(email: string): boolean {
  const at = email.lastIndexOf("@");
  if (at <= 0) return false;
  return email.slice(at + 1).trim().toLowerCase() === baseSendingDomain().toLowerCase();
}

/** Why a send from the shared domain is refused while the workspace is paused. */
export const SHARED_SENDER_PAUSED_MESSAGE =
  "Sending from the shared LetterStack domain is paused for this workspace because a recent campaign " +
  "drew too many spam complaints. Those complaints count against every workspace on the shared domain. " +
  "Send from your own domain or a connected Gmail account, or contact us to review the pause.";

/**
 * When one campaign's complaints pause its workspace's shared sender: at
 * Amazon's own review level (0.5%), and never on fewer than three complaints,
 * so one annoyed reader on a small list cannot pause a workspace. Below this
 * the existing deliverability alert (0.1%) only warns.
 */
export const SHARED_PAUSE_COMPLAINT_RATE = 0.005;
export const SHARED_PAUSE_MIN_COMPLAINTS = 3;

export function shouldPauseSharedSender(complained: number, total: number): boolean {
  if (total <= 0 || complained < SHARED_PAUSE_MIN_COMPLAINTS) return false;
  return complained / total >= SHARED_PAUSE_COMPLAINT_RATE;
}

/** When a workspace that last changed its address at `changedAt` may change it again. */
export function nextChangeAllowedAt(changedAt: Date | null): Date | null {
  if (!changedAt) return null;
  return new Date(changedAt.getTime() + SHARED_ADDRESS_COOLDOWN_DAYS * 24 * 60 * 60 * 1000);
}

/** RFC 2047 encoded-word, for display names outside ASCII. */
function encodeWord(value: string): string {
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

/**
 * The From header value: `Kripsy <kripsy@letterstack.site>`.
 *
 * A display name is an RFC 5322 phrase, so a name with a comma, a dot or
 * parentheses ("Kripsy, Inc.") has to be quoted or mail clients split it into
 * two addresses. Non-ASCII names ("Café Rêve") are sent as an encoded word.
 * Line breaks are dropped: a display name never legitimately has one.
 */
export function formatFromAddress(name: string, email: string): string {
  const clean = name.replace(/[\r\n]+/g, " ").trim();
  if (!clean) return email;
  if (!/^[\x20-\x7E]*$/.test(clean)) return `${encodeWord(clean)} <${email}>`;
  if (/^[A-Za-z0-9!#$%&'*+\-/=?^_`{|}~ ]+$/.test(clean)) return `${clean} <${email}>`;
  return `"${clean.replace(/(["\\])/g, "\\$1")}" <${email}>`;
}

/**
 * Where replies to a send go.
 *
 * An explicit Reply-To always wins. Without one, a send from a shared-domain
 * address with a real inbox (hello@letterstack.site) gets that address
 * itself, never the workspace default or the owner. Any other shared-domain
 * address needs a fallback: only the inbox local parts have a mailbox, so a
 * reply to kripsy@letterstack.site would bounce. The fallback is the
 * workspace's default Reply-To, then its owner's account email, so a reply
 * reaches a person. A send from the workspace's own verified domain keeps
 * the normal reply-to-sender behaviour, because that domain may well have an
 * inbox.
 */
export function resolveReplyTo(input: {
  fromEmail: string;
  replyTo?: string | null;
  defaultReplyTo?: string | null;
  ownerEmail?: string | null;
}): string | undefined {
  const explicit = input.replyTo?.trim();
  if (explicit) return explicit;
  if (!isSharedDomainAddress(input.fromEmail)) return undefined;
  if (isSharedInboxAddress(input.fromEmail)) return input.fromEmail.trim().toLowerCase();
  return input.defaultReplyTo?.trim() || input.ownerEmail?.trim() || undefined;
}
