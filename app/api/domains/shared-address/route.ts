// The shared LetterStack sending address, on its own.
//
// The domains page used to read this out of GET /api/domains, so the
// "Shared address" card waited on every SES lookup and showed nothing when
// one of them failed. It is plain configuration, so it gets its own request.

import { NextResponse } from "next/server";
import { currentUserId } from "@/lib/auth-helpers";

export const runtime = "nodejs";

export async function GET() {
  if (!(await currentUserId())) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ ok: true, sharedFromEmail: process.env.MAIL_FROM ?? "" });
}
