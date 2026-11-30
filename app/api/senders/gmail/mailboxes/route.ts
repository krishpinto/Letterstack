import { NextResponse } from "next/server";
import { listMailboxesForUser } from "@/db/connected-mailboxes";
import { mailboxAllowance } from "@/lib/send/mailbox-cap";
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

  const rows = await listMailboxesForUser(userId, organizationId);
  const mailboxes = await Promise.all(
    rows.map(async (row) => {
      const allowance = await mailboxAllowance(row);
      return {
        id: row.id,
        email: row.email,
        displayName: row.displayName,
        status: row.status,
        lastError: row.lastError,
        // The cap in force: the plan's or the account's, whichever is lower.
        dailyLimit: allowance.limit,
        limitSetBy: allowance.setBy,
        sentToday: allowance.used,
        resetsAt: allowance.resetsAt,
        connectedVia: row.connectedVia,
        createdAt: row.createdAt,
      };
    }),
  );

  return NextResponse.json({ ok: true, mailboxes });
}
