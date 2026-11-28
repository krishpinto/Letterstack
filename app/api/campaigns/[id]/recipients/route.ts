// One campaign's recipients with their status. Combines the campaign_recipients
// status (pending / sent / failed) with this campaign's SES events to surface
// "bounced" (an address that SES later reported as a bounce/complaint for this
// campaign; a bounce on another campaign does not count here).

import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { campaignRecipients } from "@/db/schema";
import {
  addCampaignRecipient,
  deleteCampaignRecipient,
  listCampaignRecipients,
} from "@/db/campaign-recipients";
import { isSuppressedForOrganization } from "@/db/suppression";
import { campaignBouncedEmails } from "@/db/events";
import { getCampaignForUser } from "@/db/campaigns";
import { currentUserId } from "@/lib/auth-helpers";

export const runtime = "nodejs";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;

  const userId = await currentUserId();
  if (!userId) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    // 404 if it isn't this user's campaign — don't leak another account's data.
    const campaign = await getCampaignForUser(id, userId);
    if (!campaign) {
      return NextResponse.json({ ok: false, error: "Campaign not found" }, { status: 404 });
    }

    const [rows, bounced] = await Promise.all([
      listCampaignRecipients(id),
      campaignBouncedEmails(id),
    ]);

    const recipients = rows.map((r) => ({
      id: r.id,
      email: r.email,
      name: r.name,
      sentAt: r.sentAt,
      // If SES later bounced/complained this address, show that — it's the most
      // important status. Otherwise the send outcome.
      status: bounced.has(r.email.toLowerCase()) ? "bounced" : r.status,
      error: r.error,
    }));

    return NextResponse.json({ ok: true, recipients });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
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
    if (campaign.status !== "draft") {
      return NextResponse.json(
        { ok: false, error: "Audience can only be changed before sending" },
        { status: 400 },
      );
    }

    const body = await request.json().catch(() => null);
    const email = String(body?.email ?? "").trim().toLowerCase();
    const name = String(body?.name ?? "").trim() || null;

    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ ok: false, error: "Valid email required" }, { status: 400 });
    }

    if (await isSuppressedForOrganization(campaign.organizationId, email)) {
      return NextResponse.json(
        { ok: false, error: "That email is suppressed for this organization" },
        { status: 400 },
      );
    }

    const row = await addCampaignRecipient(id, { email, name });
    if (!row) {
      return NextResponse.json(
        { ok: false, error: "That recipient is already on this campaign" },
        { status: 409 },
      );
    }

    return NextResponse.json({ ok: true, recipient: row });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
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
    if (campaign.status !== "draft") {
      return NextResponse.json(
        { ok: false, error: "Audience can only be changed before sending" },
        { status: 400 },
      );
    }

    const params = new URL(request.url).searchParams;

    // ?all=1 empties the campaign's recipient list (the "Remove all" button).
    // Scoped by campaign id, and the campaign was resolved through
    // getCampaignForUser above, so this can only touch the caller's own
    // draft. Contacts in the audience are untouched.
    if (params.get("all") === "1") {
      const removed = await db
        .delete(campaignRecipients)
        .where(eq(campaignRecipients.campaignId, campaign.id))
        .returning({ id: campaignRecipients.id });
      return NextResponse.json({ ok: true, removed: removed.length });
    }

    const recipientId = params.get("recipientId") ?? "";
    if (!recipientId) {
      return NextResponse.json({ ok: false, error: "recipientId required" }, { status: 400 });
    }

    const ok = await deleteCampaignRecipient(id, recipientId);
    if (!ok) {
      return NextResponse.json({ ok: false, error: "Recipient not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
