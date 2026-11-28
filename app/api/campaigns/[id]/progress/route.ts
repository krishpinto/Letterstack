// Live progress for one campaign: status + counts by outcome. Polled by the
// monitor page every couple seconds.

import { NextResponse } from "next/server";
import { getCampaignForUser } from "@/db/campaigns";
import { campaignProgress } from "@/db/campaign-recipients";
import { getMailbox } from "@/db/connected-mailboxes";
import { mailboxCapFor } from "@/lib/send/mailbox-cap";
import { currentUserId } from "@/lib/auth-helpers";

export const runtime = "nodejs";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const campaign = await getCampaignForUser(id, userId);
    if (!campaign) {
      return NextResponse.json({ ok: false, error: "Campaign not found" }, { status: 404 });
    }
    const [progress, mailbox] = await Promise.all([
      campaignProgress(id),
      campaign.senderType === "mailbox" && campaign.mailboxId ? getMailbox(campaign.mailboxId) : null,
    ]);
    const cap = mailbox ? await mailboxCapFor(mailbox) : null;
    return NextResponse.json({
      ok: true,
      campaign: {
        id: campaign.id,
        name: campaign.name,
        subject: campaign.subject,
        status: campaign.status,
        // Set when status is "failed": why, in words for the owner.
        failureReason: campaign.failureReason,
        senderType: campaign.senderType,
        // Set while a sending Gmail campaign is paused: "reconnect" (its
        // account lost access) or "quota" (Gmail's limit, until holdUntil).
        holdReason: campaign.holdReason,
        holdUntil: campaign.holdUntil,
        // So the page can tell "reconnect first" from "ready to resume".
        mailbox: mailbox
          ? { email: mailbox.email, status: mailbox.status, dailyLimit: cap?.limit ?? null }
          : null,
      },
      progress,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
