// The v2 document model: sections at the top, blocks inside them. Stored v1
// documents are read as one "legacy" section, which must compile and save
// exactly as they did before sections existed.

import { describe, expect, it, vi } from "vitest";

// See compiler.snapshot.test.ts: the social icon base URL is read at load.
vi.hoisted(() => {
  delete process.env.APP_URL;
});

import { compileEmailDocument, compilePlainText } from "./compiler";
import {
  LEGACY_SECTION_ID,
  allBlocks,
  createBlock,
  createDocument,
  duplicateBlock,
  flattenToV1,
  insertBlockAtIndex,
  isEmailDocument,
  isLegacyDocument,
  normalizeDocument,
  removeBlock,
  reorderBlocks,
  toStoredDocument,
  updateBlock,
  upgradeDocument,
  type EmailDocument,
  type EmailDocumentV1,
  type EmailSection,
} from "./document";
import { sanitizeEmailDocument, sanitizeSection } from "./sanitize";
import { LEGACY_TEMPLATES, blankDocument } from "./templates";
import { SAVED_DOCUMENT_FIXTURES } from "./__fixtures__/saved-documents";

/** Every v1 document the tests have: saved-document fixtures and the v1 (legacy) templates. */
const V1_CASES: { id: string; v1: () => EmailDocumentV1 }[] = [
  ...SAVED_DOCUMENT_FIXTURES.map((f) => ({ id: f.id, v1: () => structuredClone(f.document) })),
  ...[...LEGACY_TEMPLATES.map((t) => ({ id: t.id, build: t.build })), { id: "blank", build: blankDocument }].map(
    (t) => ({ id: `template-${t.id}`, v1: () => flattenToV1(t.build()) }),
  ),
];

function section(patch: Partial<EmailSection> = {}): EmailSection {
  return {
    id: `s-${Math.random().toString(36).slice(2)}`,
    name: "Section",
    layout: "inset",
    padding: { top: 24, right: 0, bottom: 24, left: 0 },
    radius: 8,
    shadow: false,
    mobile: { visibility: "all" },
    blocks: [createBlock("paragraph")],
    ...patch,
  };
}

function twoSections(): EmailDocument {
  const doc = createDocument({ blocks: [createBlock("heading")] });
  return { ...doc, sections: [section({ id: "a" }), section({ id: "b" })] };
}

const INJECTION = `red;" onmouseover="alert(1)`;

describe("upgrade parity", () => {
  it.each(V1_CASES)("$id compiles the same as v1, upgraded, and after a storage round trip", ({ v1 }) => {
    const direct = compileEmailDocument(v1());
    const upgraded = compileEmailDocument(upgradeDocument(v1()));
    const roundTrip = compileEmailDocument(
      upgradeDocument(toStoredDocument(upgradeDocument(v1()))),
    );
    expect(upgraded).toEqual(direct);
    expect(roundTrip).toEqual(direct);
    expect(compilePlainText(upgradeDocument(v1()))).toBe(compilePlainText(v1()));
  });
});

describe("storage round trip", () => {
  it.each(V1_CASES)("$id is written back as the v1 shape it was read from", ({ v1 }) => {
    const raw = v1();
    const normalized = normalizeDocument(raw);
    const stored = toStoredDocument(normalized);
    // The same JSON a save wrote before sections existed: the stored fields,
    // with normalized settings and blocks, and no version or sections key,
    // so the md5 content-version hash is unchanged.
    expect(Object.keys(stored).sort()).toEqual(Object.keys(raw).sort());
    expect(stored).toEqual({
      ...raw,
      settings: normalized.settings,
      blocks: normalized.sections[0].blocks,
    });
    // Saving it again changes nothing.
    expect(toStoredDocument(normalizeDocument(stored))).toEqual(stored);
  });

  it("does not change its input", () => {
    const raw = structuredClone(SAVED_DOCUMENT_FIXTURES[0].document);
    const before = JSON.stringify(raw);
    toStoredDocument(normalizeDocument(raw));
    upgradeDocument(raw);
    expect(JSON.stringify(raw)).toBe(before);
  });

  it("keeps a sanitized v1 document v1 on disk", () => {
    const raw = structuredClone(SAVED_DOCUMENT_FIXTURES[1].document);
    const stored = toStoredDocument(sanitizeEmailDocument(raw));
    expect(stored).toHaveProperty("blocks");
    expect(stored).not.toHaveProperty("sections");
  });

  it("writes v2 once the document has more than its legacy section", () => {
    const stored = toStoredDocument(twoSections());
    expect(stored).toMatchObject({ version: 2 });
    expect((stored as EmailDocument).sections).toHaveLength(2);
  });

  it("writes v2 once the legacy section has been customised", () => {
    const doc = createDocument({ blocks: [createBlock("paragraph")] });
    const customised = { ...doc, sections: [{ ...doc.sections[0], legacy: undefined }] };
    expect(isLegacyDocument(customised)).toBe(false);
    expect(toStoredDocument(customised)).toMatchObject({ version: 2 });
  });
});

describe("upgradeDocument", () => {
  it("wraps v1 blocks in one legacy section with a fixed id", () => {
    const doc = upgradeDocument(structuredClone(SAVED_DOCUMENT_FIXTURES[0].document));
    expect(doc.version).toBe(2);
    expect(doc).not.toHaveProperty("blocks");
    expect(doc.sections).toHaveLength(1);
    expect(doc.sections[0]).toMatchObject({ id: LEGACY_SECTION_ID, legacy: true, layout: "inset" });
    expect(doc.sections[0].blocks).toEqual(SAVED_DOCUMENT_FIXTURES[0].document.blocks);
  });

  it("returns a v2 document as it is", () => {
    const doc = twoSections();
    expect(upgradeDocument(doc)).toBe(doc);
  });

  it("gives every normalized document at least one section", () => {
    const doc = normalizeDocument({ ...twoSections(), sections: [] });
    expect(doc.sections).toHaveLength(1);
  });

  it("recognises both versions as documents", () => {
    expect(isEmailDocument(SAVED_DOCUMENT_FIXTURES[0].document)).toBe(true);
    expect(isEmailDocument(twoSections())).toBe(true);
    expect(isEmailDocument({ id: "x", settings: {}, sections: [] })).toBe(false);
    expect(isEmailDocument({ id: "x", settings: {} })).toBe(false);
  });
});

describe("tree helpers across sections", () => {
  it("updates, duplicates and removes a block in any section", () => {
    const doc = twoSections();
    const target = doc.sections[1].blocks[0].id;
    const updated = updateBlock(doc, target, (b) => ({ ...b, textColor: "#123456" }));
    expect(updated.sections[1].blocks[0].textColor).toBe("#123456");
    expect(updated.sections[0]).toBe(doc.sections[0]);

    const duplicated = duplicateBlock(doc, target);
    expect(duplicated.sections[1].blocks).toHaveLength(2);
    expect(duplicated.sections[1].blocks[1].id).not.toBe(target);

    // A section is never left empty.
    expect(removeBlock(doc, target)).toBe(doc);
    expect(removeBlock(duplicated, target).sections[1].blocks).toHaveLength(1);
  });

  it("inserts and reorders within the named section only", () => {
    const doc = twoSections();
    const block = createBlock("divider");
    const inserted = insertBlockAtIndex(doc, "b", 0, block);
    expect(inserted.sections[1].blocks[0]).toBe(block);
    expect(inserted.sections[0].blocks).toHaveLength(1);
    const reordered = reorderBlocks(inserted, "b", 0, 1);
    expect(reordered.sections[1].blocks[1]).toBe(block);
    expect(allBlocks(reordered)).toHaveLength(3);
  });
});

describe("sanitizing sections", () => {
  it("drops a section nested in a block list", () => {
    const doc = twoSections();
    doc.sections[0].blocks.push({ ...section(), type: "section" } as never);
    const clean = sanitizeEmailDocument(doc);
    expect(clean.sections[0].blocks.map((b) => b.type)).toEqual(["paragraph"]);
  });

  it("validates colours, as the compiler test does for blocks", () => {
    const clean = sanitizeSection({
      ...section(),
      backgroundColor: INJECTION,
      textColor: INJECTION,
      border: { width: 1, style: "solid", color: INJECTION },
    });
    expect(clean.backgroundColor).toBeUndefined();
    expect(clean.textColor).toBeUndefined();
    // A border without a usable colour is no border.
    expect(clean.border).toBeUndefined();
  });

  it("keeps an http(s) background image and drops other schemes", () => {
    const keep = sanitizeSection({ ...section(), backgroundImage: { src: "https://example.com/a.jpg", size: "cover", position: "top" } });
    expect(keep.backgroundImage).toEqual({ src: "https://example.com/a.jpg", size: "cover", position: "top" });
    for (const src of ["javascript:alert(1)", "data:image/png;base64,AAAA", "java\tscript:alert(1)"]) {
      expect(sanitizeSection({ ...section(), backgroundImage: { src } }).backgroundImage).toBeUndefined();
    }
  });

  it("clamps numbers and resets enums", () => {
    const clean = sanitizeSection({
      ...section(),
      layout: "sideways",
      padding: { top: -5, right: 500, bottom: "12", left: "x" },
      radius: 99,
      border: { width: 9, style: "groove", color: "#ccc" },
      shadow: "yes",
      mobile: { visibility: "sometimes", headingScale: 0.5, edgeToEdge: "true", padding: { top: 999 } },
      backgroundImage: { src: "https://example.com/a.jpg", size: "huge", position: "left" },
    });
    expect(clean.layout).toBe("inset");
    expect(clean.padding).toEqual({ top: 0, right: 120, bottom: 12, left: 0 });
    expect(clean.radius).toBe(40);
    expect(clean.border).toEqual({ width: 1, style: "solid", color: "#ccc" });
    expect(clean.shadow).toBe(false);
    expect(clean.mobile).toEqual({
      visibility: "all",
      padding: { top: 120, right: 0, bottom: 0, left: 0 },
      edgeToEdge: undefined,
      headingScale: undefined,
    });
    expect(clean.backgroundImage).toMatchObject({ size: "cover", position: "center" });
  });

  it("copies only known fields onto a section", () => {
    const clean = sanitizeSection({ ...section(), onclick: "x", source: { kind: "evil", id: "1" } } as never);
    expect(clean).not.toHaveProperty("onclick");
    expect(clean.source).toBeUndefined();
  });

  it("honours the legacy flag only on a lone section with the fixed id", () => {
    const forged = twoSections();
    forged.sections = forged.sections.map((s) => ({ ...s, legacy: true }));
    expect(sanitizeEmailDocument(forged).sections.every((s) => s.legacy === undefined)).toBe(true);

    const wrongId = createDocument({ blocks: [createBlock("paragraph")] });
    wrongId.sections[0].id = "other";
    expect(sanitizeEmailDocument(wrongId).sections[0].legacy).toBeUndefined();

    const real = createDocument({ blocks: [createBlock("paragraph")] });
    expect(sanitizeEmailDocument(real).sections[0].legacy).toBe(true);
  });

  it("sanitizes blocks in every section", () => {
    const doc = twoSections();
    doc.sections[1].blocks = [{ ...createBlock("paragraph"), body: "<p onclick=\"x\">Hi<script>alert(1)</script></p>" } as never];
    const clean = sanitizeEmailDocument(doc);
    expect(JSON.stringify(clean)).not.toContain("onclick");
    expect(JSON.stringify(clean)).not.toContain("<script");
  });

  it("validates the section gap setting", () => {
    const doc = twoSections();
    doc.settings.sectionGap = 999;
    expect(sanitizeEmailDocument(doc).settings.sectionGap).toBe(120);
    expect(sanitizeEmailDocument(createDocument()).settings.sectionGap).toBeUndefined();
  });
});

describe("compiling a document with several sections", () => {
  it("escapes section colours on their way into the HTML", () => {
    // Values that pass sanitizing can't break out of style="", but the
    // escaping pass must still cover every section, not only the first.
    const doc = twoSections();
    doc.sections[1].blocks = [{ ...createBlock("paragraph"), textColor: INJECTION } as never];
    const { html } = compileEmailDocument(doc);
    expect(html).not.toContain(INJECTION);
    expect(html).not.toContain('onmouseover="');
  });

  it("includes the blocks of every section", () => {
    const doc = twoSections();
    doc.sections[0].blocks = [{ ...createBlock("paragraph"), body: "<p>First section</p>" } as never];
    doc.sections[1].blocks = [{ ...createBlock("paragraph"), body: "<p>Second section</p>" } as never];
    const { html, text } = compileEmailDocument(doc);
    expect(html.indexOf("First section")).toBeLessThan(html.indexOf("Second section"));
    expect(text).toContain("First section");
    expect(text).toContain("Second section");
  });
});
