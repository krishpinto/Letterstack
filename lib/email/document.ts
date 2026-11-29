import type { SocialPlatform } from "./social";
import type { ButtonIcon, ButtonShape, ButtonSize } from "./buttons";
import type { HeadingLevel, TypeScale } from "./typography";

/** The current document shape: sections at the top, blocks inside them. */
export const DOCUMENT_VERSION = 2;

/** The fixed id of the section a v1 document is wrapped in, so output is stable. */
export const LEGACY_SECTION_ID = "section-body";

/** What a saved section stores: versioned so the shape can change later. */
export type SavedSectionContent = { version: 2; section: EmailSection };

/** The fields every document version has. */
type DocumentFields = {
  id: string;
  name: string;
  subject: string;
  fromName: string;
  fromEmail: string;
  updatedAt: string;
  settings: EmailDocumentSettings;
};

/**
 * What the editor and the compiler work on: an email is a stack of
 * sections, and every block is in exactly one section. A section never
 * contains a section (EmailBlock has no section member), so the deepest
 * point is document, section, columns block, cell.
 */
export type EmailDocument = DocumentFields & {
  version: 2;
  sections: EmailSection[];
};

/** The shape before sections. `version` is absent on every row stored before v2. */
export type EmailDocumentV1 = DocumentFields & {
  version?: 1;
  blocks: EmailBlock[];
};

/**
 * What can come out of the database, localStorage, a gallery handoff or a
 * JSON paste. Read it through normalizeDocument() (or upgradeDocument());
 * write it with toStoredDocument().
 */
export type StoredEmailDocument = EmailDocument | EmailDocumentV1;

export type SectionLayout = "inset" | "full";
export type Sides = { top: number; right: number; bottom: number; left: number };

export type SectionBackgroundImage = {
  src: string;
  size: "cover" | "contain";
  position: "top" | "center" | "bottom";
};

export type SectionBorder = {
  width: 1 | 2;
  style: "solid" | "dashed";
  color: string;
};

export type SectionVisibility = "all" | "desktop" | "mobile";
export type HeadingScale = 1 | 0.85 | 0.75;

export type SectionMobile = {
  /** all: always shown. desktop: hidden below 480px. mobile: only below 480px. */
  visibility: SectionVisibility;
  /** Unset: the same as desktop. */
  padding?: Sides;
  /** Inset only: drop the side gutter and the radius on phones. */
  edgeToEdge?: boolean;
  /** Shrinks the display, H1 and H2 sizes on phones. 1 or unset: unchanged. */
  headingScale?: HeadingScale;
};

export type EmailSection = {
  id: string;
  /** Shown on the canvas and in the saved list. */
  name: string;
  /** inset: a card inside the content width. full: the background spans the email. */
  layout: SectionLayout;
  /** Unset: inset uses settings.contentColor, full uses the page background. */
  backgroundColor?: string;
  backgroundImage?: SectionBackgroundImage;
  /** Default text colour for blocks inside that don't set their own. */
  textColor?: string;
  /** Added around the blocks, which keep settings.padding at the sides. */
  padding: Sides;
  /** Inset only. */
  radius: number;
  border?: SectionBorder;
  /** Inset only. Uses the theme's shadow settings. */
  shadow: boolean;
  mobile: SectionMobile;
  /** Never contains a section. */
  blocks: EmailBlock[];
  /**
   * Set only on the section made by upgrading a v1 document. While it is the
   * only section and still has this flag, the compiler writes the classic
   * single-card email byte for byte, and toStoredDocument() writes the
   * document back as v1. A section-level edit, or a second section, drops it.
   */
  legacy?: true;
  /** Where the section came from. Not rendered. */
  source?: { kind: "saved" | "prebuilt"; id: string };
};

export type EmailDocumentSettings = {
  previewText: string;
  backgroundColor: string;
  contentColor: string;
  accentColor: string;
  linkColor: string;
  textColor: string;
  fontFamily: string;
  maxWidth: number;
  padding: number;
  radius: number;
  shadowEnabled: boolean;
  shadowColor: string;
  shadowOpacity: number;
  shadowBlur: number;
  shadowSpread: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  buttonBackgroundColor: string;
  buttonTextColor: string;
  secondaryButtonBackgroundColor: string;
  secondaryButtonTextColor: string;
  buttonRadius: number;
  buttonPaddingY: number;
  buttonPaddingX: number;
  buttonFontSize: number;
  /**
   * Optional theme type scale. Without one the compiler uses the sizes it
   * always has, so older documents compile unchanged.
   */
  typeScale?: TypeScale;
  /** Optional font-family list for headings; the body font when unset. */
  headingFontFamily?: string;
  /** Vertical space between sections, px. 0 (flush) when unset. */
  sectionGap?: number;
};

export type EmailBlock =
  | TextBlock
  | HeadingBlock
  | ParagraphBlock
  | ImageBlock
  | ButtonBlock
  | DividerBlock
  | SpacerBlock
  | ColumnsBlock
  | ArticleCardBlock
  | RawHtmlBlock
  | VideoBlock
  | SocialBlock
  | LogoBlock
  | FooterBlock
  | BadgeBlock
  | ProgressBlock
  | AgendaBlock;

export type BaseBlock<TType extends string> = {
  id: string;
  type: TType;
  backgroundColor?: string;
  textColor?: string;
  paddingTop?: number;
  paddingBottom?: number;
};

export type TextBlock = BaseBlock<"text"> & {
  eyebrow?: string;
  /** "badge" draws the eyebrow as an accent pill; plain text when unset. */
  eyebrowStyle?: "text" | "badge";
  heading: string;
  body: string;
  align: TextAlign;
};

export type HeadingBlock = BaseBlock<"heading"> & {
  text: string;
  /** 0 is "Display", the largest role in the type scale. */
  level: HeadingLevel;
  align: TextAlign;
  /** px; overrides the type scale for this heading. */
  fontSize?: number;
  /** 100–900; overrides the type scale for this heading. */
  fontWeight?: number;
  /** Font-family list; overrides the theme heading font for this heading. */
  fontFamily?: string;
};

export type ParagraphBlock = BaseBlock<"paragraph"> & {
  body: string;
  align: TextAlign;
};

export type ImageBlock = BaseBlock<"image"> & {
  src: string;
  alt: string;
  width: number;
  /** Optional link — the image becomes clickable and navigates here. */
  href?: string;
};

export type ButtonBlock = BaseBlock<"button"> & {
  label: string;
  href: string;
  align: TextAlign;
  variant: ButtonVariant;
  /** "Stretched" — buttons fill the content width instead of hugging content. */
  fullWidth?: boolean;
  secondaryLabel?: string;
  secondaryHref?: string;
  secondaryVariant?: ButtonVariant;
  // Per-block design (see ./buttons). All optional: a block with none of
  // them renders with the theme's button tokens, as before.
  /** Fill of the first button; its variant's theme colour when unset. */
  buttonColor?: string;
  buttonTextColor?: string;
  /** Fill of the second button. */
  secondaryButtonColor?: string;
  secondaryButtonTextColor?: string;
  shape?: ButtonShape;
  size?: ButtonSize;
  /** Trailing arrow or chevron after each label. */
  icon?: ButtonIcon;
};

export type ButtonVariant = "primary" | "secondary";

export type DividerBlock = BaseBlock<"divider">;

export type SpacerBlock = BaseBlock<"spacer"> & {
  height: number;
};

export type ColumnVAlign = "top" | "middle" | "bottom";
export type ColumnMobile = "stack" | "stack-reverse" | "row";
export type BorderStyle = "none" | "solid" | "dashed" | "dotted";

export type ColumnsBlock = BaseBlock<"columns"> & {
  columns: ColumnContent[];
  gap: number;
  columnBackgroundColor?: string;
  borderStyle: BorderStyle;
  borderColor: string;
  borderRadius: number;
  valign: ColumnVAlign;
  mobile: ColumnMobile;
  cellPadding: number;
  /**
   * The cells' small labels above the heading. "small" (or unset): 11px, as
   * always. "label": 13px with spaced capitals, easier to read.
   */
  eyebrowSize?: "small" | "label";
};

export type ColumnContent = {
  id: string;
  /** Relative weight; widths across the row are normalized to percentages. */
  width: number;
  eyebrow?: string;
  heading: string;
  body: string;
  imageSrc: string;
  imageAlt: string;
  linkLabel: string;
  linkUrl: string;
  showImage: boolean;
  showCta: boolean;
  /** Kept for older saved documents; /editor renders preset column content. */
  blocks: EmailBlock[];
};

export type ArticleCardBlock = BaseBlock<"articleCard"> & {
  headline: string;
  body: string;
  imageSrc: string;
  imageAlt: string;
  imagePosition: "left" | "right";
  showCta: boolean;
  ctaStyle: ArticleCtaStyle;
  linkUrl: string;
  linkLabel: string;
  // Card styling, all optional: without any of them the card is the plain
  // row it always was.
  cardBackground?: string;
  /** A 1px border in this colour. */
  cardBorderColor?: string;
  /** px */
  cardRadius?: number;
  /** px, inside the card on every side. */
  cardPadding?: number;
  /** px; 4 when unset. */
  imageRadius?: number;
};

export type ArticleCtaStyle = "link" | "button";

export type RawHtmlBlock = BaseBlock<"rawHtml"> & {
  label: string;
  html: string;
  text: string;
};

export type VideoBlock = BaseBlock<"video"> & {
  url: string;
  caption: string;
};

export type SocialLink = {
  id: string;
  /** See SOCIAL_PLATFORMS in ./social — the five original ids still parse. */
  platform: SocialPlatform;
  url: string;
  /**
   * `custom` only. The icon image (an UploadThing URL, or any absolute one);
   * without it the custom link falls back to a neutral link tile. `label`
   * becomes the alt text and hover title, since there's no platform name.
   */
  iconSrc?: string;
  label?: string;
};

export type SocialIconStyle = "brand" | "dark" | "light";

export type SocialBlock = BaseBlock<"social"> & {
  links: SocialLink[];
  align: TextAlign;
  /**
   * brand (or unset): the platform's coloured tile, 32px. dark: a near-black
   * glyph on a white disc, 28px, for light footers. light: the bare white
   * glyph, 24px, for dark bands.
   */
  iconStyle?: SocialIconStyle;
};

export type LogoBlock = BaseBlock<"logo"> & {
  src: string;
  alt: string;
  width: number;
  align: TextAlign;
  href?: string;
};

export type FooterBlock = BaseBlock<"footer"> & {
  companyName: string;
  /** Required by anti-spam law; always rendered. */
  address: string;
  // Styling, all optional. With any of these (or the block's own background
  // or text colour) the compiler's unsubscribe line takes the same styling.
  align?: TextAlign;
  /** Colour of the unsubscribe link; the footer text colour when unset. */
  linkColor?: string;
  /** Legacy: old saved documents may carry this; the compiler now appends its
   * own unsubscribe section to every email instead of rendering this. */
  unsubscribeText?: string;
};

export type BadgeSize = "sm" | "md" | "lg";

/** A pill label, usually above a headline ("New season", "Members only"). */
export type BadgeBlock = BaseBlock<"badge"> & {
  text: string;
  align: TextAlign;
  /** Pill fill; the theme accent when unset. */
  pillColor?: string;
  /** Label colour; white when unset. */
  pillTextColor?: string;
  /** px; 999 is a full pill. */
  radius: number;
  size: BadgeSize;
  uppercase: boolean;
};

/**
 * A fundraising goal: the amount raised, the goal, and a bar filled to
 * `percent`. The bar is a two-cell table, so it shows in every client.
 */
export type ProgressBlock = BaseBlock<"progress"> & {
  /** As written, currency and all: "£6,820". */
  raised: string;
  goal: string;
  /** 0–100. */
  percent: number;
  /** A line under the bar: donors, days left. Optional. */
  note: string;
  /** Bar fill; the theme button colour when unset. */
  barColor?: string;
  /** The empty part of the bar; a light wash of the bar colour when unset. */
  trackColor?: string;
  /** Round ends (true) or square. */
  rounded: boolean;
};

export type AgendaItem = {
  id: string;
  /** A time, a number or a short tag: "7:00pm", "1". */
  label: string;
  title: string;
  detail: string;
};

/** A list of rows split by hairlines: an agenda, a programme, a rota. */
export type AgendaBlock = BaseBlock<"agenda"> & {
  items: AgendaItem[];
  /** The label column; the theme accent when unset. */
  labelColor?: string;
  /** The hairlines between rows; a light tint of the text colour when unset. */
  lineColor?: string;
};

export type TextAlign = "left" | "center" | "right";

export const STORAGE_KEY = "letterstack-email-document-v1";

const ARTICLE_PLACEHOLDER_IMAGE =
  "https://placehold.co/280x180/e8e8e8/888888?text=Article+image";

export const initialEmailDocument: EmailDocument = upgradeDocument({
  id: "default",
  name: "Untitled Campaign",
  subject: "",
  fromName: "",
  fromEmail: "",
  updatedAt: new Date().toISOString(),
  settings: {
    previewText: "",
    backgroundColor: "#f0ece8",
    contentColor: "#ffffff",
    accentColor: "#E05C3A",
    linkColor: "#E05C3A",
    textColor: "#1a1a1a",
    fontFamily: "Arial, Helvetica, sans-serif",
    maxWidth: 600,
    padding: 24,
    radius: 8,
    shadowEnabled: true,
    shadowColor: "#000000",
    shadowOpacity: 10,
    shadowBlur: 28,
    shadowSpread: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 14,
    buttonBackgroundColor: "#E05C3A",
    buttonTextColor: "#ffffff",
    secondaryButtonBackgroundColor: "#ffffff",
    secondaryButtonTextColor: "#E05C3A",
    buttonRadius: 6,
    buttonPaddingY: 14,
    buttonPaddingX: 18,
    buttonFontSize: 15,
  },
  blocks: [
    {
      id: "block-1",
      type: "text",
      eyebrow: "Newsletter · June 2026",
      heading: "<p>Welcome to LetterStack</p>",
      body: "<p>A beautiful way to send your monthly newsletter. Build with blocks, preview in real time, send with confidence.</p>",
      align: "left",
    },
    {
      id: "block-2",
      type: "articleCard",
      headline: "<p>Your first article headline</p>",
      body: "<p>Write a short summary of the story here. Keep it punchy — two or three sentences is ideal.</p>",
      imageSrc: ARTICLE_PLACEHOLDER_IMAGE,
      imageAlt: "Article image",
      imagePosition: "right",
      showCta: true,
      ctaStyle: "link",
      linkUrl: "https://example.com",
      linkLabel: "Read more",
    },
    {
      id: "block-3",
      type: "button",
      label: "Read the full newsletter",
      href: "https://example.com",
      align: "left",
      variant: "primary",
    },
  ],
});

export function createId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2);
}

/**
 * A new document: the given blocks in one legacy section, so it compiles and
 * saves exactly as a document always has until someone uses sections.
 */
export function createDocument(
  overrides?: Partial<DocumentFields> & { blocks?: EmailBlock[] }
): EmailDocument {
  return upgradeDocument({
    id: createId(),
    name: "Untitled Campaign",
    subject: "",
    fromName: "",
    fromEmail: "",
    updatedAt: new Date().toISOString(),
    settings: {
      previewText: "",
      backgroundColor: "#f0ece8",
      contentColor: "#ffffff",
      accentColor: "#E05C3A",
      linkColor: "#E05C3A",
      textColor: "#1a1a1a",
      fontFamily: "Arial, Helvetica, sans-serif",
      maxWidth: 600,
      padding: 24,
      radius: 8,
      shadowEnabled: true,
      shadowColor: "#000000",
      shadowOpacity: 10,
      shadowBlur: 28,
      shadowSpread: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 14,
      buttonBackgroundColor: "#E05C3A",
      buttonTextColor: "#ffffff",
      secondaryButtonBackgroundColor: "#ffffff",
      secondaryButtonTextColor: "#E05C3A",
      buttonRadius: 6,
      buttonPaddingY: 14,
      buttonPaddingX: 18,
      buttonFontSize: 15,
    },
    blocks: [],
    ...overrides,
  });
}

export function createColumn(width = 1): ColumnContent {
  return {
    id: createId(),
    width,
    eyebrow: "",
    heading: "<p>Column headline</p>",
    body: "<p>Add a short description for this offer, story, or feature.</p>",
    imageSrc: "",
    imageAlt: "Column image",
    linkLabel: "Learn more",
    linkUrl: "https://example.com",
    showImage: true,
    showCta: true,
    blocks: [],
  };
}

export function createBlock(type: EmailBlock["type"]): EmailBlock {
  switch (type) {
    case "text":
      return {
        id: createId(),
        type: "text",
        eyebrow: "",
        heading: "<p>New section</p>",
        body: "<p>Write the campaign copy for this section.</p>",
        align: "left",
      };
    case "heading":
      return {
        id: createId(),
        type: "heading",
        text: "<p>Section heading</p>",
        level: 2,
        align: "left",
      };
    case "paragraph":
      return {
        id: createId(),
        type: "paragraph",
        body: "<p>Write your paragraph text here. Keep it concise and focused on one topic per paragraph.</p>",
        align: "left",
      };
    case "image":
      return {
        id: createId(),
        type: "image",
        src: "",
        alt: "Campaign image",
        width: 100,
      };
    case "button":
      return {
        id: createId(),
        type: "button",
        label: "Call to action",
        href: "",
        align: "left",
        variant: "primary",
      };
    case "divider":
      return { id: createId(), type: "divider" };
    case "spacer":
      return { id: createId(), type: "spacer", height: 24 };
    case "columns":
      return {
        id: createId(),
        type: "columns",
        columns: [createColumn(), createColumn()],
        gap: 12,
        borderStyle: "none",
        borderColor: "#e5e5e5",
        borderRadius: 6,
        valign: "top",
        mobile: "stack",
        cellPadding: 12,
      };
    case "articleCard":
      return {
        id: createId(),
        type: "articleCard",
        headline: "<p>Your first article headline</p>",
        body: "<p>Write a short summary of the story here. Keep it punchy — two or three sentences is ideal.</p>",
        imageSrc: ARTICLE_PLACEHOLDER_IMAGE,
        imageAlt: "Article image",
        imagePosition: "right",
        showCta: true,
        ctaStyle: "link",
        linkUrl: "https://example.com",
        linkLabel: "Read more",
      };
    case "rawHtml":
      return {
        id: createId(),
        type: "rawHtml",
        label: "Custom HTML",
        html: "<p>Custom HTML content.</p>",
        text: "Custom HTML content.",
      };
    case "video":
      return {
        id: createId(),
        type: "video",
        url: "",
        caption: "",
      };
    case "social":
      return {
        id: createId(),
        type: "social",
        links: [
          { id: createId(), platform: "facebook", url: "" },
          { id: createId(), platform: "twitter", url: "" },
          { id: createId(), platform: "instagram", url: "" },
        ],
        align: "center",
      };
    case "logo":
      return {
        id: createId(),
        type: "logo",
        src: "",
        alt: "Logo",
        width: 40,
        align: "center",
      };
    case "footer":
      return {
        id: createId(),
        type: "footer",
        companyName: "Your Organization",
        address: "123 Main St, City, State 12345",
      };
    case "badge":
      return {
        id: createId(),
        type: "badge",
        text: "New this season",
        align: "left",
        radius: 999,
        size: "md",
        uppercase: true,
      };
    case "progress":
      return {
        id: createId(),
        type: "progress",
        raised: "£2,400",
        goal: "£5,000",
        percent: 48,
        note: "Thank you to everyone who has given so far.",
        rounded: true,
      };
    case "agenda":
      return {
        id: createId(),
        type: "agenda",
        items: [
          createAgendaItem("7:00pm", "Welcome and introductions"),
          createAgendaItem("7:15pm", "Reports from the committee"),
          createAgendaItem("8:00pm", "Questions from members"),
        ],
      };
  }
}

export function createAgendaItem(label = "", title = "New item", detail = ""): AgendaItem {
  return { id: createId(), label, title, detail };
}

// ─── Tree helpers (blocks can nest one level inside column cells) ──────────────

/** Map over the whole block tree, applying `updater` to the block with `id`. */
function mapTree(
  blocks: EmailBlock[],
  id: string,
  updater: (block: EmailBlock) => EmailBlock
): EmailBlock[] {
  return blocks.map((block) => {
    if (block.id === id) return updater(block);
    if (block.type === "columns") {
      return {
        ...block,
        columns: block.columns.map((c) => ({
          ...c,
          blocks: mapTree(c.blocks, id, updater),
        })),
      };
    }
    return block;
  });
}

/** Find a block anywhere in the tree (top-level or inside a column). */
export function findBlock(blocks: EmailBlock[], id: string): EmailBlock | undefined {
  for (const block of blocks) {
    if (block.id === id) return block;
    if (block.type === "columns") {
      for (const column of block.columns) {
        const found = findBlock(column.blocks, id);
        if (found) return found;
      }
    }
  }
  return undefined;
}

/** The sibling list + index that contains `id`, for move/duplicate context. */
export function locateBlock(
  blocks: EmailBlock[],
  id: string
): { siblings: EmailBlock[]; index: number } | undefined {
  const index = blocks.findIndex((b) => b.id === id);
  if (index >= 0) return { siblings: blocks, index };
  for (const block of blocks) {
    if (block.type === "columns") {
      for (const column of block.columns) {
        const found = locateBlock(column.blocks, id);
        if (found) return found;
      }
    }
  }
  return undefined;
}

/** Every top-level block, section by section, in document order. */
export function allBlocks(document: EmailDocument): EmailBlock[] {
  return document.sections.flatMap((section) => section.blocks);
}

/** Apply `fn` to every section's block list. */
function mapSectionBlocks(
  document: EmailDocument,
  fn: (blocks: EmailBlock[], section: EmailSection) => EmailBlock[]
): EmailDocument {
  return {
    ...document,
    sections: document.sections.map((section) => {
      const blocks = fn(section.blocks, section);
      return blocks === section.blocks ? section : { ...section, blocks };
    }),
  };
}

/**
 * Where a block is: its section, and the sibling list and index that hold it
 * (a section's top-level list, or a legacy column cell's list).
 */
export function locateBlockInDocument(
  document: EmailDocument,
  blockId: string
): { sectionId: string; siblings: EmailBlock[]; index: number } | undefined {
  for (const section of document.sections) {
    const found = locateBlock(section.blocks, blockId);
    if (found) return { sectionId: section.id, ...found };
  }
  return undefined;
}

/** The section whose top-level blocks include `blockId`. */
export function sectionOfBlock(
  document: EmailDocument,
  blockId: string
): EmailSection | undefined {
  return document.sections.find((section) => section.blocks.some((b) => b.id === blockId));
}

export function updateBlock(
  document: EmailDocument,
  blockId: string,
  updater: (block: EmailBlock) => EmailBlock
): EmailDocument {
  return touchDocument(
    mapSectionBlocks(document, (blocks) =>
      findBlock(blocks, blockId) ? mapTree(blocks, blockId, updater) : blocks
    )
  );
}

/** Move a block within one section's top-level list. */
export function reorderBlocks(
  document: EmailDocument,
  sectionId: string,
  fromIndex: number,
  toIndex: number
): EmailDocument {
  return touchDocument(
    mapSectionBlocks(document, (blocks, section) => {
      if (section.id !== sectionId) return blocks;
      const next = [...blocks];
      const [block] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, block);
      return next;
    })
  );
}

/** Map every columns block, in every section. */
function mapColumnsBlocks(
  document: EmailDocument,
  fn: (block: ColumnsBlock) => ColumnsBlock
): EmailDocument {
  return mapSectionBlocks(document, (blocks) =>
    blocks.some((b) => b.type === "columns")
      ? blocks.map((b) => (b.type === "columns" ? fn(b) : b))
      : blocks
  );
}

/** Reorder blocks inside a single column cell. */
export function reorderInColumn(
  document: EmailDocument,
  columnId: string,
  fromIndex: number,
  toIndex: number
): EmailDocument {
  return touchDocument(
    mapColumnsBlocks(document, (block) => ({
      ...block,
      columns: block.columns.map((c) => {
        if (c.id !== columnId) return c;
        const next = [...c.blocks];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(toIndex, 0, moved);
        return { ...c, blocks: next };
      }),
    }))
  );
}

/** Insert a block into a column cell at a given index. */
export function insertIntoColumn(
  document: EmailDocument,
  columnId: string,
  index: number,
  block: EmailBlock
): EmailDocument {
  return touchDocument(
    mapColumnsBlocks(document, (b) => {
      if (!b.columns.some((c) => c.id === columnId)) return b;
      return {
        ...b,
        columns: b.columns.map((c) =>
          c.id === columnId
            ? { ...c, blocks: [...c.blocks.slice(0, index), block, ...c.blocks.slice(index)] }
            : c,
        ),
      };
    })
  );
}

/** Insert a new block at an index in one section's top-level list. */
export function insertBlockAtIndex(
  document: EmailDocument,
  sectionId: string,
  index: number,
  block: EmailBlock
): EmailDocument {
  return touchDocument(
    mapSectionBlocks(document, (blocks, section) =>
      section.id === sectionId
        ? [...blocks.slice(0, index), block, ...blocks.slice(index)]
        : blocks
    )
  );
}

/** The column ratios the inspector offers. Widths are relative weights. */
export const COLUMN_RATIOS: { label: string; widths: number[] }[] = [
  { label: "1:1", widths: [1, 1] },
  { label: "1:2", widths: [1, 2] },
  { label: "2:1", widths: [2, 1] },
  { label: "1:1:1", widths: [1, 1, 1] },
  { label: "1:2:1", widths: [1, 2, 1] },
  { label: "2:1:1", widths: [2, 1, 1] },
  { label: "1:1:2", widths: [1, 1, 2] },
  { label: "1:1:1:1", widths: [1, 1, 1, 1] },
];

/** The COLUMN_RATIOS label a block's widths match, or null for any other. */
export function columnRatioLabel(block: ColumnsBlock): string | null {
  const widths = block.columns.map((c) => c.width || 1);
  const min = Math.min(...widths);
  const normalized = widths.map((w) => Math.round((w / min) * 100) / 100);
  const match = COLUMN_RATIOS.find(
    (ratio) =>
      ratio.widths.length === normalized.length &&
      ratio.widths.every((w, i) => w === normalized[i]),
  );
  return match?.label ?? null;
}

/**
 * Give a columns block these relative widths: cells are added (from the
 * factory default) or removed from the end as needed, and existing cells keep
 * their content.
 */
export function applyColumnRatio(block: ColumnsBlock, widths: number[]): ColumnsBlock {
  const columns = widths.map((width, i) => ({ ...(block.columns[i] ?? createColumn()), width }));
  return { ...block, columns };
}

/** Grow/shrink a columns block to `count` cells, preserving existing content. */
export function setColumnCount(
  document: EmailDocument,
  columnsBlockId: string,
  count: number
): EmailDocument {
  return updateBlock(document, columnsBlockId, (block) => {
    if (block.type !== "columns") return block;
    const current = block.columns;
    let next: ColumnContent[];
    if (count > current.length) {
      next = [...current, ...Array.from({ length: count - current.length }, () => createColumn())];
    } else {
      // Merge trimmed cells' blocks into the last surviving cell so nothing is lost.
      const kept = current.slice(0, count);
      const dropped = current.slice(count).flatMap((c) => c.blocks);
      next = kept.map((c, i) =>
        i === kept.length - 1 ? { ...c, blocks: [...c.blocks, ...dropped] } : c,
      );
    }
    return { ...block, columns: next.map((c) => ({ ...c, width: 1 })) };
  });
}

export function duplicateBlock(document: EmailDocument, blockId: string): EmailDocument {
  const dup = (blocks: EmailBlock[]): { blocks: EmailBlock[]; done: boolean } => {
    const idx = blocks.findIndex((b) => b.id === blockId);
    if (idx >= 0) {
      const next = [...blocks];
      next.splice(idx + 1, 0, cloneBlock(blocks[idx]));
      return { blocks: next, done: true };
    }
    let done = false;
    const next = blocks.map((b) => {
      if (done || b.type !== "columns") return b;
      const columns = b.columns.map((c) => {
        if (done) return c;
        const r = dup(c.blocks);
        if (r.done) {
          done = true;
          return { ...c, blocks: r.blocks };
        }
        return c;
      });
      return done ? { ...b, columns } : b;
    });
    return { blocks: next, done };
  };
  let done = false;
  const next = mapSectionBlocks(document, (blocks) => {
    if (done) return blocks;
    const result = dup(blocks);
    done = result.done;
    return result.done ? result.blocks : blocks;
  });
  return done ? touchDocument(next) : document;
}

/**
 * Remove a block wherever it is. A section is never left empty: removing a
 * section's last block does nothing (the editor offers to delete the
 * section instead).
 */
export function removeBlock(document: EmailDocument, blockId: string): EmailDocument {
  const owner = sectionOfBlock(document, blockId);
  if (owner && owner.blocks.length === 1) return document;
  const prune = (blocks: EmailBlock[]): EmailBlock[] =>
    blocks
      .filter((b) => b.id !== blockId)
      .map((b) =>
        b.type === "columns"
          ? { ...b, columns: b.columns.map((c) => ({ ...c, blocks: prune(c.blocks) })) }
          : b,
      );
  return touchDocument(mapSectionBlocks(document, prune));
}

export function cloneBlock(block: EmailBlock): EmailBlock {
  return reassignIds(structuredClone(block));
}

/** Recursively assign fresh ids so duplicated subtrees never collide. */
function reassignIds(block: EmailBlock): EmailBlock {
  const next = { ...block, id: createId() } as EmailBlock;
  if (next.type === "columns") {
    next.columns = next.columns.map((c) => ({
      ...c,
      id: createId(),
      blocks: c.blocks.map(reassignIds),
    }));
  }
  return next;
}

export function touchDocument(document: EmailDocument): EmailDocument {
  return { ...document, updatedAt: new Date().toISOString() };
}

/** A document of either version: an id, settings, and blocks or sections. */
export function isEmailDocument(value: unknown): value is StoredEmailDocument {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return Boolean(
    candidate.id &&
      candidate.settings &&
      (Array.isArray(candidate.blocks) ||
        (candidate.version === 2 && Array.isArray(candidate.sections)))
  );
}

// ─── Versions ─────────────────────────────────────────────────────────────────

export function isV2Document(document: StoredEmailDocument): document is EmailDocument {
  return (
    (document as EmailDocument).version === 2 &&
    Array.isArray((document as EmailDocument).sections)
  );
}

/** One section that holds a v1 document's blocks and renders them as before. */
function legacySection(blocks: EmailBlock[], settings: EmailDocumentSettings | undefined): EmailSection {
  return {
    id: LEGACY_SECTION_ID,
    name: "Email body",
    layout: "inset",
    padding: { top: 0, right: 0, bottom: 0, left: 0 },
    radius: settings?.radius ?? 8,
    shadow: settings?.shadowEnabled ?? true,
    mobile: { visibility: "all" },
    blocks,
    legacy: true,
  };
}

/**
 * A v2 document from either version. A v1 document becomes one legacy
 * section holding its blocks; a v2 document is returned as it is. Pure: the
 * input is not changed.
 */
export function upgradeDocument(document: StoredEmailDocument): EmailDocument {
  if (isV2Document(document)) return document;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { blocks, version, ...rest } = document;
  return {
    ...rest,
    version: 2,
    sections: [legacySection(Array.isArray(blocks) ? blocks : [], rest.settings)],
  };
}

/** True while the document is only its legacy section: it renders and saves as v1. */
export function isLegacyDocument(document: EmailDocument): boolean {
  return document.sections.length === 1 && document.sections[0].legacy === true;
}

/**
 * The shape to write to storage. A document that is still only its legacy
 * section is written back as exactly the v1 shape it was read from, so a
 * save without section edits writes the same JSON (and the same content
 * version hash) as before sections existed. Anything else is written as v2.
 */
export function toStoredDocument(document: EmailDocument): StoredEmailDocument {
  if (!isLegacyDocument(document)) return document;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { sections, version, ...rest } = document;
  return { ...rest, blocks: sections[0].blocks };
}

/**
 * Flatten any document to v1: every section's blocks in order, section
 * styling dropped. Only for the emergency downgrade script.
 */
export function flattenToV1(document: StoredEmailDocument): EmailDocumentV1 {
  if (!isV2Document(document)) return document;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { sections, version, ...rest } = document;
  return { ...rest, blocks: sections.flatMap((section) => section.blocks) };
}

// ─── Migration ────────────────────────────────────────────────────────────────

/**
 * Read a stored document of either version into the current shape: upgraded
 * to v2, with defaults filled in for settings, sections and blocks saved
 * before those fields existed.
 */
export function normalizeDocument(input: StoredEmailDocument): EmailDocument {
  const document = upgradeDocument(input);
  const settings = {
    ...document.settings,
    linkColor: document.settings.linkColor ?? document.settings.accentColor,
    buttonBackgroundColor:
      document.settings.buttonBackgroundColor ?? document.settings.accentColor,
    buttonTextColor: document.settings.buttonTextColor ?? "#ffffff",
    secondaryButtonBackgroundColor:
      document.settings.secondaryButtonBackgroundColor ??
      document.settings.contentColor,
    secondaryButtonTextColor:
      document.settings.secondaryButtonTextColor ?? document.settings.accentColor,
    shadowEnabled: document.settings.shadowEnabled ?? true,
    shadowColor: document.settings.shadowColor ?? "#000000",
    shadowOpacity: document.settings.shadowOpacity ?? 10,
    shadowBlur: document.settings.shadowBlur ?? 28,
    shadowSpread: document.settings.shadowSpread ?? 0,
    shadowOffsetX: document.settings.shadowOffsetX ?? 0,
    shadowOffsetY: document.settings.shadowOffsetY ?? 14,
  };

  // Every document has at least one section, so the editor always has
  // somewhere to put a block.
  const sections = document.sections.length
    ? document.sections.map((section) => normalizeSection(section, settings))
    : [legacySection([], settings)];
  return { ...document, settings, sections };
}

/** Defaults for section fields a stored section may lack. */
function normalizeSection(
  section: EmailSection,
  settings: EmailDocumentSettings
): EmailSection {
  const zero = { top: 0, right: 0, bottom: 0, left: 0 };
  return {
    ...section,
    name: section.name ?? "Section",
    layout: section.layout ?? "inset",
    padding: { ...zero, ...section.padding },
    radius: section.radius ?? settings.radius,
    shadow: section.shadow ?? false,
    mobile: { ...section.mobile, visibility: section.mobile?.visibility ?? "all" },
    blocks: (Array.isArray(section.blocks) ? section.blocks : []).map(normalizeBlock),
  };
}

function normalizeBlock(block: EmailBlock): EmailBlock {
  if (block.type === "button") {
    return {
      ...block,
      variant: block.variant ?? "primary",
      secondaryVariant: block.secondaryLabel
        ? block.secondaryVariant ?? "secondary"
        : block.secondaryVariant,
    };
  }

  if (block.type === "articleCard") {
    return {
      ...block,
      showCta: block.showCta ?? Boolean(block.linkUrl),
      ctaStyle: block.ctaStyle ?? "link",
    };
  }

  if (block.type !== "columns") return block;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const raw = block as any;
  return {
    gap: 12,
    borderStyle: "none",
    borderColor: "#e5e5e5",
    borderRadius: 6,
    valign: "top",
    mobile: "stack",
    cellPadding: 12,
    ...raw,
    columns: (raw.columns ?? []).map(normalizeColumn),
  } as ColumnsBlock;
}

function normalizeColumn(column: Record<string, unknown>): ColumnContent {
  const blocks = Array.isArray(column.blocks)
    ? (column.blocks as EmailBlock[]).map(normalizeBlock)
    : legacyColumnToBlocks(column);
  const legacyHeading = blocks.find((block): block is HeadingBlock => block.type === "heading");
  const legacyParagraph = blocks.find((block): block is ParagraphBlock => block.type === "paragraph");
  const legacyImage = blocks.find((block): block is ImageBlock => block.type === "image");
  const legacyButton = blocks.find((block): block is ButtonBlock => block.type === "button");

  return {
    id: (column.id as string) ?? createId(),
    width: typeof column.width === "number" ? column.width : 1,
    eyebrow: typeof column.eyebrow === "string" ? column.eyebrow : "",
    heading:
      typeof column.heading === "string"
        ? column.heading
        : legacyHeading?.text ?? "<p>Column headline</p>",
    body:
      typeof column.body === "string"
        ? column.body
        : legacyParagraph?.body ?? "<p>Add a short description for this offer, story, or feature.</p>",
    imageSrc: typeof column.imageSrc === "string" ? column.imageSrc : legacyImage?.src ?? "",
    imageAlt:
      typeof column.imageAlt === "string"
        ? column.imageAlt
        : legacyImage?.alt ?? "Column image",
    linkLabel:
      typeof column.linkLabel === "string"
        ? column.linkLabel
        : legacyButton?.label ?? "Learn more",
    linkUrl:
      typeof column.linkUrl === "string"
        ? column.linkUrl
        : legacyButton?.href ?? "https://example.com",
    showImage:
      typeof column.showImage === "boolean"
        ? column.showImage
        : Boolean(legacyImage?.src),
    showCta:
      typeof column.showCta === "boolean"
        ? column.showCta
        : Boolean(legacyButton?.label || legacyButton?.href),
    blocks,
  };
}

function legacyColumnToBlocks(column: Record<string, unknown>): EmailBlock[] {
  const blocks: EmailBlock[] = [];
  if (typeof column.heading === "string" && column.heading.trim()) {
    blocks.push({ id: createId(), type: "heading", text: column.heading, level: 3, align: "left" });
  }
  if (typeof column.body === "string" && column.body.trim()) {
    blocks.push({ id: createId(), type: "paragraph", body: column.body, align: "left" });
  }
  return blocks;
}

/**
 * The legacy section as an ordinary section that looks the same: an inset
 * card with the theme's radius and shadow and no padding of its own. What
 * "Customise" does, before the first section-level change.
 */
export function customiseLegacySection(document: EmailDocument): EmailDocument {
  return {
    ...document,
    sections: document.sections.map((section) => {
      if (!section.legacy) return section;
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { legacy, ...rest } = section;
      return {
        ...rest,
        layout: "inset",
        padding: { top: 0, right: 0, bottom: 0, left: 0 },
        radius: document.settings.radius,
        shadow: document.settings.shadowEnabled,
        backgroundColor: undefined,
      };
    }),
  };
}

// ─── Section operations ───────────────────────────────────────────────────────
//
// Every section-level change goes through these. Each one first turns a
// legacy document into an ordinary one that looks the same
// (customiseLegacySection), so from then on it is stored as v2 and compiled
// through the section layout.

/** A new blank section: an inset card with one paragraph. */
export function createSection(
  document: EmailDocument,
  blocks: EmailBlock[] = [createBlock("paragraph")]
): EmailSection {
  return {
    id: createId(),
    name: `Section ${document.sections.length + 1}`,
    layout: "inset",
    padding: { top: 24, right: 0, bottom: 24, left: 0 },
    radius: document.settings.radius,
    shadow: false,
    mobile: { visibility: "all" },
    blocks,
  };
}

/** A copy of a section with fresh ids for it and every block in it. */
export function cloneSection(section: EmailSection): EmailSection {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { legacy, ...rest } = structuredClone(section);
  return { ...rest, id: createId(), blocks: rest.blocks.map(cloneBlock) };
}

/** A duplicate placed next to the original, named so the two can be told apart. */
function duplicateOf(section: EmailSection): EmailSection {
  return { ...cloneSection(section), name: `${section.name} copy`.slice(0, 80) };
}

/** Insert a section at `index` (0 is the top). */
export function insertSection(
  document: EmailDocument,
  index: number,
  section: EmailSection
): EmailDocument {
  const doc = customiseLegacySection(document);
  const sections = [...doc.sections];
  sections.splice(Math.max(0, Math.min(index, sections.length)), 0, section);
  return touchDocument({ ...doc, sections });
}

export function moveSection(document: EmailDocument, from: number, to: number): EmailDocument {
  if (from === to || to < 0 || to >= document.sections.length) return document;
  const doc = customiseLegacySection(document);
  const sections = [...doc.sections];
  const [moved] = sections.splice(from, 1);
  sections.splice(to, 0, moved);
  return touchDocument({ ...doc, sections });
}

/** Duplicate a section directly below itself. */
export function duplicateSection(document: EmailDocument, sectionId: string): EmailDocument {
  const index = document.sections.findIndex((s) => s.id === sectionId);
  if (index < 0) return document;
  return insertSection(document, index + 1, duplicateOf(document.sections[index]));
}

/** Remove a section. The last one is never removed: an email always has one. */
export function removeSection(document: EmailDocument, sectionId: string): EmailDocument {
  if (document.sections.length <= 1) return document;
  if (!document.sections.some((s) => s.id === sectionId)) return document;
  return touchDocument({
    ...document,
    sections: document.sections.filter((s) => s.id !== sectionId),
  });
}

/** Change a section's own fields (not its blocks: those have their own helpers). */
export function updateSection(
  document: EmailDocument,
  sectionId: string,
  updater: (section: EmailSection) => EmailSection
): EmailDocument {
  const doc = customiseLegacySection(document);
  return touchDocument({
    ...doc,
    sections: doc.sections.map((s) => {
      if (s.id !== sectionId) return s;
      // A section-level edit is never "still legacy".
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { legacy, ...next } = updater(s);
      return next;
    }),
  });
}

/**
 * Move a block to `index` in a section's top-level list, from wherever it
 * is. A section's last block can't be moved out (a section is never empty),
 * and a columns block can only go into a section, never into a cell.
 */
export function moveBlockToSection(
  document: EmailDocument,
  blockId: string,
  sectionId: string,
  index: number
): EmailDocument {
  const moving = findBlock(allBlocks(document), blockId);
  const target = document.sections.find((s) => s.id === sectionId);
  if (!moving || !target) return document;
  const source = sectionOfBlock(document, blockId);
  if (source && source.id !== sectionId && source.blocks.length === 1) return document;

  let insertIndex = index;
  if (source?.id === sectionId) {
    const from = source.blocks.findIndex((b) => b.id === blockId);
    if (from < insertIndex) insertIndex -= 1;
    if (from === insertIndex) return document;
    return reorderBlocks(document, sectionId, from, insertIndex);
  }
  const pruned = mapSectionBlocks(document, (blocks) => {
    const prune = (list: EmailBlock[]): EmailBlock[] =>
      list
        .filter((b) => b.id !== blockId)
        .map((b) =>
          b.type === "columns"
            ? { ...b, columns: b.columns.map((c) => ({ ...c, blocks: prune(c.blocks) })) }
            : b,
        );
    return findBlock(blocks, blockId) ? prune(blocks) : blocks;
  });
  return insertBlockAtIndex(pruned, sectionId, insertIndex, moving);
}
