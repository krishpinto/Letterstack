// Ready-made sections for the "Add section" picker: three simple ones here,
// then the library for clubs, councils and charities (./kit/library). Each
// one is built from the document's theme, so it matches the email it goes
// into, and every insert gets fresh ids.

import {
  createBlock,
  createId,
  type EmailBlock,
  type EmailDocumentSettings,
  type EmailSection,
} from "./document";
import { SECTION_LIBRARY } from "./kit/library";

export type SectionPreset = {
  id: string;
  name: string;
  description: string;
  build: (settings: EmailDocumentSettings) => EmailSection;
};

function blk<T extends EmailBlock["type"]>(
  type: T,
  patch: Partial<Extract<EmailBlock, { type: T }>> = {},
): EmailBlock {
  return { ...createBlock(type), ...patch } as EmailBlock;
}

function section(
  presetId: string,
  name: string,
  patch: Partial<EmailSection>,
  blocks: EmailBlock[],
): EmailSection {
  return {
    id: createId(),
    name,
    layout: "inset",
    padding: { top: 24, right: 0, bottom: 24, left: 0 },
    radius: 0,
    shadow: false,
    mobile: { visibility: "all" },
    blocks,
    source: { kind: "prebuilt", id: presetId },
    ...patch,
  };
}

export const SECTION_PRESETS: SectionPreset[] = [
  {
    id: "hero-band",
    name: "Hero band",
    description: "A full-width band in your accent colour with a headline and a button.",
    build: (s) =>
      section(
        "hero-band",
        "Hero",
        {
          layout: "full",
          backgroundColor: s.accentColor,
          textColor: "#ffffff",
          padding: { top: 40, right: 0, bottom: 36, left: 0 },
          mobile: { visibility: "all", padding: { top: 28, right: 0, bottom: 24, left: 0 }, headingScale: 0.85 },
        },
        [
          blk("heading", { text: "<p>A headline that says it all</p>", level: 0, align: "left" }),
          blk("paragraph", { body: "<p>One or two lines on why this matters to your members.</p>", align: "left" }),
          blk("button", {
            label: "Find out more",
            href: "",
            align: "left",
            buttonColor: "#ffffff",
            buttonTextColor: s.accentColor,
            shape: "pill",
          }),
        ],
      ),
  },
  {
    id: "text-card",
    name: "Text card",
    description: "A card with a heading and a paragraph, for news or a short letter.",
    build: (s) =>
      section(
        "text-card",
        "Text card",
        { radius: s.radius, shadow: s.shadowEnabled, padding: { top: 8, right: 0, bottom: 8, left: 0 } },
        [
          blk("heading", { text: "<p>A short heading</p>", level: 2, align: "left" }),
          blk("paragraph", { body: "<p>Write a few sentences here. Keep each card to one idea.</p>", align: "left" }),
        ],
      ),
  },
  {
    id: "notice",
    name: "Notice",
    description: "A calm, bordered announcement for closures, AGMs and deadlines.",
    build: (s) =>
      section(
        "notice",
        "Notice",
        {
          radius: s.radius,
          border: { width: 1, style: "solid", color: "#d9d4ce" },
          backgroundColor: "#faf8f5",
          padding: { top: 8, right: 0, bottom: 12, left: 0 },
        },
        [
          blk("badge", { text: "Notice", align: "left", size: "sm", radius: 999, uppercase: true }),
          blk("heading", { text: "<p>What is changing, and when</p>", level: 3, align: "left" }),
          blk("paragraph", { body: "<p>The details people need, and who to contact with questions.</p>", align: "left" }),
        ],
      ),
  },
  ...SECTION_LIBRARY,
];
