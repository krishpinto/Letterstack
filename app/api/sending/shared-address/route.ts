// The active workspace's own address on the shared sending domain
// (kripsy@letterstack.site), for workspaces without a domain of their own.
//
// GET                 any member: current address, a suggestion, cooldown.
// GET ?check=<local>  any member: whether <local> could be claimed right now.
// PUT { localPart }   owner/admin: claim or change it.
//
// A workspace whose owner is listed in SHARED_RESERVED_ADDRESS_OWNERS may
// also claim the unlockable reserved local parts (hello). The database still
// lets only one workspace hold each local part.

import { NextResponse } from "next/server";

import {
  claimSharedLocalPart,
  getOwnerEmail,
  getSharedSender,
  isLocalPartTaken,
  replyToForSend,
  type SharedSender,
} from "@/db/shared-sender";
import { currentOrganizationId } from "@/lib/auth-helpers";
import { isManagerRole } from "@/lib/organizations/roles";
import { requireManager, requireMember } from "@/lib/organizations/require-owner";
import { baseSendingDomain } from "@/lib/send/sender-identity";
import {
  checkLocalPart,
  isReservedAddressOwner,
  nextChangeAllowedAt,
  suggestLocalPart,
} from "@/lib/send/shared-sender";

export const runtime = "nodejs";

async function activeOrganizationId() {
  const organizationId = await currentOrganizationId();
  if (!organizationId) {
    return {
      error: NextResponse.json({ ok: false, error: "Organization required" }, { status: 428 }),
    };
  }
  return { organizationId };
}

/** Whether this workspace's owner may claim an unlockable reserved local part. */
async function allowReservedFor(organizationId: string): Promise<boolean> {
  return isReservedAddressOwner(await getOwnerEmail(organizationId));
}

async function payload(sender: SharedSender, organizationId: string, role: string) {
  const nextChangeAt = sender.localPart ? nextChangeAllowedAt(sender.changedAt) : null;
  return {
    ok: true,
    domain: baseSendingDomain(),
    localPart: sender.localPart,
    address: sender.address,
    ownAddress: sender.ownAddress,
    suggestion: sender.localPart ? null : suggestLocalPart(sender.organizationName),
    nextChangeAt: nextChangeAt && nextChangeAt > new Date() ? nextChangeAt.toISOString() : null,
    paused: Boolean(sender.pausedAt),
    // Where replies to shared-domain mail go when a campaign sets none: the
    // same answer a send gets (resolveReplyTo).
    replyTo:
      (await replyToForSend(organizationId, sender.address, null, sender.defaultReplyTo)) ??
      sender.defaultReplyTo ??
      (await getOwnerEmail(organizationId)),
    canManage: isManagerRole(role),
  };
}

export async function GET(request: Request) {
  const active = await activeOrganizationId();
  if (active.error) return active.error;
  const { organization, error } = await requireMember(active.organizationId);
  if (error) return error;

  const check = new URL(request.url).searchParams.get("check");
  if (check !== null) {
    const result = checkLocalPart(check, {
      allowReserved: await allowReservedFor(organization!.id),
    });
    if (!result.ok) return NextResponse.json({ ok: true, available: false, error: result.error });
    const taken = await isLocalPartTaken(result.value, organization!.id);
    return NextResponse.json({
      ok: true,
      available: !taken,
      value: result.value,
      error: taken ? `${result.value}@${baseSendingDomain()} is already taken.` : null,
    });
  }

  const sender = await getSharedSender(organization!.id);
  if (!sender) {
    return NextResponse.json({ ok: false, error: "Workspace not found" }, { status: 404 });
  }
  return NextResponse.json(await payload(sender, organization!.id, organization!.role));
}

export async function PUT(request: Request) {
  const active = await activeOrganizationId();
  if (active.error) return active.error;
  const { organization, error } = await requireManager(active.organizationId);
  if (error) return error;

  const body = await request.json().catch(() => null);
  const raw = typeof body?.localPart === "string" ? body.localPart : "";
  const checked = checkLocalPart(raw, { allowReserved: await allowReservedFor(organization!.id) });
  if (!checked.ok) {
    return NextResponse.json({ ok: false, error: checked.error }, { status: 400 });
  }

  const result = await claimSharedLocalPart(organization!.id, checked.value);
  if (!result.ok) {
    if (result.reason === "taken") {
      return NextResponse.json(
        { ok: false, error: `${checked.value}@${baseSendingDomain()} is already taken.` },
        { status: 409 },
      );
    }
    if (result.reason === "cooldown") {
      return NextResponse.json(
        {
          ok: false,
          error: `You changed your address recently. You can change it again on ${result.until.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}.`,
          nextChangeAt: result.until.toISOString(),
        },
        { status: 429 },
      );
    }
    return NextResponse.json({ ok: false, error: "Workspace not found" }, { status: 404 });
  }

  return NextResponse.json({
    ...(await payload(result.sender, organization!.id, organization!.role)),
    moved: result.moved,
  });
}
