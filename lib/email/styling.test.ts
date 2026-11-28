// @vitest-environment jsdom
// The editor's design properties (type scale, fonts, badges, designed
// buttons, ratios, cards, footers). Each one is opt-in: the snapshot tests
// prove documents without them are unchanged; these prove they work.
import { describe, expect, it } from "vitest";
import { compileEmailDocument } from "./compiler";
import {
  allBlocks,
  applyColumnRatio,
  columnRatioLabel,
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

describe("fonts", () => {
  const INTER = "Inter, Arial, Helvetica, sans-serif";
  const PLAYFAIR = "'Playfair Display', Georgia, 'Times New Roman', serif";

  it("adds no font stylesheet when only web-safe fonts are used", () => {
    const { html } = compileEmailDocument(doc([block("heading")]));
    expect(html).not.toContain("fonts.googleapis.com");
  });

  it("links the web fonts in use, hidden from Outlook", () => {
    const { html } = compileEmailDocument(
      doc([block("heading")], { fontFamily: INTER, headingFontFamily: PLAYFAIR }),
    );
    expect(html).toContain(
      '<!--[if !mso]><!--><link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&amp;family=Playfair+Display:wght@400;500;600;700;800;900&amp;display=swap" rel="stylesheet" type="text/css"><!--<![endif]-->',
    );
  });

  it("uses the heading font for headings and the body font for body text", () => {
    const { html } = compileEmailDocument(
      doc(
        [block("heading", { text: "<p>Title</p>" }), block("paragraph", { body: "<p>Copy</p>" })],
        { fontFamily: INTER, headingFontFamily: PLAYFAIR },
      ),
    );
    const page = parse(html);
    const [heading, body] = [...page.querySelectorAll<HTMLElement>("td > div")];
    expect(heading.style.fontFamily).toContain("Playfair Display");
    expect(body.style.fontFamily).toContain("Inter");
  });

  it("lets one heading pick its own font, and links it", () => {
    const { html } = compileEmailDocument(
      doc([block("heading", { fontFamily: "Lora, Georgia, 'Times New Roman', serif" })]),
    );
    expect(html).toContain("family=Lora");
    expect(html).toContain("font-family:Lora, Georgia, &#039;Times New Roman&#039;, serif;");
  });

  it("drops a font list that could escape its declaration", () => {
    const clean = sanitizeEmailDocument(
      doc([block("heading", { fontFamily: "Arial;background:url(x)" })], {
        headingFontFamily: "x;color:red",
      }),
    );
    expect(clean.settings.headingFontFamily).toBeUndefined();
    expect((allBlocks(clean)[0] as { fontFamily?: string }).fontFamily).toBeUndefined();
  });
});

describe("two-tone headlines", () => {
  const TWO_TONE = '<p>Spring <span style="color: rgb(224, 92, 58);">season</span> opens</p>';

  it.each([
    ["heading", block("heading", { text: TWO_TONE, level: 0 })],
    ["text section", block("text", { heading: TWO_TONE })],
    ["article card", block("articleCard", { headline: TWO_TONE })],
  ])("keeps a coloured word in a %s headline", (_name, b) => {
    const { html } = compileEmailDocument(doc([b], { typeScale: EDITORIAL_TYPE_SCALE }));
    const span = [...parse(html).querySelectorAll<HTMLElement>("span")].find(
      (el) => el.textContent === "season",
    );
    expect(span?.style.color).toBe("rgb(224, 92, 58)");
    // The rest of the headline keeps the block colour.
    expect(span?.parentElement?.textContent).toContain("Spring");
  });

  it("keeps a coloured word in a column heading", () => {
    const columns = block("columns") as Extract<EmailBlock, { type: "columns" }>;
    columns.columns[0].heading = TWO_TONE;
    const { html } = compileEmailDocument(doc([columns]));
    expect(html).toContain('<span style="color: rgb(224, 92, 58);">season</span>');
  });

  it("keeps a coloured word in a multi-line heading", () => {
    const { html } = compileEmailDocument(
      doc([block("heading", { text: `<p>Line one</p>${TWO_TONE}` })]),
    );
    expect(html).toContain('<span style="color: rgb(224, 92, 58);">season</span>');
  });
});

describe("badge block", () => {
  it("renders a pill cell with its own colours, radius and alignment", () => {
    const { html, text } = compileEmailDocument(
      doc([
        block("badge", {
          text: "Members only",
          pillColor: "#0F3D2E",
          pillTextColor: "#F5E6C8",
          radius: 999,
          size: "lg",
          align: "center",
        }),
      ]),
    );
    const cell = parse(html).querySelector<HTMLElement>("td[bgcolor]")!;
    expect(cell.textContent).toBe("Members only");
    expect(cell.getAttribute("bgcolor")).toBe("#0F3D2E");
    expect(cell.style.borderRadius).toBe("999px");
    expect(cell.style.color).toBe("rgb(245, 230, 200)");
    expect(cell.style.fontSize).toBe("14px");
    expect(cell.style.textTransform).toBe("uppercase");
    expect(cell.closest("table")?.getAttribute("align")).toBe("center");
    expect(text).toContain("Members only");
  });

  it("defaults to the theme accent and leaves an empty badge out", () => {
    const { html } = compileEmailDocument(
      doc([block("badge"), block("badge", { text: "  " })], { accentColor: "#123456" }),
    );
    expect(html.match(/bgcolor="#123456"/g)).toHaveLength(1);
  });

  it("escapes the label", () => {
    const { html } = compileEmailDocument(doc([block("badge", { text: "<b>x</b>" })]));
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
  });

  it("draws a text-section eyebrow as a pill only when asked", () => {
    const plain = compileEmailDocument(doc([block("text", { eyebrow: "Issue 4" })])).html;
    const pill = compileEmailDocument(
      doc([block("text", { eyebrow: "Issue 4", eyebrowStyle: "badge" })]),
    ).html;
    expect(plain).not.toContain("border-radius:999px");
    expect(pill).toContain("border-radius:999px");
  });

  it("sanitizes badge colours", () => {
    const clean = sanitizeEmailDocument(
      doc([block("badge", { pillColor: "red;x:y", pillTextColor: "#fff" })]),
    );
    expect(allBlocks(clean)[0]).toMatchObject({ pillColor: undefined, pillTextColor: "#fff" });
  });
});

describe("designed buttons", () => {
  it("keeps theme buttons on the theme renderer, without VML", () => {
    const { html } = compileEmailDocument(doc([block("button", { label: "Go", href: "https://example.com" })]));
    expect(html).not.toContain("v:roundrect");
  });

  it("draws a pill in VML for Outlook and as a padded link elsewhere", () => {
    const { html } = compileEmailDocument(
      doc([
        block("button", {
          label: "Join the club",
          href: "https://example.com/join",
          shape: "pill",
          size: "lg",
          icon: "arrow",
          buttonColor: "#0F3D2E",
          buttonTextColor: "#F5E6C8",
        }),
      ]),
    );
    // VML lives in an MSO conditional so only Outlook parses it.
    const vml = html.match(/<!--\[if mso\]>\s*<v:roundrect[\s\S]*?<\/v:roundrect>\s*<!\[endif\]-->/)?.[0];
    expect(vml).toBeDefined();
    expect(vml).toContain('href="https://example.com/join"');
    expect(vml).toContain('arcsize="50%"');
    expect(vml).toContain('fillcolor="#0F3D2E"');
    expect(vml).toContain("height:60px;"); // round(18px * 1.2) + 2 * 18px padding + 2px border
    expect(vml).toContain("Join the club&nbsp;&rarr;</center>");

    const link = parse(html).querySelector<HTMLAnchorElement>('a[href="https://example.com/join"]')!;
    expect(link.style.borderRadius).toBe("999px");
    expect(link.style.background).toContain("rgb(15, 61, 46)");
    expect(link.style.padding).toBe("18px 34px");
    expect(link.textContent).toBe("Join the club →");
  });

  it("uses the content width for a full-width VML button", () => {
    const { html } = compileEmailDocument(
      doc([block("button", { label: "RSVP", shape: "rounded", fullWidth: true })], {
        maxWidth: 600,
        padding: 24,
      }),
    );
    expect(html).toContain("width:552px;");
    expect(html).toMatch(/arcsize="\d+%"/);
  });

  it("colours the second button independently", () => {
    const { html } = compileEmailDocument(
      doc([
        block("button", {
          secondaryLabel: "Details",
          secondaryHref: "https://example.com/d",
          secondaryVariant: "secondary",
          secondaryButtonColor: "#ffeecc",
          shape: "square",
        }),
      ]),
    );
    expect(html).toContain('fillcolor="#ffeecc"');
    expect(html).toContain('arcsize="0%"');
  });

  it("drops unknown shapes and bad colours", () => {
    const clean = sanitizeEmailDocument(
      doc([block("button", { shape: "blob" as never, buttonColor: "url(x)", icon: "star" as never })]),
    );
    expect(allBlocks(clean)[0]).toMatchObject({ shape: undefined, buttonColor: undefined, icon: undefined });
  });
});

describe("unequal columns", () => {
  type Columns = Extract<EmailBlock, { type: "columns" }>;
  const columns = (patch: Partial<Columns> = {}) => block("columns", patch) as Columns;

  it("applies a ratio, keeping existing cell content", () => {
    const start = columns();
    start.columns[0].heading = "<p>Kept</p>";
    const next = applyColumnRatio(start, [1, 2, 1]);
    expect(next.columns.map((c) => c.width)).toEqual([1, 2, 1]);
    expect(next.columns[0].heading).toBe("<p>Kept</p>");
    expect(next.columns[0].id).toBe(start.columns[0].id);
    expect(columnRatioLabel(next)).toBe("1:2:1");
    expect(columnRatioLabel(applyColumnRatio(next, [2, 1]))).toBe("2:1");
  });

  it("writes each column's share on desktop and stacks them on phones", () => {
    const { html } = compileEmailDocument(doc([applyColumnRatio(columns(), [1, 2])]));
    const cells = [...parse(html).querySelectorAll<HTMLElement>("td.ls-col")];
    // 552px of content less one 12px gap, shared 1:2.
    expect(cells.map((td) => td.getAttribute("width"))).toEqual(["32.6%", "65.2%"]);
    // Stacking uses the media query every email already has.
    expect(html).toContain(".ls-col { display:block !important; width:100% !important;");
    expect(html).not.toContain(".ls-col.ls-row.ls-w");
  });

  it("keeps the ratio on phones when the row stays side by side", () => {
    const { html } = compileEmailDocument(
      doc([applyColumnRatio(columns({ mobile: "row" }), [1, 2])]),
    );
    expect(html).toContain(".ls-col.ls-row.ls-w32-6 { width:32.6% !important; }");
    expect(html).toContain(".ls-col.ls-row.ls-w65-2 { width:65.2% !important; }");
    expect(html).toContain('class="ls-col ls-row ls-w65-2"');
  });

  it("leaves room for the gap between columns on desktop", () => {
    for (const widths of [[1, 1], [1, 2], [1, 1, 1], [1, 1, 1, 1]]) {
      const block = applyColumnRatio(columns({ gap: 16 }), widths);
      const { html } = compileEmailDocument(doc([block]));
      const row = parse(html).querySelector("td.ls-col")!.parentElement!;
      const percents = [...row.querySelectorAll<HTMLElement>("td.ls-col")].map((td) =>
        parseFloat(td.getAttribute("width")!),
      );
      const gaps = [...row.querySelectorAll<HTMLElement>("td.ls-gap")];
      expect(gaps).toHaveLength(widths.length - 1);
      expect(gaps.every((td) => td.getAttribute("width") === "16")).toBe(true);
      // What the columns leave over is at least the gaps' pixels.
      const leftover = 552 * (1 - percents.reduce((a, b) => a + b, 0) / 100);
      expect(leftover).toBeGreaterThanOrEqual(16 * gaps.length - 1);
    }
  });

  it("keeps the gap between columns when they stack on phones", () => {
    const { html } = compileEmailDocument(doc([columns({ gap: 20 })]));
    const gap = parse(html).querySelector<HTMLElement>("td.ls-gap")!;
    expect(gap.className).toBe("ls-gap ls-cgap");
    expect(gap.getAttribute("style")).toContain("height:20px;");
    expect(html).toContain(".ls-gap.ls-cgap { display:block !important; width:auto !important; }");
  });

  it("keeps the gap between columns that stay in a row on phones", () => {
    const { html } = compileEmailDocument(doc([columns({ gap: 20, mobile: "row" })]));
    expect(parse(html).querySelector("td.ls-gap")!.className).toBe("ls-gap ls-cgap-row");
    expect(html).toContain(".ls-gap.ls-cgap-row { display:table-cell !important; }");
    expect(html).not.toContain(".ls-gap.ls-cgap {");
  });

  it("writes no gap rules for columns without a gap", () => {
    const { html } = compileEmailDocument(doc([columns({ gap: 0 })]));
    expect(html).not.toContain("ls-cgap");
  });

  it("adds no rules for an equal row", () => {
    const { html } = compileEmailDocument(doc([columns({ mobile: "row" })]));
    expect(html).not.toContain("ls-w50");
  });
});

describe("article cards", () => {
  it("stacks on phones with the image first, whichever side it is on", () => {
    for (const imagePosition of ["left", "right"] as const) {
      const { html } = compileEmailDocument(doc([block("articleCard", { imagePosition })]));
      const row = parse(html).querySelector("td.ls-card-img")!.parentElement!;
      const cells = [...row.children].map((td) => td.className);
      // Source order is what a phone stacks: image, gutter, text.
      expect(cells).toEqual(["ls-col ls-card-img", "ls-gap", "ls-col ls-card-text"]);
      // Image on the right: an rtl row keeps it on the right on desktop.
      expect(row.closest("table")!.getAttribute("dir")).toBe(imagePosition === "right" ? "rtl" : null);
    }
    const { html } = compileEmailDocument(doc([block("articleCard")]));
    expect(html).toContain(".ls-col.ls-card-img { padding:0 0 16px 0 !important; }");
  });

  it("adds no card rules to an email without cards", () => {
    const { html } = compileEmailDocument(doc([block("paragraph")]));
    expect(html).not.toContain("ls-card");
  });

  it("frames the card when it is styled", () => {
    const { html } = compileEmailDocument(
      doc(
        [
          block("articleCard", {
            cardBackground: "#FFF8EE",
            cardBorderColor: "#E8DCC8",
            cardRadius: 16,
            cardPadding: 20,
            imageRadius: 12,
          }),
        ],
        { maxWidth: 600, padding: 24 },
      ),
    );
    const frame = parse(html).querySelector<HTMLTableElement>('table[bgcolor="#FFF8EE"]')!;
    expect(frame.style.borderRadius).toBe("16px");
    expect(frame.style.border).toBe("1px solid rgb(232, 220, 200)");
    expect((frame.querySelector("td") as HTMLElement).style.padding).toBe("20px");
    const img = frame.querySelector("img")!;
    expect(img.style.borderRadius).toBe("12px");
    // Outlook width: (552 content - 40 padding - 2 border - 16 gutter) * 40%.
    expect(img.getAttribute("width")).toBe("197");
  });
});

describe("designed footer", () => {
  const unsubscribeLink = (html: string) =>
    parse(html).querySelector<HTMLAnchorElement>('a[href="{{unsubscribe_url}}"]');

  it("always ends with exactly one working unsubscribe link", () => {
    for (const blocks of [
      [],
      [block("paragraph")],
      [block("footer")],
      [block("footer", { backgroundColor: "#0F3D2E", textColor: "#F5E6C8", linkColor: "#E8B04A", align: "left" })],
    ]) {
      const { html, text } = compileEmailDocument(doc(blocks));
      expect(html.match(/\{\{unsubscribe_url\}\}/g)).toHaveLength(1);
      expect(unsubscribeLink(html)?.hasAttribute("ses:no-track")).toBe(true);
      expect(text).toContain("To unsubscribe: {{unsubscribe_url}}");
    }
  });

  it("gives the unsubscribe line the footer's band, colours and alignment", () => {
    const { html } = compileEmailDocument(
      doc([
        block("footer", {
          companyName: "Northfield Tennis Club",
          address: "1 Court Lane",
          backgroundColor: "#0F3D2E",
          textColor: "#F5E6C8",
          linkColor: "#E8B04A",
          align: "left",
        }),
      ]),
    );
    const link = unsubscribeLink(html)!;
    expect(link.style.color).toBe("rgb(232, 176, 74)");
    const cell = link.closest("td")!;
    expect(cell.getAttribute("bgcolor")).toBe("#0F3D2E");
    expect(cell.getAttribute("align")).toBe("left");
    expect((link.parentElement as HTMLElement).style.color).toBe("rgb(245, 230, 200)");
    // The address is still there.
    expect(html).toContain("1 Court Lane");
  });

  it("leaves an unstyled footer and its grey unsubscribe line as they were", () => {
    const { html } = compileEmailDocument(doc([block("footer")]));
    expect(unsubscribeLink(html)!.getAttribute("style")).toBe("color:#999999;text-decoration:underline;");
  });

  it("sanitizes footer styling", () => {
    const clean = sanitizeEmailDocument(
      doc([block("footer", { linkColor: "red;x:1", align: "middle" as never })]),
    );
    expect(allBlocks(clean)[0]).toMatchObject({ linkColor: undefined, align: "left" });
  });
});
