import { NextResponse } from "next/server";
import { revokeMailboxInvite } from "@/db/mailbox-invites";
import { currentOrganizationId, currentUserId } from "@/lib/auth-helpers";
import { requireManager } from "@/lib/organizations/require-owner";

export const runtime = "nodejs";

/** Cancel an unused invite link. A used one has nothing left to cancel. */
export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const organizationId = await currentOrganizationId(userId);
  if (!organizationId) {
    return NextResponse.json({ ok: false, error: "Organization required" }, { status: 428 });
  }
  const auth = await requireManager(organizationId);
  if (auth.error) return auth.error;

  if (!(await revokeMailboxInvite(id, organizationId))) {
    return NextResponse.json(
      { ok: false, error: "That link was not found, or it was already used or cancelled." },
      { status: 404 },
    );
  }
  return NextResponse.json({ ok: true });
}
