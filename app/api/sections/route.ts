// Saved sections for the editor's "Add section" picker, scoped to the
// signed-in member's current workspace.
//
//   GET  /api/sections   the workspace's saved sections, newest first
//   POST /api/sections   { name, section } saves a sanitized copy

import { NextResponse } from "next/server";
import {
  SAVED_SECTION_LIMIT,
  countSavedSections,
  createSavedSection,
  listSavedSections,
} from "@/db/saved-sections";
import { currentOrganizationId } from "@/lib/auth-helpers";
import { sanitizeSection } from "@/lib/email/sanitize";

export const runtime = "nodejs";

/** A saved section's JSON can't be larger than this. */
const MAX_SECTION_BYTES = 200 * 1024;

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown error";
}

export async function GET() {
  const organizationId = await currentOrganizationId();
  if (!organizationId) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const sections = await listSavedSections(organizationId);
    return NextResponse.json({ ok: true, sections });
  } catch (error: unknown) {
    return NextResponse.json({ ok: false, error: errorMessage(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const organizationId = await currentOrganizationId();
  if (!organizationId) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = (await request.json().catch(() => null)) as { name?: unknown; section?: unknown } | null;
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 80) {
      return NextResponse.json({ ok: false, error: "A name of 1 to 80 characters is required" }, { status: 400 });
    }
    if (!body?.section || typeof body.section !== "object") {
      return NextResponse.json({ ok: false, error: "A section is required" }, { status: 400 });
    }
    if (new TextEncoder().encode(JSON.stringify(body.section)).length > MAX_SECTION_BYTES) {
      return NextResponse.json({ ok: false, error: "That section is too large to save" }, { status: 413 });
    }
    // Saved sections are inserted into other emails, and shown in the
    // picker, so only a clean copy is stored. It is never "legacy".
    const section = sanitizeSection(body.section);
    delete section.legacy;
    if (section.blocks.length === 0) {
      return NextResponse.json({ ok: false, error: "A section needs at least one block" }, { status: 400 });
    }
    if ((await countSavedSections(organizationId)) >= SAVED_SECTION_LIMIT) {
      return NextResponse.json(
        { ok: false, error: `A workspace can save up to ${SAVED_SECTION_LIMIT} sections. Delete one first.` },
        { status: 409 },
      );
    }
    const saved = await createSavedSection(organizationId, name, { ...section, name });
    return NextResponse.json({ ok: true, section: saved });
  } catch (error: unknown) {
    return NextResponse.json({ ok: false, error: errorMessage(error) }, { status: 500 });
  }
}
