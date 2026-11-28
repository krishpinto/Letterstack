// Section-level operations the canvas uses: each one is a single document
// change (one undo step), and the first one on a migrated email turns its
// legacy section into an ordinary section that looks the same.

import { describe, expect, it } from "vitest";
import {
  allBlocks,
  createBlock,
  createDocument,
  createSection,
  duplicateSection,
  insertSection,
  isLegacyDocument,
  moveBlockToSection,
  moveSection,
  removeSection,
  toStoredDocument,
  updateSection,
  type EmailDocument,
} from "./document";

function legacy(): EmailDocument {
  return createDocument({ blocks: [createBlock("heading"), createBlock("paragraph"), createBlock("button")] });
}

function three(): EmailDocument {
  let doc = legacy();
  doc = insertSection(doc, 1, { ...createSection(doc), id: "b" });
  doc = insertSection(doc, 2, { ...createSection(doc), id: "c" });
  return doc;
}

describe("section operations", () => {
  it("adding a section customises the legacy one, keeping its look", () => {
    const doc = legacy();
    const next = insertSection(doc, 1, createSection(doc));
    expect(isLegacyDocument(next)).toBe(false);
    expect(next.sections).toHaveLength(2);
    expect(next.sections[0]).toMatchObject({
      layout: "inset",
      radius: doc.settings.radius,
      shadow: doc.settings.shadowEnabled,
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
    });
    expect(next.sections[0]).not.toHaveProperty("legacy");
    expect(next.sections[0].blocks).toBe(doc.sections[0].blocks);
    expect(toStoredDocument(next)).toMatchObject({ version: 2 });
  });

  it("a new section is an inset card with one paragraph and the theme radius", () => {
    const doc = legacy();
    const section = createSection(doc);
    expect(section).toMatchObject({ layout: "inset", radius: doc.settings.radius, shadow: false, mobile: { visibility: "all" } });
    expect(section.blocks.map((b) => b.type)).toEqual(["paragraph"]);
    expect(section.name).toBe("Section 2");
  });

  it("moves, duplicates and removes sections", () => {
    const doc = three();
    expect(moveSection(doc, 2, 0).sections.map((s) => s.id)).toEqual(["c", doc.sections[0].id, "b"]);
    expect(moveSection(doc, 0, -1)).toBe(doc);

    const dup = duplicateSection(doc, "b");
    expect(dup.sections).toHaveLength(4);
    expect(dup.sections[2].id).not.toBe("b");
    expect(dup.sections[2].name).toBe(`${doc.sections[1].name} copy`);
    expect(dup.sections[2].blocks[0].id).not.toBe(doc.sections[1].blocks[0].id);
    expect(dup.sections[2].blocks[0].type).toBe(doc.sections[1].blocks[0].type);

    expect(removeSection(doc, "b").sections.map((s) => s.id)).toEqual([doc.sections[0].id, "c"]);
    const one = removeSection(removeSection(doc, "b"), "c");
    expect(one.sections).toHaveLength(1);
    expect(removeSection(one, one.sections[0].id)).toBe(one);
  });

  it("a section-level edit always drops the legacy flag", () => {
    const next = updateSection(legacy(), legacy().sections[0].id, (s) => ({ ...s, name: "Renamed" }));
    expect(isLegacyDocument(next)).toBe(false);
    expect(next.sections[0].name).toBe("Renamed");
  });
});

describe("moving blocks between sections", () => {
  it("moves a block into another section at an index", () => {
    const doc = three();
    const moving = doc.sections[0].blocks[0];
    const next = moveBlockToSection(doc, moving.id, "c", 0);
    expect(next.sections[2].blocks[0]).toBe(moving);
    expect(next.sections[0].blocks).toHaveLength(2);
    expect(allBlocks(next)).toHaveLength(allBlocks(doc).length);
  });

  it("reorders within a section, counting the gap the block leaves", () => {
    const doc = three();
    const [a, b, c] = doc.sections[0].blocks;
    const sectionId = doc.sections[0].id;
    expect(moveBlockToSection(doc, a.id, sectionId, 3).sections[0].blocks).toEqual([b, c, a]);
    expect(moveBlockToSection(doc, a.id, sectionId, 1)).toBe(doc);
  });

  it("never empties a section", () => {
    const doc = three();
    const only = doc.sections[1].blocks[0];
    expect(moveBlockToSection(doc, only.id, "c", 0)).toBe(doc);
  });

  it("moves within a legacy email without customising it", () => {
    const doc = legacy();
    const [a] = doc.sections[0].blocks;
    const next = moveBlockToSection(doc, a.id, doc.sections[0].id, 3);
    expect(isLegacyDocument(next)).toBe(true);
    expect(toStoredDocument(next)).toHaveProperty("blocks");
  });
});
