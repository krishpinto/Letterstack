// v2 documents that use sections, as literal JSON so the snapshot notices
// any change to the section layout. Placeholder content only — this repo is
// public.

import type { EmailDocument } from "../document";

const PHOTO = "https://images.unsplash.com/photo-1497215728101-856f4ea42174?w=1200&q=80&auto=format&fit=crop";

const settings = {
  previewText: "Three things this month, and a date for your diary.",
  backgroundColor: "#f0ece8",
  contentColor: "#ffffff",
  accentColor: "#2E7D5B",
  linkColor: "#2E7D5B",
  textColor: "#1a1a1a",
  fontFamily: "Arial, Helvetica, sans-serif",
  maxWidth: 600,
  padding: 24,
  radius: 10,
  shadowEnabled: true,
  shadowColor: "#000000",
  shadowOpacity: 10,
  shadowBlur: 28,
  shadowSpread: 0,
  shadowOffsetX: 0,
  shadowOffsetY: 14,
  buttonBackgroundColor: "#2E7D5B",
  buttonTextColor: "#ffffff",
  secondaryButtonBackgroundColor: "#ffffff",
  secondaryButtonTextColor: "#2E7D5B",
  buttonRadius: 6,
  buttonPaddingY: 14,
  buttonPaddingX: 18,
  buttonFontSize: 15,
  sectionGap: 16,
};

const zero = { top: 0, right: 0, bottom: 0, left: 0 };

/** A club newsletter: a photo hero band, cards, a dark stats band, a footer. */
const showcase = {
  version: 2,
  id: "fixture-sections-showcase",
  name: "Club newsletter",
  subject: "This month at the club",
  fromName: "Example Club",
  fromEmail: "news@example.com",
  updatedAt: "2026-11-29T10:00:00.000Z",
  settings,
  sections: [
    {
      id: "hero",
      name: "Hero",
      layout: "full",
      backgroundColor: "#1F4D3A",
      backgroundImage: { src: PHOTO, size: "cover", position: "center" },
      textColor: "#ffffff",
      padding: { top: 48, right: 0, bottom: 40, left: 0 },
      radius: 0,
      shadow: false,
      mobile: { visibility: "all", padding: { top: 28, right: 0, bottom: 24, left: 0 }, headingScale: 0.85 },
      blocks: [
        { id: "h-badge", type: "badge", text: "November", align: "left", radius: 999, size: "sm", uppercase: true, pillColor: "#ffffff", pillTextColor: "#1F4D3A" },
        { id: "h-title", type: "heading", text: "<p>A busy month on the courts</p>", level: 0, align: "left" },
        { id: "h-copy", type: "paragraph", body: "<p>New coaches, resurfaced courts and the winter league draw.</p>", align: "left" },
        { id: "h-cta", type: "button", label: "See the fixtures", href: "https://example.com/fixtures", align: "left", variant: "primary", buttonColor: "#ffffff", buttonTextColor: "#1F4D3A", shape: "pill" },
      ],
    },
    {
      id: "letter",
      name: "Letter from the chair",
      layout: "inset",
      padding: { top: 8, right: 0, bottom: 8, left: 0 },
      radius: 10,
      shadow: true,
      mobile: { visibility: "all", edgeToEdge: true },
      blocks: [
        { id: "l-h", type: "heading", text: "<p>From the chair</p>", level: 2, align: "left" },
        { id: "l-p", type: "paragraph", body: "<p>Thank you to everyone who helped at the open day. We signed up <strong>forty</strong> new members.</p>", align: "left" },
      ],
    },
    {
      id: "news",
      name: "News",
      layout: "inset",
      backgroundColor: "#FBF7F2",
      padding: { top: 8, right: 0, bottom: 8, left: 0 },
      radius: 10,
      border: { width: 1, style: "solid", color: "#E8E1D8" },
      shadow: false,
      mobile: { visibility: "all" },
      blocks: [
        {
          id: "n-cols",
          type: "columns",
          gap: 16,
          borderStyle: "none",
          borderColor: "#e5e5e5",
          borderRadius: 6,
          valign: "top",
          mobile: "stack",
          cellPadding: 0,
          columns: [
            { id: "n-c1", width: 1, eyebrow: "Courts", heading: "<p>Resurfaced</p>", body: "<p>All six courts reopen on Monday.</p>", imageSrc: "", imageAlt: "", linkLabel: "Read more", linkUrl: "https://example.com/courts", showImage: false, showCta: true, blocks: [] },
            { id: "n-c2", width: 1, eyebrow: "Coaching", heading: "<p>Two new coaches</p>", body: "<p>Sessions for juniors start in December.</p>", imageSrc: "", imageAlt: "", linkLabel: "Book", linkUrl: "https://example.com/coaching", showImage: false, showCta: true, blocks: [] },
          ],
        },
      ],
    },
    {
      id: "stats",
      name: "Stats",
      layout: "full",
      backgroundColor: "#1a1a1a",
      textColor: "#f5f5f5",
      padding: { top: 32, right: 0, bottom: 32, left: 0 },
      radius: 0,
      shadow: false,
      mobile: { visibility: "desktop" },
      blocks: [
        { id: "s-h", type: "heading", text: "<p>312 members · 48 events · £12k raised</p>", level: 2, align: "center" },
      ],
    },
    {
      id: "app",
      name: "Phone only",
      layout: "inset",
      padding: zero,
      radius: 10,
      shadow: false,
      mobile: { visibility: "mobile" },
      blocks: [
        { id: "a-p", type: "paragraph", body: "<p>Open the club app to book a court.</p>", align: "center" },
      ],
    },
    {
      id: "footer",
      name: "Footer",
      layout: "inset",
      padding: zero,
      radius: 10,
      shadow: false,
      mobile: { visibility: "all" },
      blocks: [
        { id: "f", type: "footer", companyName: "Example Club", address: "1 Example Road, Example Town" },
      ],
    },
  ],
} as unknown as EmailDocument;

export const SECTIONED_DOCUMENT_FIXTURES: { id: string; document: EmailDocument }[] = [
  { id: "sections-showcase", document: showcase },
];
