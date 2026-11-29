// @vitest-environment jsdom
// Every starter, in every look, is a complete, small, sendable email.
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  delete process.env.APP_URL;
});

import { compileEmailDocument } from "../compiler";
import { allBlocks } from "../document";
import { sanitizeEmailDocument } from "../sanitize";
import { htmlBytes } from "../size";
import { PREBUILT_TEMPLATES } from "../templates";
import type { LookId } from "./looks";
import { KIT_ASSETS } from "./assets";
import { STARTERS, buildStarter } from "./starters";

const LOOKS: LookId[] = ["classic", "modern", "bold"];

function parse(html: string) {
  return new DOMParser().parseFromString(html, "text/html");
}

const CASES = STARTERS.flatMap((starter) => LOOKS.map((look) => [starter.id, look, starter] as const));

describe.each(CASES)("starter %s in %s", (_id, look, starter) => {
  const document = buildStarter(starter, { look });
  const { html, text } = compileEmailDocument(document);
  const dom = parse(html);

  it("compiles well under the Gmail clip, at most 70 KB", () => {
    expect(htmlBytes(html)).toBeLessThan(70 * 1024);
  });

  it("has the unsubscribe link in both parts and a footer with an address", () => {
    expect(html).toContain('href="{{unsubscribe_url}}"');
    expect(text).toContain("{{unsubscribe_url}}");
    const footer = allBlocks(document).find((b) => b.type === "footer");
    expect(footer && footer.type === "footer" && footer.address.trim()).toBeTruthy();
  });

  it("gives every image alt text", () => {
    for (const img of dom.querySelectorAll("img")) {
      expect(img.getAttribute("alt")?.trim(), img.getAttribute("src") ?? "").toBeTruthy();
    }
  });

  it("is a sectioned document the sanitizer leaves as it is", () => {
    expect(document.version).toBe(2);
    expect(document.sections.length).toBeGreaterThan(3);
    expect(document.sections.every((s) => !s.legacy)).toBe(true);
    expect(sanitizeEmailDocument(document)).toEqual(JSON.parse(JSON.stringify(document)));
  });

  it("keeps every word as text: images are optional photo slots", () => {
    // Every image is placeholder art from the kit, and the email is still
    // complete without it: deleting the photos leaves every heading.
    const { html: withPhotos } = compileEmailDocument(document);
    for (const img of parse(withPhotos).querySelectorAll("img")) {
      const src = img.getAttribute("src") ?? "";
      expect(src.startsWith(KIT_ASSETS) || src.includes("/social/"), src).toBe(true);
    }
    const noPhotos = {
      ...document,
      sections: document.sections.map((s) => ({ ...s, blocks: s.blocks.filter((b) => b.type !== "image") })),
    };
    const headings = (h: string) => parse(h).querySelectorAll("h1, h2, h3, [class*=ls-t-]").length;
    expect(headings(compileEmailDocument(noPhotos).html)).toBe(headings(withPhotos));
  });
});

describe.each(STARTERS.map((s) => [s.id, s] as const))("starter %s copy", (_id, starter) => {
  const document = buildStarter(starter);
  const words = JSON.stringify(document) + starter.title + starter.description;

  it("has no em or en dashes", () => {
    expect(words).not.toMatch(/[–—]/);
  });

  it("points every link at a real https URL or the unsubscribe tag", () => {
    const { html } = compileEmailDocument(document);
    for (const a of parse(html).querySelectorAll("a")) {
      expect(a.getAttribute("href") ?? "").toMatch(/^(https:\/\/|\{\{unsubscribe_url\}\})/);
    }
  });
});

describe("gallery", () => {
  it("shows the new starters, one per brief, all in a kit look", () => {
    expect(PREBUILT_TEMPLATES.map((t) => t.id)).toEqual(STARTERS.map((s) => s.id));
    expect(PREBUILT_TEMPLATES).toHaveLength(8);
    expect(new Set(STARTERS.map((s) => s.look))).toEqual(new Set(["classic", "bold"]));
  });

  it("builds fresh ids each time", () => {
    const [a, b] = [PREBUILT_TEMPLATES[0].build(), PREBUILT_TEMPLATES[0].build()];
    expect(a.sections[0].id).not.toBe(b.sections[0].id);
  });
});
