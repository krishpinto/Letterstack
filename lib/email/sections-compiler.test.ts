// @vitest-environment jsdom
// The section layout: full-width bands and inset cards, background images
// with a VML fallback, phone rules, and the unsubscribe line outside any
// section that can be hidden. The classic frame is covered by the snapshots.

import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  delete process.env.APP_URL;
});

import { compileEmailDocument } from "./compiler";
import {
  createBlock,
  createDocument,
  customiseLegacySection,
  type EmailBlock,
  type EmailDocument,
  type EmailSection,
} from "./document";
import { estimateSentBytes, htmlBytes } from "./size";
import { PREBUILT_TEMPLATES } from "./templates";

let ids = 0;
function section(patch: Partial<EmailSection> = {}): EmailSection {
  ids += 1;
  return {
    id: `s${ids}`,
    name: `Section ${ids}`,
    layout: "inset",
    padding: { top: 24, right: 0, bottom: 24, left: 0 },
    radius: 8,
    shadow: false,
    mobile: { visibility: "all" },
    blocks: [{ ...createBlock("paragraph"), body: `<p>Body of ${ids}</p>` } as EmailBlock],
    ...patch,
  };
}

function doc(sections: EmailSection[], settings: Partial<EmailDocument["settings"]> = {}): EmailDocument {
  const base = createDocument();
  return { ...base, settings: { ...base.settings, ...settings }, sections };
}

function parse(html: string) {
  return new DOMParser().parseFromString(html, "text/html");
}

/** The <style> block's rules, parsed the way a browser does. */
function styleRules(html: string): CSSRule[] {
  const source = parse(html).querySelector("style")!.textContent ?? "";
  const style = document.createElement("style");
  style.textContent = source;
  document.head.appendChild(style);
  const rules = [...(style.sheet as CSSStyleSheet).cssRules];
  style.remove();
  return rules;
}

function mediaRules(html: string): string[] {
  const media = styleRules(html).find((r) => r instanceof CSSMediaRule) as CSSMediaRule;
  return [...media.cssRules].map((r) => r.cssText);
}

const IMG = "https://example.com/hero.jpg";

describe("full-width bands", () => {
  it("spans the email with its colour and keeps the content at the content width", () => {
    const { html } = compileEmailDocument(doc([section({ layout: "full", backgroundColor: "#1F4D3A" })]));
    const page = parse(html);
    const band = page.querySelector<HTMLElement>('td[bgcolor="#1F4D3A"]')!;
    expect(band.getAttribute("style")).toContain("background:#1F4D3A;");
    const inner = band.querySelector<HTMLElement>("table")!;
    expect(inner.getAttribute("style")).toContain("max-width:600px");
    // Outlook gets a fixed 600px table.
    expect(band.innerHTML).toContain('<!--[if mso]><table role="presentation" align="center" width="600"');
    // No side gutter: the band's own cell has no padding.
    expect(band.getAttribute("style")).not.toContain("padding");
  });

  it("uses a background image with a colour fallback and VML for Outlook", () => {
    const { html } = compileEmailDocument(
      doc([section({ layout: "full", backgroundColor: "#222222", backgroundImage: { src: IMG, size: "cover", position: "top" } })]),
    );
    const band = parse(html).querySelector<HTMLElement>(`td[background="${IMG}"]`)!;
    expect(band.getAttribute("bgcolor")).toBe("#222222");
    expect(band.getAttribute("style")).toContain(`background:#222222 url('${IMG}') top / cover no-repeat;`);
    expect(html).toContain('style="mso-width-percent:1000;"><v:fill type="frame" src="https://example.com/hero.jpg" color="#222222" />');
    expect(html).toContain("<!--[if gte mso 9]></v:textbox></v:rect><![endif]-->");
  });

  it("falls back to the page colour when a band with an image has none", () => {
    const { html } = compileEmailDocument(
      doc([section({ layout: "full", backgroundImage: { src: IMG, size: "cover", position: "center" } })], { backgroundColor: "#f0ece8" }),
    );
    expect(html).toContain('color="#f0ece8" />');
    expect(parse(html).querySelector(`td[background="${IMG}"]`)!.getAttribute("bgcolor")).toBe("#f0ece8");
  });

  it("can't break out of the CSS url()", () => {
    const src = "https://example.com/a'b(c).jpg";
    const { html } = compileEmailDocument(
      doc([section({ layout: "full", backgroundImage: { src, size: "cover", position: "center" } })]),
    );
    expect(html).toContain("url('https://example.com/a%27b%28c%29.jpg')");
  });
});

describe("inset cards", () => {
  it("draws the card with its fill, radius, border and shadow inside the 12px gutter", () => {
    const { html } = compileEmailDocument(
      doc([section({ backgroundColor: "#FFF8F0", radius: 16, shadow: true, border: { width: 2, style: "dashed", color: "#E5E5E5" } })]),
    );
    const card = parse(html).querySelector<HTMLElement>('table[bgcolor="#FFF8F0"]')!;
    const style = card.getAttribute("style")!;
    expect(style).toContain("border-radius:16px;");
    expect(style).toContain("border:2px dashed #E5E5E5;");
    expect(style).toContain("box-shadow:");
    expect(card.closest("td")!.getAttribute("style")).toContain("padding:0 12px;");
  });

  it("uses the content colour when the card has none, and no shadow unless asked", () => {
    const { html } = compileEmailDocument(doc([section()], { contentColor: "#fafafa" }));
    const card = parse(html).querySelector<HTMLElement>('table[bgcolor="#fafafa"]')!;
    expect(card.getAttribute("style")).not.toContain("box-shadow");
  });

  it("gives a background image a fixed-width VML rect", () => {
    const { html } = compileEmailDocument(
      doc([section({ backgroundImage: { src: IMG, size: "contain", position: "center" } })]),
    );
    expect(html).toContain('style="width:600px;"><v:fill type="frame"');
    expect(parse(html).querySelector(`td[background="${IMG}"]`)!.getAttribute("style")).toContain(
      `url('${IMG}') center / contain no-repeat;`,
    );
  });
});

describe("blocks inside sections", () => {
  it("take the section's text colour unless they set their own", () => {
    const own = { ...createBlock("paragraph"), body: "<p>Own</p>", textColor: "#ff0000" } as EmailBlock;
    const { html } = compileEmailDocument(
      doc([section({ textColor: "#00aa00", blocks: [createBlock("paragraph"), own] })]),
    );
    expect(html).toContain("color:#00aa00;");
    expect(html).toContain("color:#ff0000;");
  });

  it("size Outlook image widths to the section's inner width", () => {
    const image = { ...createBlock("image"), src: "https://example.com/i.jpg", width: 100 } as EmailBlock;
    const { html } = compileEmailDocument(doc([section({ padding: { top: 0, right: 40, bottom: 0, left: 40 }, blocks: [image] })]));
    const img = parse(html).querySelector("img")!;
    expect(img.getAttribute("width")).toBe("520");
    expect(img.getAttribute("style")).toContain("max-width:520px;");
  });

  it("keep raw HTML exactly as written", () => {
    const raw = "<div>\n      <pre>  keep\n    this  </pre>\n   <b>a</b> <i>b</i>\n</div>";
    const block = { ...createBlock("rawHtml"), html: raw } as EmailBlock;
    const { html } = compileEmailDocument(doc([section({ blocks: [block] })]));
    // The sanitizer may normalise the markup; whatever it keeps is not
    // collapsed any further.
    expect(html).toContain("<pre>  keep\n    this  </pre>");
    expect(html).toContain("<b>a</b> <i>b</i>");
    expect(html).not.toContain("\u0000");
  });
});

describe("spacing", () => {
  it("puts the section gap between sections as spacer rows", () => {
    const { html } = compileEmailDocument(doc([section(), section(), section()], { sectionGap: 16 }));
    expect(html.match(/<td height="16" style="height:16px;font-size:0;line-height:0;">&nbsp;<\/td>/g)).toHaveLength(2);
  });

  it("writes no spacer rows without a gap", () => {
    const { html } = compileEmailDocument(doc([section(), section()]));
    expect(html).not.toContain('style="height:0px;');
  });

  it("collapses the indentation between tags", () => {
    const { html } = compileEmailDocument(doc([section(), section()]));
    expect(html).not.toMatch(/>\n {2,}</);
  });
});

describe("phones", () => {
  it("writes rules only for the sections that need them", () => {
    const { html } = compileEmailDocument(doc([section(), section()]));
    expect(mediaRules(html)).toHaveLength(3);
  });

  it("hides a desktop-only section with a class alone", () => {
    const { html } = compileEmailDocument(doc([section({ mobile: { visibility: "desktop" } }), section()]));
    const row = parse(html).querySelector<HTMLElement>("td.ls-hm")!;
    expect(row.getAttribute("style")).not.toContain("display:none");
    expect(mediaRules(html).map((r) => r.replace(/\s+/g, ""))).toContain(".ls-hm{display:none!important;}");
  });

  it("hides a phone-only section inline and drops it for Outlook", () => {
    const { html } = compileEmailDocument(doc([section({ mobile: { visibility: "mobile" } }), section()]));
    const row = parse(html).querySelector<HTMLElement>("td.ls-sm")!;
    expect(row.getAttribute("style")).toContain("display:none;max-height:0;overflow:hidden;mso-hide:all;");
    expect(html).toMatch(/<!--\[if !mso\]><!--><tr><td class="ls-sm"/);
    expect(mediaRules(html).some((r) => r.replace(/\s+/g, "").startsWith(".ls-sm{display:table-cell!important;"))).toBe(true);
  });

  it("applies phone padding, edge to edge and the heading scale", () => {
    const heading = { ...createBlock("heading"), level: 1 } as EmailBlock;
    const sized = { ...createBlock("heading"), level: 1, fontSize: 40 } as EmailBlock;
    const { html } = compileEmailDocument(
      doc([
        section(),
        section({
          blocks: [heading, sized],
          mobile: { visibility: "all", padding: { top: 12, right: 0, bottom: 12, left: 0 }, edgeToEdge: true, headingScale: 0.75 },
        }),
      ]),
    );
    const rules = mediaRules(html).map((r) => r.replace(/\s+/g, ""));
    expect(rules).toContain(".ls-p12-0-12-0{padding:12px0px12px0px!important;}");
    expect(rules).toContain(".ls-e{padding-left:0!important;padding-right:0!important;}");
    expect(rules).toContain(".ls-c{border-radius:0!important;}");
    // Classic H1 is 32px; three quarters of it.
    expect(rules).toContain(".ls-h75.ls-t-h1{font-size:24px!important;}");
    const page = parse(html);
    expect(page.querySelector("td.ls-h75.ls-e table.ls-c td.ls-p12-0-12-0")).not.toBeNull();
    // A heading with its own size keeps it.
    expect(page.querySelectorAll(".ls-t-h1")).toHaveLength(1);
  });

  it("parses: every rule survives, so one typo can't drop the rest", () => {
    const sections = Array.from({ length: 30 }, (_, i) =>
      section({
        layout: i % 2 ? "full" : "inset",
        mobile: {
          visibility: (["all", "desktop", "mobile"] as const)[i % 3],
          // Every section a different phone padding: the worst case.
          padding: { top: i, right: 0, bottom: i, left: 0 },
          edgeToEdge: true,
          headingScale: i % 2 ? 0.85 : 0.75,
        },
      }),
    );
    const { html } = compileEmailDocument(doc(sections));
    const source = parse(html).querySelector("style")!.textContent!;
    const written = (source.match(/\{/g) ?? []).length - 1; // less the @media block
    expect(mediaRules(html)).toHaveLength(written);
    // Gmail drops a whole <style> block that is too large.
    expect(htmlBytes(source)).toBeLessThan(8 * 1024);
  });
});

describe("the unsubscribe line", () => {
  function unsubscribeLink(html: string) {
    return [...parse(html).querySelectorAll("a")].find((a) => a.getAttribute("href") === "{{unsubscribe_url}}")!;
  }

  it("is never inside a section that can be hidden", () => {
    for (const visibility of ["desktop", "mobile"] as const) {
      for (const layout of ["inset", "full"] as const) {
        const footer = { ...createBlock("footer"), backgroundColor: "#111111" } as EmailBlock;
        const { html } = compileEmailDocument(doc([section(), section({ layout, blocks: [footer], mobile: { visibility } })]));
        let node: Element | null = unsubscribeLink(html);
        while (node) {
          expect(node.className ?? "").not.toMatch(/ls-hm|ls-sm/);
          expect(node.getAttribute("style") ?? "").not.toContain("display:none");
          node = node.parentElement;
        }
        expect(html.indexOf("{{unsubscribe_url}}")).toBeGreaterThan(html.lastIndexOf("<!--<![endif]-->") * (visibility === "mobile" ? 1 : 0));
      }
    }
  });

  it("closes the last card when that card is always shown", () => {
    const { html } = compileEmailDocument(doc([section({ layout: "full" }), section({ backgroundColor: "#fefefe" })]));
    expect(unsubscribeLink(html).closest('table[bgcolor="#fefefe"]')).not.toBeNull();
  });

  it("is its own row after a full-width last section", () => {
    const { html } = compileEmailDocument(doc([section(), section({ layout: "full", backgroundColor: "#123123" })]));
    expect(unsubscribeLink(html).closest('td[bgcolor="#123123"]')).toBeNull();
  });
});

describe("size", () => {
  it("keeps a designed eight-section email well under Gmail's clip", () => {
    const blocks = (): EmailBlock[] => [
      { ...createBlock("heading"), level: 1 } as EmailBlock,
      createBlock("paragraph"),
      { ...createBlock("button"), href: "https://example.com/a" } as EmailBlock,
      createBlock("columns"),
    ];
    const sections = Array.from({ length: 8 }, (_, i) =>
      section({
        layout: i % 2 ? "inset" : "full",
        backgroundColor: "#f5f5f5",
        backgroundImage: i < 2 ? { src: IMG, size: "cover", position: "center" } : undefined,
        mobile: { visibility: "all", padding: { top: 16, right: 0, bottom: 16, left: 0 } },
        blocks: blocks(),
      }),
    );
    const { html } = compileEmailDocument(doc(sections));
    expect(htmlBytes(html)).toBeLessThan(60 * 1024);
    expect(estimateSentBytes(html)).toBeLessThan(80 * 1024);
  });
});

describe("customising a migrated email", () => {
  it.each(PREBUILT_TEMPLATES.map((t) => [t.id, t.build] as const))(
    "%s keeps every block and the unsubscribe line",
    (_, build) => {
      const legacy = build();
      const classic = compileEmailDocument(legacy);
      const customised = compileEmailDocument(customiseLegacySection(legacy));
      expect(customised.html).not.toBe(classic.html);
      expect(customised.text).toBe(classic.text);
      const count = (html: string) => parse(html).querySelectorAll("a, img, h1, h2, h3").length;
      expect(count(customised.html)).toBe(count(classic.html));
      // Same card colour, radius and shadow as the classic frame.
      const s = legacy.settings;
      expect(customised.html).toContain(`background:${s.contentColor};border-radius:${s.radius}px;overflow:hidden;`);
    },
  );
});
