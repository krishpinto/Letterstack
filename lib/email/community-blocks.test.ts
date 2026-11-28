// @vitest-environment jsdom
// The blocks the community templates need: progress, agenda, monochrome
// social icons, and the section layout's link colour and stacked buttons.
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  delete process.env.APP_URL;
});

import { compileEmailDocument, compilePlainText } from "./compiler";
import {
  createBlock,
  createDocument,
  createSection,
  insertSection,
  type EmailBlock,
  type EmailDocument,
} from "./document";
import { sanitizeBlock } from "./sanitize";
import { socialIconSize, socialIconSrc } from "./social";

function block<T extends EmailBlock["type"]>(type: T, patch: Partial<Extract<EmailBlock, { type: T }>> = {}) {
  return { ...createBlock(type), ...patch } as EmailBlock;
}

/** A classic (legacy, single-card) email with these blocks. */
function classic(blocks: EmailBlock[]): EmailDocument {
  return createDocument({ blocks });
}

/** The same blocks in a sectioned email. */
function sectioned(blocks: EmailBlock[]): EmailDocument {
  const doc = createDocument({ blocks: [block("paragraph")] });
  return insertSection(doc, 1, createSection(doc, blocks));
}

function parse(html: string) {
  return new DOMParser().parseFromString(html, "text/html");
}

describe("progress block", () => {
  it("draws the bar as a two-cell table filled to the percentage", () => {
    const { html } = compileEmailDocument(
      classic([block("progress", { raised: "£6,820", goal: "£10,000", percent: 68, note: "214 have given", barColor: "#b0264f" })]),
    );
    expect(html).toContain('<td width="68%" bgcolor="#b0264f"');
    expect(html).toContain('<td width="32%"');
    expect(html).toContain("£6,820");
    expect(html).toContain("raised of <strong>£10,000</strong>");
    expect(html).toContain("<strong>68%</strong> &middot; 214 have given");
  });

  it("fills the bar completely at 100% and leaves it empty at 0%", () => {
    const full = compileEmailDocument(classic([block("progress", { percent: 100 })])).html;
    expect(full).toContain('width="100%" bgcolor=');
    expect(full).not.toMatch(/<td width="0%"/);
    const empty = compileEmailDocument(classic([block("progress", { percent: 0 })])).html;
    expect(empty).not.toMatch(/<td width="0%" bgcolor/);
  });

  it("is in the plain-text part", () => {
    const text = compilePlainText(classic([block("progress", { raised: "£3,250", goal: "£5,000", percent: 65, note: "88 people" })]));
    expect(text).toContain("£3,250 raised of £5,000 (65%)\n88 people");
  });

  it("is sanitized: the percentage clamped, colours checked", () => {
    const clean = sanitizeBlock({ ...createBlock("progress"), percent: 250, barColor: "red;background:url(x)", note: 5 });
    expect(clean).toMatchObject({ type: "progress", percent: 100, barColor: undefined, note: "" });
    expect(sanitizeBlock({ ...createBlock("progress"), percent: -4 })).toMatchObject({ percent: 0 });
  });
});

describe("agenda block", () => {
  const items = [
    { id: "a", label: "7:00pm", title: "Welcome", detail: "" },
    { id: "b", label: "7:15pm", title: "Reports", detail: "Chair and treasurer" },
    { id: "c", label: "", title: "", detail: "" },
  ];

  it("writes one row per item with a title, skipping empty ones", () => {
    const { html } = compileEmailDocument(classic([block("agenda", { items, labelColor: "#6d28d9" })]));
    const rows = parse(html).querySelectorAll("table[style*='border-collapse:collapse'] tr");
    expect(rows).toHaveLength(2);
    expect(html).toContain("color:#6d28d9;");
    expect(html).toContain("<strong>Reports</strong><br><span");
  });

  it("drops the label column when no item has a label", () => {
    const { html } = compileEmailDocument(
      classic([block("agenda", { items: [{ id: "a", label: "", title: "Welcome", detail: "" }] })]),
    );
    expect(html).not.toContain('width="76"');
  });

  it("writes nothing for an empty agenda", () => {
    const withAgenda = compileEmailDocument(classic([block("paragraph"), block("agenda", { items: [] })])).html;
    const without = compileEmailDocument(classic([block("paragraph")])).html;
    expect(withAgenda.replace(/id="[^"]*"/g, "")).toBe(without.replace(/id="[^"]*"/g, ""));
  });

  it("is in the plain-text part", () => {
    const text = compilePlainText(classic([block("agenda", { items })]));
    expect(text).toContain("7:00pm  Welcome\n7:15pm  Reports (Chair and treasurer)");
  });

  it("is sanitized: items capped at 40 and made of text", () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ id: `i${i}`, label: i, title: "<b>x</b>", detail: null }));
    const clean = sanitizeBlock({ ...createBlock("agenda"), items: [...many, "junk"] });
    expect(clean?.type === "agenda" && clean.items).toHaveLength(40);
    expect(clean?.type === "agenda" && clean.items[0]).toEqual({ id: "i0", label: "", title: "<b>x</b>", detail: "" });
    // Escaped where it is written.
    const { html } = compileEmailDocument(classic([clean as EmailBlock]));
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
  });
});

describe("social icon styles", () => {
  const link = { id: "1", platform: "facebook" as const, url: "https://example.org" };

  it("serves each style from its own folder at its own size", () => {
    expect(socialIconSrc(link, "https://x.test")).toBe("https://x.test/social/facebook.png");
    expect(socialIconSrc(link, "https://x.test", "dark")).toBe("https://x.test/social/dark/facebook.png");
    expect(socialIconSrc(link, "", "light")).toBe("/social/light/facebook.png");
    expect([socialIconSize(undefined), socialIconSize("dark"), socialIconSize("light")]).toEqual([32, 28, 24]);
  });

  it("keeps a custom icon whatever the style", () => {
    const custom = { id: "2", platform: "custom" as const, url: "https://a.test", iconSrc: "https://a.test/i.png" };
    expect(socialIconSrc(custom, "", "dark")).toBe("https://a.test/i.png");
  });

  it("compiles the chosen style, and the coloured tiles by default", () => {
    const html = (iconStyle?: "dark" | "light") =>
      compileEmailDocument(classic([block("social", { links: [link], ...(iconStyle ? { iconStyle } : {}) })])).html;
    expect(html()).toContain('/social/facebook.png" alt="Facebook" width="32" height="32"');
    expect(html("light")).toContain('/social/light/facebook.png" alt="Facebook" width="24" height="24"');
  });

  it("drops an unknown style", () => {
    expect(sanitizeBlock({ ...createBlock("social"), iconStyle: "neon" })).toMatchObject({ iconStyle: undefined });
  });
});

describe("section layout", () => {
  const linkBody = '<p>See <a href="https://example.org">the plan</a>.</p>';

  it("colours rich-text links with the theme link colour", () => {
    const doc = sectioned([block("paragraph", { body: linkBody })]);
    doc.settings.linkColor = "#2f6b4f";
    expect(compileEmailDocument(doc).html).toContain('<a style="color:#2f6b4f;" href="https://example.org">');
  });

  it("uses the section's text colour for links on a band the link colour would vanish on", () => {
    const doc = sectioned([block("paragraph", { body: linkBody })]);
    doc.settings.linkColor = "#2f6b4f";
    doc.sections[1] = { ...doc.sections[1], backgroundColor: "#1b1a19", textColor: "#ffffff" };
    expect(compileEmailDocument(doc).html).toContain('<a style="color:#ffffff;" href="https://example.org">');
  });

  it("leaves the classic frame's links to the mail client, as before", () => {
    const { html } = compileEmailDocument(classic([block("paragraph", { body: linkBody })]));
    expect(html).toContain('<a href="https://example.org">');
  });

  it("stacks a pair of buttons on phones, full width", () => {
    const pair = block("button", { label: "Donate", href: "https://a.test", secondaryLabel: "Give monthly", secondaryHref: "https://b.test" });
    const { html } = compileEmailDocument(sectioned([pair]));
    expect(html.match(/class="ls-col ls-bcell"/g)).toHaveLength(2);
    expect(html).toContain('class="ls-bgap"');
    expect(html).toContain(".ls-btable { width:100% !important; }");
    expect(html).toContain(".ls-bcell a { display:block !important; }");
    // One button, or the classic frame: unchanged.
    expect(compileEmailDocument(sectioned([block("button", { label: "Go", href: "https://a.test" })])).html).not.toContain("ls-bcell");
    expect(compileEmailDocument(classic([pair])).html).not.toContain("ls-bcell");
  });
});

describe("column labels", () => {
  const cells = (eyebrowSize?: "label") => {
    const columns = block("columns", eyebrowSize ? { eyebrowSize } : {});
    if (columns.type !== "columns") throw new Error();
    columns.columns = columns.columns.map((c) => ({ ...c, eyebrow: "When" }));
    return compileEmailDocument(classic([columns])).html;
  };

  it("keeps the small label byte for byte, and offers a larger spaced one", () => {
    expect(cells()).toContain("font-size:11px;font-weight:700;letter-spacing:0;text-transform:uppercase;");
    expect(cells("label")).toContain("font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase;");
  });

  it("drops an unknown size", () => {
    expect(sanitizeBlock({ ...createBlock("columns"), eyebrowSize: "huge" })).toMatchObject({ eyebrowSize: undefined });
  });
});
