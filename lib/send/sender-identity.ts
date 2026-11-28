// Which From addresses a workspace may send as, and the shared sending
// domain those checks are made against.

/** The SES-verified parent domain, derived from MAIL_FROM (e.g. "letterstack.site"). */
export function baseSendingDomain(): string {
  const from = process.env.MAIL_FROM ?? "";
  return from.split("@")[1] ?? "letterstack.site";
}

/** The local part a new campaign starts with on a verified custom domain. */
export const SENDING_LOCALPART = "newsletter";

/** Local part users may pick on their own domain (hello, updates, jobs…). */
export const FROM_LOCALPART_RE =
  /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?$/i;

/**
 * A campaign may only send from the shared verified address (MAIL_FROM),
 * the workspace's own address on the shared domain (`sharedAddress`, e.g.
 * kripsy@letterstack.site, when it has claimed one), any local part on one
 * of the organization's verified custom domains, or
 * (exact match only — Gmail sends as itself, no arbitrary local part) one
 * of the org's connected Gmail mailboxes.
 *
 * This function is org-scoped only, by design — it doesn't know which user
 * is asking. A connected mailbox can only be used by the person who
 * connected it (unlike a verified domain, which is org-wide), but *whose*
 * request this is isn't something a pure "is this address allowed for this
 * org" check should need to know. That ownership check happens separately,
 * at the campaign create/edit routes, right where the requesting user is
 * already in scope.
 *
 * Every other local part on the shared domain is refused. SES would send any
 * of them (it verifies the whole domain), so this is the only thing that
 * stops one workspace sending as another's address, or as billing@.
 */
export function isAllowedFromEmail(
  email: string,
  verifiedDomains: string[],
  mailboxEmails: string[] = [],
  sharedAddress: string | null = null,
): boolean {
  if (email === (process.env.MAIL_FROM ?? "")) return email.length > 0;
  if (sharedAddress && email.toLowerCase() === sharedAddress.toLowerCase()) return true;
  if (mailboxEmails.some((m) => m.toLowerCase() === email.toLowerCase())) return true;

  const at = email.lastIndexOf("@");
  if (at <= 0) return false;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1).toLowerCase();

  return (
    FROM_LOCALPART_RE.test(local) &&
    verifiedDomains.some((d) => d.toLowerCase() === domain)
  );
}
