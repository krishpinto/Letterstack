// GET  — list all campaigns (newest first) for the campaigns dashboard page.
// POST — create a new DRAFT campaign from a chosen template (the create flow).

import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { emailTemplates } from "@/db/schema";
import { compileEmailDocument } from "@/lib/email/compiler";
import { sanitizeEmailDocument } from "@/lib/email/sanitize";
import { normalizeDocument } from "@/lib/email/document";
import {
  findPrebuiltTemplate,
  blankDocument,
  resolveTemplateVariables,
} from "@/lib/email/templates";
import { createCampaign, listCampaignsForOrganization } from "@/db/campaigns";
import { getOrganizationForUser, getSenderDefaults } from "@/db/organizations";
import { listVerifiedSendingDomains } from "@/db/sending-domains";
import { listMailboxesForUser } from "@/db/connected-mailboxes";
import { isAllowedFromEmail, SENDING_LOCALPART } from "@/lib/send/sender-identity";
import { isSharedDomainAddress, isSharedInboxAddress } from "@/lib/send/shared-sender";
import { getSharedSender } from "@/db/shared-sender";
import { currentOrganizationId, currentUserId } from "@/lib/auth-helpers";

export const runtime = "nodejs";

export async function GET() {
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const organizationId = await currentOrganizationId(userId);
  if (!organizationId) {
    return NextResponse.json({ ok: false, error: "Organization required" }, { status: 428 });
  }
  try {
    const campaigns = await listCampaignsForOrganization(organizationId);
    return NextResponse.json({ ok: true, campaigns });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!process.env.MAIL_FROM) {
    return NextResponse.json({ ok: false, error: "MAIL_FROM missing" }, { status: 400 });
  }
  const organizationId = await currentOrganizationId(userId);
  if (!organizationId) {
    return NextResponse.json({ ok: false, error: "Create an organization first" }, { status: 428 });
  }

  try {
    const body = await request.json().catch(() => null);
    const name = typeof body?.name === "string" && body.name.trim() ? body.name.trim() : "Untitled Campaign";
    const templateId = typeof body?.templateId === "string" ? body.templateId : "blank";

    const [organization, verifiedDomains, mailboxes, senderDefaults, shared] = await Promise.all([
      getOrganizationForUser(userId, organizationId),
      listVerifiedSendingDomains(organizationId),
      listMailboxesForUser(userId, organizationId),
      getSenderDefaults(organizationId),
      getSharedSender(organizationId),
    ]);
    // The workspace's own address on the shared domain, when it has one.
    const sharedAddress = shared?.ownAddress ?? null;
    const activeMailboxes = mailboxes.filter((m) => m.status === "active");

    // Sender: the caller's choice if it's one they're allowed to use, else
    // the org's first verified custom domain, else the workspace's address
    // on the shared domain (its own, or the platform default).
    const requestedFrom =
      typeof body?.fromEmail === "string" ? body.fromEmail.trim().toLowerCase() : "";
    let fromEmail = verifiedDomains[0]
      ? `${SENDING_LOCALPART}@${verifiedDomains[0]}`
      : (shared?.address || process.env.MAIL_FROM!);
    let senderType = verifiedDomains[0] ? "domain" : "shared";
    let mailboxId: string | null = null;
    if (requestedFrom) {
      // A mailbox address is only usable by the person who connected it —
      // isAllowedFromEmail is org-scoped only, so that ownership check
      // happens here, where the requesting user is already in scope.
      const requestedMailbox = activeMailboxes.find(
        (m) => m.email.toLowerCase() === requestedFrom,
      );
      const mailboxEmails = activeMailboxes.map((m) => m.email);
      if (!isAllowedFromEmail(requestedFrom, verifiedDomains, mailboxEmails, sharedAddress)) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "You can only send from the shared address, your verified domain, or a Gmail account you've connected.",
          },
          { status: 400 },
        );
      }
      fromEmail = requestedFrom;
      if (requestedMailbox) {
        senderType = "mailbox";
        mailboxId = requestedMailbox.id;
      } else if (isSharedDomainAddress(requestedFrom)) {
        senderType = "shared";
      } else {
        senderType = "domain";
      }
    }

    // Build the starting design from the chosen template — prebuilt, one of
    // the org's own saved templates, or blank — and fill template placeholders
    // like {{organization}} so they never leak into a sent subject line.
    const template = findPrebuiltTemplate(templateId);
    const UUID_RE =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    let doc = template ? template.build() : null;
    if (!doc && UUID_RE.test(templateId)) {
      const [saved] = await db
        .select()
        .from(emailTemplates)
        .where(
          and(
            eq(emailTemplates.id, templateId),
            eq(emailTemplates.organizationId, organizationId),
          ),
        );
      if (saved?.document) {
        doc = normalizeDocument(JSON.parse(JSON.stringify(saved.document)));
      }
    }
    // A saved template may predate write-time sanitizing; store a clean copy.
    doc = sanitizeEmailDocument(doc ?? blankDocument());
    resolveTemplateVariables(doc, {
      organization: organization?.name ?? "our team",
    });
    doc.name = name;
    doc.fromEmail = fromEmail;

    const { html, text } = compileEmailDocument(doc);
    const campaign = await createCampaign(userId, organizationId, {
      name,
      subject: doc.subject || "",
      // The template's own From name if it set one, then the workspace's
      // default, then the workspace's name. "LetterStack" is the last resort
      // and not really a fallback at all — it used to be the ONLY fallback,
      // which meant a customer's first draft went out branded as us.
      fromName:
        doc.fromName ||
        senderDefaults.defaultFromName ||
        organization?.name ||
        "LetterStack",
      fromEmail,
      // Applied at creation rather than at send: a draft should show where
      // its replies will land while it is still being written, and the editor
      // reads this off the campaign row. A shared address with its own inbox
      // (hello@letterstack.site) takes its replies itself, so the default is
      // not copied onto it (see resolveReplyTo).
      replyTo: isSharedInboxAddress(fromEmail) ? null : senderDefaults.defaultReplyTo,
      html,
      text,
      document: doc,
      senderType,
      mailboxId,
    });

    return NextResponse.json({ ok: true, id: campaign.id });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
