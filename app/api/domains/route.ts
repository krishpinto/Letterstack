// Custom sending domains for the active organization, capped by its plan
// (sendingDomainLimitFor — Free 1, Starter 2, Growth 5, Business 10).
//
// POST   { domain }  — register it in SES and attach it to the org (records
//                      returned). Owner/admin only.
// GET                — all connected domains + live SES verification state + records
// DELETE ?domain=x   — owner/admin only. Detach the domain from the org and delete its SES
//                      identity, so nobody can inherit it verified (see
//                      lib/send/domain-ownership.ts)

import { type NextRequest, NextResponse } from "next/server";
import {
  addSendingDomain,
  listSendingDomains,
  removeSendingDomain,
  sendingDomainLimitFor,
  setSendingDomainVerified,
} from "@/db/sending-domains";
import { requireManager, requireMember } from "@/lib/organizations/require-owner";
import { disconnectSendingDomain } from "@/lib/organizations/sending-domains";
import { currentOrganizationId, currentUserId } from "@/lib/auth-helpers";
import {
  configureDomainIdentity,
  createDomainIdentity,
  getDomainIdentityStatus,
  isValidDomain,
  releaseDomainIdentity,
  type DomainIdentityStatus,
} from "@/lib/send/domain-identity";
import { decideAddIdentity, isPlatformDomain } from "@/lib/send/domain-ownership";
import { dnsZoneFor } from "@/lib/send/dns-host";
import { baseSendingDomain } from "@/lib/send/sender-identity";

export const runtime = "nodejs";

/**
 * The caller's active workspace. Reading domain status is open to every
 * member; connecting and disconnecting is "manager": owners and admins only,
 * since a domain decides who the whole workspace can send as.
 */
async function requireOrganization(level: "member" | "manager" = "member") {
  const userId = await currentUserId();
  if (!userId) {
    return {
      error: NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 }),
    };
  }
  const organizationId = await currentOrganizationId(userId);
  if (!organizationId) {
    return {
      error: NextResponse.json(
        { ok: false, error: "Organization required" },
        { status: 428 },
      ),
    };
  }
  const result =
    level === "manager"
      ? await requireManager(organizationId)
      : await requireMember(organizationId);
  if (result.error) return { error: result.error };
  return { organization: result.organization! };
}

/**
 * Whether SES could tell us about the identity at all.
 * - "found": the status fields are live.
 * - "missing": SES has no identity for the domain (deleted by hand, or a row
 *   that was never registered). It cannot send; the fix is to remove it and
 *   add it again.
 * - "unavailable": SES did not answer (timeout, throttling, outage). The
 *   status is unknown, not bad.
 */
type IdentityState = "found" | "missing" | "unavailable";

function domainEntry(status: DomainIdentityStatus, identity: IdentityState = "found") {
  return {
    domain: status.domain,
    zone: status.zone,
    identity,
    dkimStatus: status.dkimStatus,
    mailFromStatus: status.mailFromStatus,
    readyToSend: status.readyToSend,
    records: status.records,
  };
}

function unknownStatus(domain: string, identity: Exclude<IdentityState, "found">) {
  return domainEntry(
    {
      domain,
      zone: dnsZoneFor(domain),
      dkimStatus: identity === "missing" ? "NOT_FOUND" : "UNKNOWN",
      mailFromStatus: identity === "missing" ? "NOT_FOUND" : "UNKNOWN",
      readyToSend: false,
      records: [],
    },
    identity,
  );
}

type DomainRow = Awaited<ReturnType<typeof listSendingDomains>>[number];

/**
 * One domain's live state. Never throws: a domain SES can't describe is
 * reported as that domain's own status, so one bad identity can't fail the
 * whole list (and with it every page that reads /api/domains).
 */
async function domainStatus(organizationId: string, row: DomainRow) {
  let status: DomainIdentityStatus;
  try {
    status = await getDomainIdentityStatus(row.domain);
  } catch (err) {
    if ((err as Error).name === "NotFoundException") {
      // Gone from SES, so it can't send, whatever the row says.
      if (row.verifiedAt) {
        await setSendingDomainVerified(organizationId, row.domain, false).catch((e) =>
          console.error(`GET /api/domains: un-verifying ${row.domain} failed`, e),
        );
      }
      return unknownStatus(row.domain, "missing");
    }
    // Unknown, not failed: leave the stored verdict alone.
    console.error(`GET /api/domains: SES status for ${row.domain} failed`, err);
    return unknownStatus(row.domain, "unavailable");
  }

  // Keep the stored verdict in sync so the send path can trust it
  // without calling SES on every campaign create.
  if (status.readyToSend !== Boolean(row.verifiedAt)) {
    await setSendingDomainVerified(organizationId, row.domain, status.readyToSend);
  }
  return domainEntry(status);
}

async function domainsPayload(organizationId: string) {
  const rows = await listSendingDomains(organizationId);
  // The org's own tier, not the module-level fallback. These two used to
  // disagree: the payload reported PLAN_LIMITS.pro.domains to everyone while
  // addSendingDomain enforced the actual plan, so a Free workspace was told
  // it could connect 2 and refused at 1, and a Business workspace paying for
  // 10 was told 2.
  const limit = await sendingDomainLimitFor(organizationId);

  const domains = await Promise.all(
    rows.map((row) => domainStatus(organizationId, row)),
  );

  return {
    ok: true,
    sharedFromEmail: process.env.MAIL_FROM ?? "",
    limit,
    domains,
  };
}

export async function GET() {
  const { organization, error } = await requireOrganization();
  if (error) return error;

  try {
    return NextResponse.json(await domainsPayload(organization.id));
  } catch (err) {
    // Per-domain SES failures are reported inside the payload; reaching here
    // means the workspace's own rows couldn't be read.
    console.error("GET /api/domains failed", err);
    return NextResponse.json(
      { ok: false, error: "Could not load your domains." },
      { status: 502 },
    );
  }
}

export async function POST(request: NextRequest) {
  const { organization, error } = await requireOrganization("manager");
  if (error) return error;

  const body = await request.json().catch(() => null);
  const domain = String(body?.domain ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");

  if (!isValidDomain(domain)) {
    return NextResponse.json(
      { ok: false, error: "Enter a valid domain, like example.com" },
      { status: 400 },
    );
  }

  if (isPlatformDomain(domain, baseSendingDomain())) {
    return NextResponse.json(
      { ok: false, error: "That domain belongs to LetterStack — connect a domain you own." },
      { status: 400 },
    );
  }

  let added: Awaited<ReturnType<typeof addSendingDomain>>;
  try {
    added = await addSendingDomain(organization.id, domain);
  } catch (err) {
    if (err instanceof Error && /unique|duplicate/i.test(err.message)) {
      return NextResponse.json(
        { ok: false, error: "That domain is already connected to another workspace." },
        { status: 409 },
      );
    }
    console.error("POST /api/domains failed", err);
    return NextResponse.json(
      { ok: false, error: "Could not connect the domain. Please try again." },
      { status: 500 },
    );
  }

  if (!added) {
    const limit = await sendingDomainLimitFor(organization.id);
    return NextResponse.json(
      {
        ok: false,
        error: `Your plan includes ${limit} sending domain${limit === 1 ? "" : "s"}. Disconnect one, or upgrade for more.`,
      },
      { status: 400 },
    );
  }

  const { row, created: rowCreated } = added;
  let identityCreated = false;
  try {
    const identity = await createDomainIdentity(domain);
    identityCreated = identity === "created";

    const decision = decideAddIdentity({
      identityExisted: identity === "exists",
      connectedBeforeRequest: !rowCreated,
    });
    if (decision === "refuse") {
      // The identity is orphaned or operator-managed, and may already be
      // verified. Undo our row and leave the identity untouched.
      await removeSendingDomain(organization.id, domain);
      return NextResponse.json(
        {
          ok: false,
          error:
            "This domain is already registered with our email provider. Contact support to release it.",
        },
        { status: 409 },
      );
    }

    const status = await configureDomainIdentity(domain);
    if (status.readyToSend !== Boolean(row.verifiedAt)) {
      await setSendingDomainVerified(organization.id, domain, status.readyToSend);
    }
    return NextResponse.json(await domainsPayload(organization.id));
  } catch (err) {
    console.error("POST /api/domains failed", err);
    // Roll back what this request created, so a retry starts clean. Keeping
    // the row would let the retry count as "connected before" and adopt
    // whatever identity is in SES by then; keeping an identity we created
    // without a row would orphan it.
    if (rowCreated) {
      await removeSendingDomain(organization.id, domain).catch((e) =>
        console.error("POST /api/domains rollback (row) failed", e),
      );
      if (identityCreated) {
        await releaseDomainIdentity(domain).catch((e) =>
          console.error(`POST /api/domains rollback (SES identity ${domain}) failed`, e),
        );
      }
    }
    return NextResponse.json(
      { ok: false, error: "Could not register the domain with SES. Please try again." },
      { status: 502 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  const { organization, error } = await requireOrganization("manager");
  if (error) return error;

  const domain = request.nextUrl.searchParams.get("domain")?.trim().toLowerCase();
  if (!domain) {
    return NextResponse.json(
      { ok: false, error: "domain query parameter required" },
      { status: 400 },
    );
  }

  try {
    const disconnected = await disconnectSendingDomain(organization.id, domain);
    if (!disconnected) {
      return NextResponse.json(
        { ok: false, error: "That domain isn't connected to this workspace." },
        { status: 404 },
      );
    }
  } catch (err) {
    console.error("DELETE /api/domains failed", err);
    return NextResponse.json(
      { ok: false, error: "Could not release the domain from SES. Please try again." },
      { status: 502 },
    );
  }

  try {
    return NextResponse.json(await domainsPayload(organization.id));
  } catch {
    return NextResponse.json({
      ok: true,
      sharedFromEmail: process.env.MAIL_FROM ?? "",
      limit: await sendingDomainLimitFor(organization.id),
      domains: [],
    });
  }
}
