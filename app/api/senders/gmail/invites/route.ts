// "Connect your Gmail" invite links for the current workspace. Owners and
// admins make and list them; the client who opens one connects their own
// Gmail account to this workspace. See lib/send/gmail-invite.ts.

import { NextResponse } from "next/server";
import { createMailboxInvite, listMailboxInvites } from "@/db/mailbox-invites";
import { currentOrganizationId, currentUserId } from "@/lib/auth-helpers";
import { requireManager } from "@/lib/organizations/require-owner";
import { inviteStatus, inviteUrl } from "@/lib/send/gmail-invite";
import { appBaseUrl } from "@/lib/send/qstash";

export const runtime = "nodejs";

const LABEL_MAX = 80;

async function manager() {
  // Signed out is 401, before anything about the workspace.
  const userId = await currentUserId();
  if (!userId) {
    return { error: NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 }) };
  }
  const organizationId = await currentOrganizationId(userId);
  if (!organizationId) {
    return { error: NextResponse.json({ ok: false, error: "Organization required" }, { status: 428 }) };
  }
  const result = await requireManager(organizationId);
  if (result.error) return { error: result.error };
  return { organizationId, userId: result.userId! };
}

export async function GET() {
  const auth = await manager();
  if (auth.error) return auth.error;

  const now = Date.now();
  const rows = await listMailboxInvites(auth.organizationId);
  return NextResponse.json({
    ok: true,
    invites: rows.map((row) => ({ ...row, status: inviteStatus(row, now) })),
  });
}

export async function POST(request: Request) {
  const auth = await manager();
  if (auth.error) return auth.error;

  const body = (await request.json().catch(() => null)) as { label?: unknown } | null;
  const raw = typeof body?.label === "string" ? body.label.trim() : "";
  const label = raw ? raw.slice(0, LABEL_MAX) : null;

  const { invite, token } = await createMailboxInvite({
    organizationId: auth.organizationId,
    createdBy: auth.userId,
    label,
  });

  // The only time the token leaves the server. It is not stored.
  return NextResponse.json({
    ok: true,
    invite: { id: invite.id, label: invite.label, expiresAt: invite.expiresAt },
    url: inviteUrl(appBaseUrl(), token),
  });
}
