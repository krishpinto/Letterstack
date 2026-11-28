// @vitest-environment jsdom
// The editor's design properties (type scale, fonts, badges, designed
// buttons, ratios, cards, footers). Each one is opt-in: the snapshot tests
// prove documents without them are unchanged; these prove they work.
import { describe, expect, it } from "vitest";
import { compileEmailDocument } from "./compiler";
import {
  createBlock,
  createDocument,
  type EmailBlock,
  type EmailDocument,
} from "./document";
import { sanitizeEmailDocument } from "./sanitize";
import { EDITORIAL_TYPE_SCALE } from "./typography";

function doc(blocks: EmailBlock[], patch: Partial<EmailDocument["settings"]> = {}) {
  const document = createDocument({ blocks });
  document.settings = { ...document.settings, ...patch };
  return document;
}

function block<T extends EmailBlock["type"]>(
  type: T,
  patch: Partial<Extract<EmailBlock, { type: T }>> = {},
): EmailBlock {
  return { ...createBlock(type), ...patch } as EmailBlock;
}

function parse(html: string) {
  return new DOMParser().parseFromString(html, "text/html");
}

describe("type scale", () => {
  it("styles headings and body text from the theme scale", () => {
    const { html } = compileEmailDocument(
      doc(
        [
          block("heading", { text: "<p>Hero</p>", level: 0 }),
          block("paragraph", { body: "<p>Body copy</p>" }),
        ],
        { typeScale: EDITORIAL_TYPE_SCALE },
      ),
    );
    expect(html).toContain(
      "font-size:52px;line-height:1.05;font-weight:400;letter-spacing:-1px;",
    );
    expect(html).toContain("font-size:17px;line-height:1.6;font-weight:400;letter-spacing:0px;");
  });

  it("lets one heading override the size and weight, past 32px", () => {
    const { html } = compileEmailDocument(
      doc([block("heading", { text: "<p>Big</p>", level: 1, fontSize: 64, fontWeight: 300 })]),
    );
    expect(html).toContain("font-size:64px;line-height:1.2;font-weight:300;");
  });

  it("renders a display heading without a scale at the display size", () => {
    const { html } = compileEmailDocument(doc([block("heading", { level: 0 })]));
    expect(html).toContain("font-size:52px;");
  });

  it("keeps rich-text size and weight spans", () => {
    const { html } = compileEmailDocument(
      doc([
        block("paragraph", {
          body: '<p><span style="font-size: 56px; font-weight: 300">Huge</span></p>',
        }),
      ]),
    );
    const span = parse(html).querySelector("td div p span") as HTMLElement;
    expect(span.style.fontSize).toBe("56px");
    expect(span.style.fontWeight).toBe("300");
  });

  it("never fills in a scale for a document that has none", () => {
    const clean = sanitizeEmailDocument(doc([block("paragraph")]));
    expect(clean.settings.typeScale).toBeUndefined();
  });

  it("clamps nonsense scale values", () => {
    const clean = sanitizeEmailDocument(
      doc([], {
        typeScale: {
          ...EDITORIAL_TYPE_SCALE,
          display: { size: 9999, weight: 450, lineHeight: -1, letterSpacing: "x" as unknown as number },
        },
      }),
    );
    expect(clean.settings.typeScale?.display).toEqual({
      size: 120,
      weight: 500,
      lineHeight: 0.8,
      letterSpacing: -1,
    });
  });
});
