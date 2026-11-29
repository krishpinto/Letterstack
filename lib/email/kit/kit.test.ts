// @vitest-environment jsdom
// The template kit: colour roles stay readable for any brand colour, and
// every ready-made section fits the email it goes into.
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  delete process.env.APP_URL;
});

import { compileEmailDocument } from "../compiler";
import { createDocument, insertSection } from "../document";
import { kitForSettings, lookForSettings, SECTION_LIBRARY } from "./library";
import { LOOK, type LookId } from "./looks";
import { brandPalette, contrast } from "./palette";
import { toneColors, makeKit } from "./sections";

// A spread of brands, including the hard ones: pale yellow, mid orange,
// light cyan, near-black and pure white.
const BRANDS = ["#2f6b4f", "#e8590c", "#b0264f", "#1f3a5f", "#6d28d9", "#3d7a2a", "#ffd43b", "#22d3ee", "#111111", "#ffffff", "#ff69b4", "#808080"];
const LOOKS: LookId[] = ["classic", "modern", "bold"];


describe("brandPalette", () => {
  it.each(BRANDS)("keeps every text role at AA for %s", (brand) => {
    const p = brandPalette(brand);
    expect(contrast(p.brandText, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.brandText, p.tint)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.onButton, p.button)).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#ffffff", p.brandBand)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.ink, "#ffffff")).toBeGreaterThanOrEqual(7);
    expect(contrast(p.muted, p.tint)).toBeGreaterThanOrEqual(4.5);
  });

  it("puts white text on a dark brand and keeps a pale one with dark text", () => {
    expect(brandPalette("#1f3a5f").onButton).toBe("#ffffff");
    const yellow = brandPalette("#ffd43b");
    expect(yellow.button).toBe("#ffd43b");
    expect(yellow.onButton).not.toBe("#ffffff");
  });

  it("darkens a mid orange for the button instead of putting dark text on it", () => {
    const p = brandPalette("#e8590c");
    expect(p.button).not.toBe("#e8590c");
    expect(p.onButton).toBe("#ffffff");
  });

  it("reads #rgb and falls back on anything that is not a colour", () => {
    expect(brandPalette("#fff").brand).toBe("#ffffff");
    expect(brandPalette("red; background:url(x)").brand).toBe("#2f6b4f");
  });
});

describe("tone colours", () => {
  it.each(LOOKS.flatMap((look) => BRANDS.map((brand) => [look, brand] as const)))(
    "%s in %s: text, buttons and badges read on every tone",
    (look, brand) => {
      const k = makeKit(look, brand);
      for (const tone of ["surface", "tint", "brand", "ink"] as const) {
        const t = toneColors(k, tone);
        expect(contrast(t.text, t.bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t.muted, t.bg)).toBeGreaterThanOrEqual(4.5);
        // Labels and big numbers: 13px bold labels need AA.
        expect(contrast(t.accent, t.bg)).toBeGreaterThanOrEqual(tone === "brand" ? 3 : 4.5);
        expect(contrast(t.button.color, t.button.fill)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t.secondary.color, t.secondary.fill)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t.badge.color, t.badge.fill)).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
});

describe("the section library in an existing email", () => {
  it("reads the look from the theme", () => {
    for (const look of LOOKS) {
      const settings = { ...createDocument().settings, ...LOOK[look].settings(brandPalette("#2f6b4f")) };
      expect(lookForSettings(settings)).toBe(look);
    }
    // A plain new document is Modern, with its own radius.
    const plain = createDocument().settings;
    expect(lookForSettings(plain)).toBe("modern");
    expect(kitForSettings(plain).look.radius).toBe(plain.radius);
  });

  it.each(LOOKS)("every preset compiles into a %s email", (look) => {
    const base = createDocument({ blocks: [] });
    base.settings = { ...base.settings, ...LOOK[look].settings(brandPalette("#b0264f")) };
    for (const preset of SECTION_LIBRARY) {
      const section = preset.build(base.settings);
      const { html } = compileEmailDocument(insertSection(base, 1, section));
      expect(html).toContain("{{unsubscribe_url}}");
      expect(section.source).toEqual({ kind: "prebuilt", id: preset.id });
    }
  });
});
