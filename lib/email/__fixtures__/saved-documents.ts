// Documents shaped the way older versions of the editor saved them. They are
// literal JSON on purpose: built from createBlock() they would silently move
// whenever a factory default changes, and the point of the snapshot tests is
// to notice when a stored document starts compiling differently.
//
// Placeholder content only — this repo is public.

import type { EmailDocumentV1 } from "../document";

/**
 * An early document: settings from before the button and shadow tokens
 * existed, a footer that still carries unsubscribeText, and a columns block
 * whose cells hold real blocks instead of preset content.
 */
const legacyNewsletter = {
  id: "fixture-legacy-newsletter",
  name: "Spring newsletter",
  subject: "What happened this spring",
  fromName: "Example Club",
  fromEmail: "news@example.com",
  updatedAt: "2026-03-01T10:00:00.000Z",
  settings: {
    previewText: "Three updates and a date for your diary.",
    backgroundColor: "#f0ece8",
    contentColor: "#ffffff",
    accentColor: "#2E7D5B",
    textColor: "#1a1a1a",
    fontFamily: "Georgia, 'Times New Roman', serif",
    maxWidth: 600,
    padding: 24,
    radius: 8,
  },
  blocks: [
    {
      id: "t1",
      type: "text",
      eyebrow: "Spring issue",
      heading: "<p>Hello from the <span style=\"color: #2E7D5B\">club</span></p>",
      body: "<p>Here is what we have been up to.</p><ul><li>New courts</li><li>New coaches</li></ul>",
      align: "left",
    },
    {
      id: "c1",
      type: "columns",
      columns: [
        {
          id: "c1a",
          width: 1,
          blocks: [
            { id: "c1a-h", type: "heading", text: "<p>Courts</p>", level: 3, align: "left" },
            { id: "c1a-p", type: "paragraph", body: "<p>Resurfaced in April.</p>", align: "left" },
          ],
        },
        {
          id: "c1b",
          width: 2,
          blocks: [
            { id: "c1b-h", type: "heading", text: "<p>Coaching</p>", level: 3, align: "left" },
            { id: "c1b-i", type: "image", src: "https://placehold.co/300x200", alt: "Coach", width: 100 },
          ],
        },
      ],
    },
    {
      id: "b1",
      type: "button",
      label: "Book a court",
      href: "example.com/book",
      align: "center",
    },
    {
      id: "f1",
      type: "footer",
      companyName: "Example Club",
      address: "1 Example Road, Example Town",
      unsubscribeText: "Unsubscribe from these emails",
    },
  ],
} as unknown as EmailDocumentV1;

/** Every block type, with the per-block styling the inspector offers. */
const kitchenSink = {
  id: "fixture-kitchen-sink",
  name: "Product update",
  subject: "Everything new this month",
  fromName: "Example Co",
  fromEmail: "hello@example.com",
  updatedAt: "2026-06-12T09:30:00.000Z",
  settings: {
    previewText: "",
    backgroundColor: "#eef2f7",
    contentColor: "#ffffff",
    accentColor: "#1F3A5F",
    linkColor: "#0E7C7B",
    textColor: "#1f2933",
    fontFamily: "'Trebuchet MS', Tahoma, sans-serif",
    maxWidth: 640,
    padding: 32,
    radius: 12,
    shadowEnabled: false,
    shadowColor: "#000000",
    shadowOpacity: 10,
    shadowBlur: 28,
    shadowSpread: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 14,
    buttonBackgroundColor: "#1F3A5F",
    buttonTextColor: "#ffffff",
    secondaryButtonBackgroundColor: "#ffffff",
    secondaryButtonTextColor: "#1F3A5F",
    buttonRadius: 20,
    buttonPaddingY: 12,
    buttonPaddingX: 22,
    buttonFontSize: 16,
  },
  blocks: [
    { id: "lg", type: "logo", src: "https://placehold.co/120x40", alt: "Example Co", width: 30, align: "left", href: "https://example.com" },
    { id: "im", type: "image", src: "https://placehold.co/600x300", alt: "Hero", width: 100, href: "https://example.com/hero" },
    { id: "h1", type: "heading", text: "<p>Big <span style=\"color: #0E7C7B\">news</span> today</p>", level: 1, align: "center" },
    { id: "h2", type: "heading", text: "<p>First line</p><p>Second line</p>", level: 2, align: "left", backgroundColor: "#f5f5f5", paddingTop: 8, paddingBottom: 8 },
    { id: "h3", type: "heading", text: "<p>Small heading</p>", level: 3, align: "right", textColor: "#555555" },
    {
      id: "pa",
      type: "paragraph",
      body: "<p>Regular <strong>bold</strong> <a href=\"https://example.com\">link</a>.</p><h2>Inline h2</h2><h3>Inline h3</h3><blockquote><p>Quote</p></blockquote><ol><li>One</li></ol><p><span style=\"font-size: 24px\">Big text</span></p>",
      align: "left",
    },
    { id: "bt", type: "button", label: "Primary", href: "https://example.com", align: "left", variant: "primary", secondaryLabel: "Secondary", secondaryHref: "https://example.com/2", secondaryVariant: "secondary" },
    { id: "bf", type: "button", label: "Stretched", href: "https://example.com", align: "left", variant: "secondary", fullWidth: true },
    { id: "dv", type: "divider" },
    { id: "sp", type: "spacer", height: 32 },
    {
      id: "co",
      type: "columns",
      gap: 12,
      borderStyle: "solid",
      borderColor: "#dddddd",
      borderRadius: 8,
      valign: "middle",
      mobile: "stack-reverse",
      cellPadding: 16,
      columnBackgroundColor: "#fafafa",
      columns: [
        { id: "co1", width: 1, eyebrow: "One", heading: "<p>Left</p>", body: "<p>Left body</p>", imageSrc: "https://placehold.co/200", imageAlt: "Left", linkLabel: "More", linkUrl: "https://example.com/l", showImage: true, showCta: true, blocks: [] },
        { id: "co2", width: 1, eyebrow: "", heading: "<p>Right</p>", body: "<p>Right body</p>", imageSrc: "", imageAlt: "Right", linkLabel: "", linkUrl: "", showImage: true, showCta: false, blocks: [] },
      ],
    },
    {
      id: "cr",
      type: "columns",
      gap: 8,
      borderStyle: "none",
      borderColor: "#e5e5e5",
      borderRadius: 6,
      valign: "top",
      mobile: "row",
      cellPadding: 8,
      columns: [
        { id: "cr1", width: 1, heading: "<p>A</p>", body: "<p>a</p>", imageSrc: "", imageAlt: "", linkLabel: "", linkUrl: "", showImage: false, showCta: false, blocks: [] },
        { id: "cr2", width: 1, heading: "<p>B</p>", body: "<p>b</p>", imageSrc: "", imageAlt: "", linkLabel: "", linkUrl: "", showImage: false, showCta: false, blocks: [] },
        { id: "cr3", width: 1, heading: "<p>C</p>", body: "<p>c</p>", imageSrc: "", imageAlt: "", linkLabel: "", linkUrl: "", showImage: false, showCta: false, blocks: [] },
      ],
    },
    { id: "al", type: "articleCard", headline: "<p>Left image</p>", body: "<p>Story.</p>", imageSrc: "https://placehold.co/280x180", imageAlt: "Story", imagePosition: "left", showCta: true, ctaStyle: "button", linkUrl: "https://example.com/s", linkLabel: "Read" },
    { id: "ar", type: "articleCard", headline: "<p>Right image</p>", body: "<p>Story.</p>", imageSrc: "https://placehold.co/280x180", imageAlt: "Story", imagePosition: "right", showCta: true, ctaStyle: "link", linkUrl: "https://example.com/r", linkLabel: "" },
    { id: "rh", type: "rawHtml", label: "Custom", html: "<table><tr><td style=\"padding:4px\">Cell</td></tr></table>", text: "Cell" },
    { id: "vd", type: "video", url: "https://example.com/video", caption: "Watch the demo" },
    {
      id: "so",
      type: "social",
      align: "center",
      links: [
        { id: "s1", platform: "instagram", url: "https://instagram.com/example" },
        { id: "s2", platform: "custom", url: "https://example.com", iconSrc: "https://placehold.co/64", label: "Website" },
        { id: "s3", platform: "facebook", url: "" },
      ],
    },
    { id: "ft", type: "footer", companyName: "Example Co", address: "2 Example Street" },
  ],
} as unknown as EmailDocumentV1;

/**
 * A footer that had the generic block colours applied from "Block styling",
 * which older footers ignored for their text.
 */
const styledFooterLegacy = {
  id: "fixture-styled-footer",
  name: "Event invite",
  subject: "You're invited",
  fromName: "Example Events",
  fromEmail: "events@example.com",
  updatedAt: "2026-08-20T15:00:00.000Z",
  settings: {
    previewText: "Doors open at 7.",
    backgroundColor: "#111111",
    contentColor: "#1b1b1b",
    accentColor: "#D97706",
    linkColor: "#D97706",
    textColor: "#f5f5f5",
    fontFamily: "Verdana, Geneva, sans-serif",
    maxWidth: 560,
    padding: 20,
    radius: 0,
    shadowEnabled: true,
    shadowColor: "#000000",
    shadowOpacity: 20,
    shadowBlur: 40,
    shadowSpread: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 10,
    buttonBackgroundColor: "#D97706",
    buttonTextColor: "#111111",
    secondaryButtonBackgroundColor: "#1b1b1b",
    secondaryButtonTextColor: "#D97706",
    buttonRadius: 0,
    buttonPaddingY: 16,
    buttonPaddingX: 24,
    buttonFontSize: 14,
  },
  blocks: [
    { id: "t", type: "text", eyebrow: "", heading: "<p>Late night social</p>", body: "<p>Friday, 7pm.</p>", align: "center" },
    { id: "b", type: "button", label: "RSVP", href: "mailto:events@example.com", align: "center", variant: "primary" },
    { id: "f", type: "footer", companyName: "Example Events", address: "3 Example Lane", backgroundColor: "#000000", textColor: "#bbbbbb" },
  ],
} as unknown as EmailDocumentV1;

export const SAVED_DOCUMENT_FIXTURES: { id: string; document: EmailDocumentV1 }[] = [
  { id: "legacy-newsletter", document: legacyNewsletter },
  { id: "kitchen-sink", document: kitchenSink },
  { id: "styled-footer-legacy", document: styledFooterLegacy },
];
