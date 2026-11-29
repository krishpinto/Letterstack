// Analytics overview: every sent/sending campaign for this user with its hard
// send numbers (from campaign_recipients) joined to its engagement (from
// email_events). One row per campaign for the analytics table.

import { NextResponse } from "next/server";
import { listCampaignsForOrganization } from "@/db/campaigns";
import { engagementByOrganization } from "@/db/events";
import { currentOrganizationId, currentUserId } from "@/lib/auth-helpers";

export const runtime = "nodejs";

const EMPTY = {
  delivered: 0,
  bounced: 0,
  complained: 0,
  opensTotal: 0,
  opensUnique: 0,
  clicksTotal: 0,
  clicksUnique: 0,
};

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
    const [campaigns, engagement] = await Promise.all([
      listCampaignsForOrganization(organizationId),
      engagementByOrganization(organizationId),
    ]);

    const rows = campaigns
      .filter((c) => c.status !== "draft")
      .map((c) => ({
        id: c.id,
        name: c.name,
        subject: c.subject,
        status: c.status,
        sentAt: c.sentAt,
        audienceCount: c.audienceCount,
        sentCount: c.sentCount,
        engagement: engagement.get(c.id) ?? EMPTY,
      }));

    return NextResponse.json({ ok: true, campaigns: rows });
  } catch (error) {
    // A JSON error, not an HTML 500 page, so the dashboard can show the
    // reason next to a Retry instead of an empty chart.
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
