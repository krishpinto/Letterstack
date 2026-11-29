import { and, count, desc, eq } from "drizzle-orm";
import { db } from "./client";
import { savedSections } from "./schema";
import type { EmailSection } from "@/lib/email/document";

/** Saved sections a workspace can hold. Generous: the picker lists them all. */
export const SAVED_SECTION_LIMIT = 200;

export type SavedSectionRow = typeof savedSections.$inferSelect;

/** A workspace's saved sections, newest first. */
export async function listSavedSections(organizationId: string): Promise<SavedSectionRow[]> {
  return db
    .select()
    .from(savedSections)
    .where(eq(savedSections.organizationId, organizationId))
    .orderBy(desc(savedSections.createdAt));
}

export async function countSavedSections(organizationId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(savedSections)
    .where(eq(savedSections.organizationId, organizationId));
  return row?.n ?? 0;
}

/** Store a section that has already been sanitized. */
export async function createSavedSection(
  organizationId: string,
  name: string,
  section: EmailSection,
): Promise<SavedSectionRow> {
  const [row] = await db
    .insert(savedSections)
    .values({ organizationId, name, content: { version: 2, section } })
    .returning();
  return row;
}

/** Delete one of the workspace's saved sections. False when there was none. */
export async function deleteSavedSection(organizationId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(savedSections)
    .where(and(eq(savedSections.id, id), eq(savedSections.organizationId, organizationId)))
    .returning({ id: savedSections.id });
  return rows.length > 0;
}
