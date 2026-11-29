// Small block builders for the section presets: a fresh id every call, and
// only the fields a preset sets. Every word they take ends up as live,
// editable text in the editor.

import {
  createId,
  type ArticleCardBlock,
  type BadgeBlock,
  type ButtonBlock,
  type ColumnContent,
  type ColumnsBlock,
  type DividerBlock,
  type EmailBlock,
  type FooterBlock,
  type HeadingBlock,
  type ImageBlock,
  type ParagraphBlock,
  type SocialBlock,
  type SocialLink,
  type SpacerBlock,
  type TextAlign,
} from "../document";
import type { HeadingLevel } from "../typography";

/** Escape text for the rich-text HTML fields. */
export function esc(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** A span with inline styles the rich-text editor keeps (size, weight, colour). */
export function span(text: string, style: { size?: number; weight?: number; color?: string }): string {
  const css = [
    style.color ? `color: ${style.color}` : "",
    style.size ? `font-size: ${style.size}px` : "",
    style.weight ? `font-weight: ${style.weight}` : "",
  ]
    .filter(Boolean)
    .join("; ");
  return `<span style="${css}">${esc(text)}</span>`;
}

/** Paragraphs from plain lines; `**word**` becomes bold. Already-HTML lines pass through. */
export function paras(...lines: string[]): string {
  return lines
    .map((line) => {
      if (line.startsWith("<")) return line;
      const html = esc(line).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
      return `<p>${html}</p>`;
    })
    .join("");
}

export function heading(
  html: string,
  level: HeadingLevel,
  opts: { align?: TextAlign; color?: string; fontFamily?: string; pt?: number; pb?: number } = {},
): HeadingBlock {
  return {
    id: createId(),
    type: "heading",
    text: html.startsWith("<p") ? html : `<p>${html}</p>`,
    level,
    align: opts.align ?? "left",
    ...(opts.color ? { textColor: opts.color } : {}),
    ...(opts.fontFamily ? { fontFamily: opts.fontFamily } : {}),
    ...(opts.pt !== undefined ? { paddingTop: opts.pt } : {}),
    ...(opts.pb !== undefined ? { paddingBottom: opts.pb } : {}),
  };
}

export function paragraph(
  html: string,
  opts: { align?: TextAlign; color?: string; pt?: number; pb?: number } = {},
): ParagraphBlock {
  return {
    id: createId(),
    type: "paragraph",
    body: html.startsWith("<") ? html : paras(html),
    align: opts.align ?? "left",
    ...(opts.color ? { textColor: opts.color } : {}),
    ...(opts.pt !== undefined ? { paddingTop: opts.pt } : {}),
    ...(opts.pb !== undefined ? { paddingBottom: opts.pb } : {}),
  };
}

export function badge(
  text: string,
  opts: { align?: TextAlign; fill: string; color: string; radius: number },
): BadgeBlock {
  return {
    id: createId(),
    type: "badge",
    text,
    align: opts.align ?? "left",
    pillColor: opts.fill,
    pillTextColor: opts.color,
    radius: opts.radius,
    size: "sm",
    uppercase: true,
  };
}

export function button(opts: {
  label: string;
  href: string;
  align?: TextAlign;
  fill?: string;
  color?: string;
  shape: ButtonBlock["shape"];
  size: ButtonBlock["size"];
  secondary?: { label: string; href: string; fill?: string; color?: string };
  fullWidth?: boolean;
  icon?: ButtonBlock["icon"];
}): ButtonBlock {
  return {
    id: createId(),
    type: "button",
    label: opts.label,
    href: opts.href,
    align: opts.align ?? "left",
    variant: "primary",
    ...(opts.fill ? { buttonColor: opts.fill } : {}),
    ...(opts.color ? { buttonTextColor: opts.color } : {}),
    shape: opts.shape,
    size: opts.size,
    ...(opts.icon ? { icon: opts.icon } : {}),
    ...(opts.fullWidth ? { fullWidth: true } : {}),
    ...(opts.secondary
      ? {
          secondaryLabel: opts.secondary.label,
          secondaryHref: opts.secondary.href,
          secondaryVariant: "secondary" as const,
          ...(opts.secondary.fill ? { secondaryButtonColor: opts.secondary.fill } : {}),
          ...(opts.secondary.color ? { secondaryButtonTextColor: opts.secondary.color } : {}),
        }
      : {}),
  };
}

export function spacer(height: number): SpacerBlock {
  return { id: createId(), type: "spacer", height };
}

export function divider(color?: string): DividerBlock {
  return { id: createId(), type: "divider", ...(color ? { textColor: color } : {}) };
}

export function image(src: string, alt: string, width = 100, href?: string): ImageBlock {
  return { id: createId(), type: "image", src, alt, width, ...(href ? { href } : {}) };
}

export type Cell = {
  eyebrow?: string;
  heading: string;
  body: string;
  image?: { src: string; alt: string };
  link?: { label: string; url: string };
  width?: number;
};

export function cell(c: Cell): ColumnContent {
  return {
    id: createId(),
    width: c.width ?? 1,
    eyebrow: c.eyebrow ?? "",
    heading: c.heading.startsWith("<p") ? c.heading : `<p>${c.heading}</p>`,
    body: c.body.startsWith("<") ? c.body : paras(c.body),
    imageSrc: c.image?.src ?? "",
    imageAlt: c.image?.alt ?? "",
    linkLabel: c.link?.label ?? "",
    linkUrl: c.link?.url ?? "",
    showImage: Boolean(c.image),
    showCta: Boolean(c.link),
    blocks: [],
  };
}

export function columns(
  cells: Cell[],
  opts: {
    gap?: number;
    fill?: string;
    border?: string;
    radius?: number;
    padding?: number;
    mobile?: ColumnsBlock["mobile"];
    valign?: ColumnsBlock["valign"];
    color?: string;
    eyebrowSize?: ColumnsBlock["eyebrowSize"];
  } = {},
): ColumnsBlock {
  return {
    id: createId(),
    type: "columns",
    columns: cells.map(cell),
    gap: opts.gap ?? 12,
    ...(opts.fill ? { columnBackgroundColor: opts.fill } : {}),
    borderStyle: opts.border ? "solid" : "none",
    borderColor: opts.border ?? "#e5e5e5",
    borderRadius: opts.radius ?? 0,
    valign: opts.valign ?? "top",
    mobile: opts.mobile ?? "stack",
    cellPadding: opts.padding ?? 0,
    ...(opts.color ? { textColor: opts.color } : {}),
    ...(opts.eyebrowSize ? { eyebrowSize: opts.eyebrowSize } : {}),
  };
}

export function articleCard(opts: {
  headline: string;
  body: string;
  image: { src: string; alt: string };
  side: "left" | "right";
  link?: { label: string; url: string };
  card?: { fill?: string; border?: string; radius?: number; padding?: number };
  imageRadius?: number;
}): ArticleCardBlock {
  return {
    id: createId(),
    type: "articleCard",
    headline: `<p>${esc(opts.headline)}</p>`,
    body: paras(opts.body),
    imageSrc: opts.image.src,
    imageAlt: opts.image.alt,
    imagePosition: opts.side,
    showCta: Boolean(opts.link),
    ctaStyle: "link",
    linkUrl: opts.link?.url ?? "",
    linkLabel: opts.link?.label ?? "",
    ...(opts.card?.fill ? { cardBackground: opts.card.fill } : {}),
    ...(opts.card?.border ? { cardBorderColor: opts.card.border } : {}),
    ...(opts.card?.radius !== undefined ? { cardRadius: opts.card.radius } : {}),
    ...(opts.card?.padding !== undefined ? { cardPadding: opts.card.padding } : {}),
    ...(opts.imageRadius !== undefined ? { imageRadius: opts.imageRadius } : {}),
  };
}

export function footer(opts: {
  name: string;
  address: string;
  color: string;
  linkColor: string;
  fill?: string;
  align?: TextAlign;
}): FooterBlock {
  return {
    id: createId(),
    type: "footer",
    companyName: opts.name,
    address: opts.address,
    textColor: opts.color,
    linkColor: opts.linkColor,
    align: opts.align ?? "center",
    ...(opts.fill ? { backgroundColor: opts.fill } : {}),
  };
}

export function social(links: Omit<SocialLink, "id">[], align: TextAlign = "center"): SocialBlock {
  return {
    id: createId(),
    type: "social",
    links: links.map((link) => ({ ...link, id: createId() })),
    align,
  };
}

export type { EmailBlock };
