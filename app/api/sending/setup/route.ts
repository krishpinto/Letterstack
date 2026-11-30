// Whether the active workspace has picked a way to send, for the
// "How will you send your newsletters?" chooser on the Domains page.
//
// GET  any member: { hasSender, canManage, suggestedAddress, organizationId }

import { NextResponse } from "next/server";

import { getOrganizationForUser } from "@/db/organizations";
import { getSendingSetupFacts } from "@/db/sending-setup";
import { currentOrganizationId, currentUserId } from "@/lib/auth-helpers";
import { isManagerRole } from "@/lib/organizations/roles";
import { hasChosenSender } from "@/lib/send/sending-setup";
import { sharedAddressFor, suggestLocalPart } from "@/lib/send/shared-sender";

export const runtime = "nodejs";

export async function GET() {
  // One auth() read per request (see currentOrganizationId).
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const organizationId = await currentOrganizationId(userId);
  if (!organizationId) {
    return NextResponse.json({ ok: false, error: "Organization required" }, { status: 428 });
  }
  const organization = await getOrganizationForUser(userId, organizationId);
  if (!organization) {
    return NextResponse.json({ ok: false, error: "Workspace not found" }, { status: 404 });
  }

  const facts = await getSendingSetupFacts(organization.id, userId);
  const suggestion = facts.sharedLocalPart
    ? null
    : suggestLocalPart(facts.organizationName ?? "");

  return NextResponse.json({
    ok: true,
    organizationId: organization.id,
    hasSender: hasChosenSender(facts),
    canManage: isManagerRole(organization.role),
    // What "Use a LetterStack address" offers: yourclub@letterstack.site.
    suggestedAddress: suggestion ? sharedAddressFor(suggestion) : null,
  });
}
