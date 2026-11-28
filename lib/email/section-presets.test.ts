// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  delete process.env.APP_URL;
});

import { compileEmailDocument } from "./compiler";
import { createDocument, insertSection } from "./document";
import { sanitizeSection } from "./sanitize";
import { SECTION_PRESETS } from "./section-presets";

describe.each(SECTION_PRESETS.map((p) => [p.id, p] as const))("preset %s", (_, preset) => {
  const doc = createDocument();

  it("is already what the sanitizer would keep", () => {
    const section = preset.build(doc.settings);
    expect(sanitizeSection(section)).toEqual(JSON.parse(JSON.stringify(section)));
  });

  it("gets fresh ids every time it is built", () => {
    const a = preset.build(doc.settings);
    const b = preset.build(doc.settings);
    expect(a.id).not.toBe(b.id);
    expect(a.blocks.map((x) => x.id)).not.toEqual(b.blocks.map((x) => x.id));
    expect(a.source).toEqual({ kind: "prebuilt", id: preset.id });
  });

  it("compiles into an email with its blocks and the unsubscribe line", () => {
    const section = preset.build(doc.settings);
    const { html, text } = compileEmailDocument(insertSection(doc, 1, section));
    expect(html).toContain("{{unsubscribe_url}}");
    expect(text.length).toBeGreaterThan(0);
  });
});
