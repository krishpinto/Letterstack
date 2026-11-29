import { NextResponse } from "next/server";
import { resetSentFlags } from "@/db/recipients";
import { currentOrganizationId, currentUserId } from "@/lib/auth-helpers";
import { labGuard } from "@/lib/lab/dev-only";

export const runtime = "nodejs";

export async function POST() {
  const blocked = labGuard();
  if (blocked) return blocked;
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const organizationId = await currentOrganizationId(userId);
  if (!organizationId) {
    return NextResponse.json({ ok: false, error: "Organization required" }, { status: 428 });
  }

  try {
    await resetSentFlags(organizationId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}