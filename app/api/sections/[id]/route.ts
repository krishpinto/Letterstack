// DELETE /api/sections/<id>: delete one of the workspace's saved sections.
// Emails it was inserted into keep their copies.

import { NextResponse } from "next/server";
import { deleteSavedSection } from "@/db/saved-sections";
import { currentOrganizationId } from "@/lib/auth-helpers";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const organizationId = await currentOrganizationId();
  if (!organizationId) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ ok: false, error: "Saved section not found" }, { status: 404 });
  }
  try {
    // Scoped to the workspace: another workspace's id is "not found".
    const deleted = await deleteSavedSection(organizationId, id);
    if (!deleted) {
      return NextResponse.json({ ok: false, error: "Saved section not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
