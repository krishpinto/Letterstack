import type {
  ArticleCardBlock,
  AgendaBlock,
  BadgeBlock,
  BadgeSize,
  ButtonBlock,
  ButtonVariant,
  ColumnsBlock,
  EmailBlock,
  EmailDocument,
  EmailDocumentV1,
  EmailSection,
  FooterBlock,
  HeadingBlock,
  LogoBlock,
  ParagraphBlock,
  ProgressBlock,
  RawHtmlBlock,
  SocialBlock,
  TextBlock,
  Sides,
  StoredEmailDocument,
  VideoBlock,
} from "./document";
import { flattenToV1, isLegacyDocument } from "./document";
import {
  BUTTON_ICON_HTML,
  isDesignedButton,
  resolveButtonDesign,
  type ButtonDesign,
} from "./buttons";
import { contrast, mix } from "./kit/palette";
import { googleFontsHref } from "./fonts";
import { htmlToText, linkText } from "./plain-text";
import { normalizeImageUrl, normalizeLinkUrl, sanitizeEmailDocument } from "./sanitize";
import { getEmailContainerShadow } from "./shadow";
import { socialIconSize, socialIconSrc, socialLabel } from "./social";
import {
  CLASSIC_TYPE_SCALE,
  HEADING_LEVEL_ROLE,
  typeCss,
  type TypeRole,
  type TypeScale,
} from "./typography";

export type CompiledEmail = {
  html: string;
  text: string;
};

/**
 * The flat view the classic single-card frame renders: every block in
 * document order. A document that is only its legacy section renders exactly
 * as it did before sections existed.
 */
type RenderDoc = EmailDocumentV1 & {
  /**
   * Width the blocks can use, before the side padding: the section's inner
   * width. Unset in the classic frame, where it is settings.maxWidth.
   */
  frameWidth?: number;
  /** Write the type-role classes the phone heading-scale rules target. */
  roleClasses?: boolean;
  /** Raw HTML blocks set aside while whitespace is collapsed (section layout). */
  rawHtml?: string[];
  /**
   * Section layout only: the colour links in rich text take. The classic
   * frame leaves links to the mail client, as it always has.
   */
  richLinkColor?: string;
  /** Section layout only: a row of two buttons stacks, full width, on phones. */
  stackButtons?: boolean;
};

export function compileEmailDocument(input: StoredEmailDocument): CompiledEmail {
  // Sanitized on every compile, not only on save: documents stored before
  // write-time sanitizing existed are still sent and previewed, and this is
  // the one function every preview and every send goes through. Either
  // document version is accepted; sanitizing upgrades v1 to v2.
  const clean = withNormalizedUrls(sanitizeEmailDocument(input));
  // Read before the style values are attribute-escaped below.
  const fontsHref = googleFontsHref(usedFontStacks(flattenToV1(clean)));
  const safe = withAttributeSafeStyles(clean);
  const document: RenderDoc = flattenToV1(safe);
  // A document that is still only its legacy section is the classic
  // single-card email, byte for byte. Everything else uses sections.
  const html = isLegacyDocument(safe)
    ? renderClassicFrame(document, fontsHref)
    : renderSectionLayout(safe, fontsHref);

  // Subject and preview text as a header, then the blocks, then the
  // unsubscribe line — each section separated by a blank line. Empty
  // sections are skipped, never the blank lines between them.
  const text = joinSections([
    [document.subject, document.settings.previewText].filter(Boolean).join("\n"),
    blocksToPlainText(document),
    "To unsubscribe: {{unsubscribe_url}}",
  ]);

  return { html, text };
}

/** The <head>, shared by both layouts. `extraRules` go inside the phone media query. */
function renderHead(document: RenderDoc, fontsHref: string | null, extraRules = ""): string {
  return `<!doctype html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="x-apple-disable-message-reformatting">
    <title>${escapeHtml(document.name)}</title>${fontsHref ? webFontLink(fontsHref) : ""}
    <!--[if mso]>
    <noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
    <![endif]-->
    <style>
      @media only screen and (max-width:480px) {
        .ls-col { display:block !important; width:100% !important; box-sizing:border-box; }
        .ls-gap { display:none !important; }
        .ls-col.ls-row { display:table-cell !important; width:auto !important; }${mobileRules(document)}${extraRules}
      }
    </style>
  </head>`;
}

/** The email as it was before sections: every block in one card. */
function renderClassicFrame(document: RenderDoc, fontsHref: string | null): string {
  const body = document.blocks
    .map((block) => renderBlock(block, document))
    .join("");
  const previewText = escapeHtml(document.settings.previewText);

  const maxWidth = document.settings.maxWidth;
  // Outlook on Windows ignores max-width, so without a fixed-width table
  // around it the content stretches to the full reading pane. The wrapper is
  // inside MSO conditional comments, so only Outlook sees it.
  return `${renderHead(document, fontsHref)}
  <body style="margin:0;padding:0;background:${document.settings.backgroundColor};">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${previewText}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${document.settings.backgroundColor};width:100%;">
      <tr>
        <td align="center" style="padding:${document.settings.padding}px 12px;">
          <!--[if mso]><table role="presentation" align="center" width="${maxWidth}" cellspacing="0" cellpadding="0" border="0" style="width:${maxWidth}px;"><tr><td><![endif]-->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:${maxWidth}px;background:${document.settings.contentColor};border-radius:${document.settings.radius}px;overflow:hidden;box-shadow:${getEmailContainerShadow(document.settings)};">
            ${body}
            ${renderUnsubscribe(document)}
          </table>
          <!--[if mso]></td></tr></table><![endif]-->
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

// ─── Section layout ───────────────────────────────────────────────────────────
//
// Each section is one row of the page table: a full-width band (its
// background spans the email) or an inset card inside the content width.
// Outlook on Windows gets fixed pixel widths through MSO conditional tables,
// and background images through VML (v:rect + v:fill, the Campaign Monitor
// "bulletproof background" pattern). Phone rules are classes in the one
// media query, written only for the sections that need them.

/** The phone rules a section needs, and the classes that carry them. */
type SectionClasses = { row: string[]; card: string[]; inner: string[] };

/**
 * The email with sections. Page padding above the first section and below
 * the last, the section gap as spacer rows (Outlook ignores margins), and
 * the unsubscribe line after the sections where no section can hide it.
 */
function renderSectionLayout(document: EmailDocument, fontsHref: string | null): string {
  const flat: RenderDoc = flattenToV1(document);
  const s = document.settings;
  const maxWidth = s.maxWidth;
  const rules: string[] = [];
  const rawHtml: string[] = [];
  const roleClasses = document.sections.some((section) => (section.mobile.headingScale ?? 1) !== 1);

  const gap = s.sectionGap ?? 0;
  const gapRow = gap
    ? `<tr><td height="${gap}" style="height:${gap}px;font-size:0;line-height:0;">&nbsp;</td></tr>`
    : "";

  const last = document.sections[document.sections.length - 1];
  // The unsubscribe line goes inside the last card when that card is always
  // shown, so the email ends on the card the way the classic layout does.
  // Otherwise it is its own row, which no section setting can hide.
  const unsubscribeInCard = last.layout === "inset" && last.mobile.visibility === "all";
  const unsubscribe = renderUnsubscribe(flat);

  if (document.sections.some((section) => section.blocks.some(isButtonPair))) {
    addRule(rules, ".ls-btable { width:100% !important; }");
    addRule(rules, ".ls-bcell a { display:block !important; }");
    addRule(rules, ".ls-bgap { display:block !important; width:auto !important; height:8px !important; }");
  }

  const rows = document.sections.map((section) => {
    const classes = sectionClasses(section, document, rules);
    const inner = renderSectionBlocks(section, flat, { roleClasses, rawHtml });
    const tail = section === last && unsubscribeInCard ? unsubscribe : "";
    const row =
      section.layout === "full"
        ? renderFullBand(section, inner, classes, s)
        : renderInsetCard(section, inner, classes, s, tail);
    return wrapVisibility(section, row);
  });

  const unsubscribeRow = unsubscribeInCard
    ? ""
    : `<tr><td align="center" style="padding:0 12px;">
<!--[if mso]><table role="presentation" align="center" width="${maxWidth}" cellspacing="0" cellpadding="0" border="0" style="width:${maxWidth}px;"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:${maxWidth}px;">
${unsubscribe}
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>`;

  const previewText = escapeHtml(s.previewText);
  const body = `
  <body style="margin:0;padding:0;background:${s.backgroundColor};">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${previewText}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${s.backgroundColor};width:100%;">
      <tr>
        <td style="padding:${s.padding}px 0;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;">
            ${rows.join(gapRow)}
            ${unsubscribeRow}
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const head = renderHead(flat, fontsHref, rules.map((rule) => `\n        ${rule}`).join(""));
  return restoreRawHtml(collapseWhitespace(head + body), rawHtml);
}

/** The section's blocks in their own table, at the section's inner width. */
function renderSectionBlocks(
  section: EmailSection,
  flat: RenderDoc,
  opts: { roleClasses: boolean; rawHtml: string[] },
): string {
  const ctx: RenderDoc = {
    ...flat,
    // A section's own text colour is the default for the blocks inside it.
    settings: section.textColor ? { ...flat.settings, textColor: section.textColor } : flat.settings,
    blocks: section.blocks,
    frameWidth: sectionFrameWidth(section, flat.settings.maxWidth),
    roleClasses: opts.roleClasses,
    rawHtml: opts.rawHtml,
    richLinkColor: readableLinkColor(section, flat.settings),
    stackButtons: true,
  };
  const blocks = section.blocks.map((block) => renderBlock(block, ctx)).join("");
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;">${blocks}
</table>`;
}

/**
 * The theme's link colour, unless it would be hard to see on the section's
 * background (a brand link on a dark band): then the section's text colour.
 */
function readableLinkColor(section: EmailSection, s: EmailDocumentV1["settings"]): string {
  const background =
    section.backgroundColor ?? (section.layout === "inset" ? s.contentColor : s.backgroundColor);
  const hex = /^#[0-9a-f]{6}$/i;
  if (hex.test(s.linkColor) && hex.test(background) && contrast(s.linkColor, background) < 3) {
    return section.textColor ?? s.textColor;
  }
  return s.linkColor;
}

/** Width inside a section's own side padding. Outlook image widths use it. */
function sectionFrameWidth(section: EmailSection, maxWidth: number): number {
  return Math.max(1, maxWidth - section.padding.left - section.padding.right);
}

function sidesCss(sides: Sides): string {
  return `${sides.top}px ${sides.right}px ${sides.bottom}px ${sides.left}px`;
}

/**
 * The classes a section needs on phones, with their rules pushed onto
 * `rules`. Classes are named by what they do, not by section, so sections
 * with the same settings share one rule and the <style> block grows with
 * the number of different settings, not of sections. A section that changes
 * nothing on phones gets no class and no rule.
 */
function sectionClasses(
  section: EmailSection,
  document: EmailDocument,
  rules: string[],
): SectionClasses {
  const classes: SectionClasses = { row: [], card: [], inner: [] };
  const mobile = section.mobile;
  if (mobile.visibility === "desktop") {
    classes.row.push("ls-hm");
    addRule(rules, ".ls-hm { display:none !important; }");
  } else if (mobile.visibility === "mobile") {
    classes.row.push("ls-sm");
    addRule(rules, ".ls-sm { display:table-cell !important; max-height:none !important; overflow:visible !important; }");
  }
  if (mobile.padding) {
    const p = mobile.padding;
    const name = `ls-p${p.top}-${p.right}-${p.bottom}-${p.left}`;
    classes.inner.push(name);
    addRule(rules, `.${name} { padding:${sidesCss(p)} !important; }`);
  }
  if (mobile.edgeToEdge && section.layout === "inset") {
    classes.row.push("ls-e");
    classes.card.push("ls-c");
    addRule(rules, ".ls-e { padding-left:0 !important; padding-right:0 !important; }");
    addRule(rules, ".ls-c { border-radius:0 !important; }");
  }
  const scale = mobile.headingScale ?? 1;
  if (scale !== 1) {
    const name = `ls-h${Math.round(scale * 100)}`;
    classes.row.push(name);
    const type = document.settings.typeScale ?? CLASSIC_TYPE_SCALE;
    for (const role of ["display", "h1", "h2"] as const) {
      addRule(rules, `.${name} .ls-t-${role} { font-size:${Math.round(type[role].size * scale)}px !important; }`);
    }
  }
  return classes;
}

/** Two buttons side by side: the pair that stacks on phones. */
function isButtonPair(block: EmailBlock): boolean {
  return block.type === "button" && !block.fullWidth && Boolean(block.secondaryLabel);
}

function addRule(rules: string[], rule: string) {
  if (!rules.includes(rule)) rules.push(rule);
}

function classAttr(classes: string[]): string {
  return classes.length ? ` class="${classes.join(" ")}"` : "";
}

/**
 * Phone-only sections are hidden inline (display:none, and mso-hide for
 * Outlook) and shown by their class; the whole row is also left out for
 * Outlook, which has no phone view. Desktop-only sections are hidden by a
 * class alone, so a client that ignores <style> shows them: the safe way
 * round.
 */
function wrapVisibility(section: EmailSection, row: string): string {
  return section.mobile.visibility === "mobile" ? `<!--[if !mso]><!-->${row}<!--<![endif]-->` : row;
}

function hiddenStyle(section: EmailSection): string {
  return section.mobile.visibility === "mobile"
    ? "display:none;max-height:0;overflow:hidden;mso-hide:all;"
    : "";
}

/** A CSS url() for a normalized http(s) URL: quotes, parens and spaces percent-encoded. */
function cssUrl(src: string): string {
  return src.replace(/["'()\s\\]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
}

function backgroundCss(color: string | undefined, image: EmailSection["backgroundImage"]): string {
  if (!image) return color ? `background:${color};` : "";
  const url = `url('${escapeAttribute(cssUrl(image.src))}')`;
  return `background:${color ? `${color} ` : ""}${url} ${image.position} / ${image.size} no-repeat;`;
}

/** VML around a cell's content, for a background image in Outlook on Windows. */
function vmlOpen(image: EmailSection["backgroundImage"], color: string, width: string): string {
  if (!image) return "";
  return `<!--[if gte mso 9]><v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="${width}"><v:fill type="frame" src="${escapeAttribute(image.src)}" color="${color}" /><v:textbox style="mso-fit-shape-to-text:true" inset="0,0,0,0"><![endif]-->`;
}

function vmlClose(image: EmailSection["backgroundImage"]): string {
  return image ? `<!--[if gte mso 9]></v:textbox></v:rect><![endif]-->` : "";
}

/** A band whose background spans the whole email; its content keeps the content width. */
function renderFullBand(
  section: EmailSection,
  inner: string,
  classes: SectionClasses,
  s: EmailDocument["settings"],
): string {
  const image = section.backgroundImage;
  const color = section.backgroundColor ?? (image ? s.backgroundColor : undefined);
  const attrs = `${color ? ` bgcolor="${color}"` : ""}${image ? ` background="${escapeAttribute(image.src)}"` : ""}`;
  return `<tr><td${classAttr(classes.row)} align="center" valign="top"${attrs} style="${hiddenStyle(section)}${backgroundCss(color, image)}">
${vmlOpen(image, color ?? s.backgroundColor, "mso-width-percent:1000;")}
<!--[if mso]><table role="presentation" align="center" width="${s.maxWidth}" cellspacing="0" cellpadding="0" border="0" style="width:${s.maxWidth}px;"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:${s.maxWidth}px;margin:0 auto;">
<tr><td${classAttr(classes.inner)} style="padding:${sidesCss(section.padding)};">${inner}</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
${vmlClose(image)}
</td></tr>`;
}

/**
 * A card inside the content width: the classic layout's 12px side gutter,
 * fill, radius, border and shadow. Outlook draws its corners square.
 */
function renderInsetCard(
  section: EmailSection,
  inner: string,
  classes: SectionClasses,
  s: EmailDocument["settings"],
  tail: string,
): string {
  const image = section.backgroundImage;
  const color = section.backgroundColor ?? s.contentColor;
  const border = section.border
    ? `border:${section.border.width}px ${section.border.style} ${section.border.color};`
    : "";
  const shadow = section.shadow ? `box-shadow:${getEmailContainerShadow(s)};` : "";
  const imageAttrs = image ? ` background="${escapeAttribute(image.src)}" bgcolor="${color}"` : "";
  return `<tr><td${classAttr(classes.row)} align="center" style="padding:0 12px;${hiddenStyle(section)}">
<!--[if mso]><table role="presentation" align="center" width="${s.maxWidth}" cellspacing="0" cellpadding="0" border="0" style="width:${s.maxWidth}px;"><tr><td><![endif]-->
<table${classAttr(classes.card)} role="presentation" width="100%" bgcolor="${color}" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:${s.maxWidth}px;background:${color};border-radius:${section.radius}px;overflow:hidden;${border}${shadow}">
<tr><td${classAttr(classes.inner)} valign="top"${imageAttrs} style="padding:${sidesCss(section.padding)};${image ? backgroundCss(color, image) : ""}">
${vmlOpen(image, color, `width:${s.maxWidth}px;`)}${inner}${vmlClose(image)}
</td></tr>${tail}
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>`;
}

/**
 * Drop the indentation between tags. The section layout only: the classic
 * frame stays byte for byte as it was. Newlines are kept, so text that
 * relied on whitespace between inline tags still has it; <pre> blocks and
 * raw HTML blocks (set aside in `rawHtml`) are left exactly as written.
 */
function collapseWhitespace(html: string): string {
  return html
    .split(/(<pre[\s\S]*?<\/pre>)/i)
    .map((part, i) => (i % 2 ? part : part.replace(/>\s*\n\s*</g, ">\n<").replace(/\n{2,}/g, "\n")))
    .join("");
}

const RAW_TOKEN = (i: number) => `\u0000ls-raw-${i}\u0000`;

function restoreRawHtml(html: string, rawHtml: string[]): string {
  return rawHtml.reduce((out, raw, i) => out.replace(RAW_TOKEN(i), () => raw), html);
}

/**
 * The unsubscribe line every email ends with. It is written here, not by a
 * block, so no document can leave it out. With a styled footer block it
 * takes that footer's band, alignment and colours, so the two read as one
 * footer; otherwise it is the small grey line it always was.
 */
function renderUnsubscribe(document: RenderDoc): string {
  const p = document.settings.padding;
  const ff = document.settings.fontFamily;
  const footer = [...document.blocks]
    .reverse()
    .find((block): block is FooterBlock => block.type === "footer");
  if (!footer || !isStyledFooter(footer)) {
    return `<tr>
              <td style="padding:24px ${p}px;" align="center">
                <p style="margin:0;font-family:${ff};font-size:12px;color:#999999;line-height:1.5;">
                  You received this email because you are subscribed to updates.<br>
                  <a href="{{unsubscribe_url}}" ses:no-track style="color:#999999;text-decoration:underline;">Unsubscribe</a>
                </p>
              </td>
            </tr>`;
  }
  const align = footer.align ?? "center";
  const color = footer.textColor ?? "#999999";
  const linkColor = footer.linkColor ?? color;
  const bg = footer.backgroundColor;
  // Directly under its footer, the line continues the footer's band; the
  // footer's own bottom padding is the gap between them.
  const last = document.blocks[document.blocks.length - 1] === footer;
  return `<tr>
              <td align="${align}"${bg ? ` bgcolor="${bg}"` : ""} style="padding:${last ? 0 : 24}px ${p}px 24px ${p}px;${bg ? `background:${bg};` : ""}">
                <p style="margin:0;font-family:${ff};font-size:12px;color:${color};line-height:1.5;text-align:${align};">
                  You received this email because you are subscribed to updates.<br>
                  <a href="{{unsubscribe_url}}" ses:no-track style="color:${linkColor};text-decoration:underline;">Unsubscribe</a>
                </p>
              </td>
            </tr>`;
}

/** A footer the user has styled: any colour, band or alignment of its own. */
function isStyledFooter(block: FooterBlock): boolean {
  return (
    block.backgroundColor !== undefined ||
    block.textColor !== undefined ||
    block.linkColor !== undefined ||
    block.align !== undefined
  );
}

/**
 * The web-font stylesheet, hidden from Outlook on Windows: when it sees a web
 * font it cannot load, it ignores the rest of the stack and falls back to
 * Times New Roman. Behind the conditional it never sees it and uses the
 * stack's web-safe fallback, as Gmail does.
 */
function webFontLink(href: string): string {
  return `
    <!--[if !mso]><!--><link href="${escapeAttribute(href)}" rel="stylesheet" type="text/css"><!--<![endif]-->`;
}

/** Every font-family list the email uses: theme body and heading fonts, and
 *  per-heading overrides. */
function usedFontStacks(document: RenderDoc): (string | undefined)[] {
  return [
    document.settings.fontFamily,
    document.settings.headingFontFamily,
    ...document.blocks.map((block) => (block.type === "heading" ? block.fontFamily : undefined)),
  ];
}

/** The theme's heading font: its own when set, otherwise the body font. */
function headingFont(document: RenderDoc): string {
  return document.settings.headingFontFamily ?? document.settings.fontFamily;
}

export function compilePlainText(input: StoredEmailDocument) {
  return blocksToPlainText(flattenToV1(withNormalizedUrls(sanitizeEmailDocument(input))));
}

function blocksToPlainText(document: RenderDoc) {
  return joinSections(document.blocks.flatMap((block) => blockToText(block)));
}

/** Non-empty sections, a blank line between each. */
function joinSections(sections: string[]): string {
  return sections
    .map((section) => section.trim())
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Turn every link and image field into a URL a mail client can use, or "".
 *
 * The editor stores URLs as typed, so this is where "example.com/signup"
 * becomes https://example.com/signup (as a bare host it would resolve
 * against the reader's webmail page) and anything outside http(s), mailto,
 * tel and {{unsubscribe_url}} is dropped. Done once, up front, so the HTML
 * and the plain-text part link to exactly the same places, and renderers
 * only have to handle "there is no link".
 */
function withNormalizedUrls(document: EmailDocument): EmailDocument {
  return {
    ...document,
    sections: document.sections.map((section) => ({
      ...section,
      backgroundImage: section.backgroundImage
        ? { ...section.backgroundImage, src: normalizeImageUrl(section.backgroundImage.src) }
        : undefined,
      blocks: section.blocks.map(withNormalizedBlockUrls),
    })),
  };
}

function withNormalizedBlockUrls(block: EmailBlock): EmailBlock {
    switch (block.type) {
      case "image":
        return {
          ...block,
          src: normalizeImageUrl(block.src),
          href: normalizeLinkUrl(block.href) || undefined,
        };
      case "button":
        return {
          ...block,
          href: normalizeLinkUrl(block.href),
          secondaryHref: normalizeLinkUrl(block.secondaryHref),
        };
      case "columns":
        return {
          ...block,
          columns: block.columns.map((column) => ({
            ...column,
            imageSrc: normalizeImageUrl(column.imageSrc),
            linkUrl: normalizeLinkUrl(column.linkUrl),
          })),
        };
      case "articleCard":
        return {
          ...block,
          imageSrc: normalizeImageUrl(block.imageSrc),
          linkUrl: normalizeLinkUrl(block.linkUrl),
        };
      case "video":
        return { ...block, url: normalizeLinkUrl(block.url) };
      case "social":
        return {
          ...block,
          links: block.links.map((link) => ({
            ...link,
            url: normalizeLinkUrl(link.url),
            // Without a usable icon, a custom link falls back to the
            // neutral tile rather than a broken image.
            iconSrc: normalizeImageUrl(link.iconSrc) || undefined,
          })),
        };
      case "logo":
        return {
          ...block,
          src: normalizeImageUrl(block.src),
          href: normalizeLinkUrl(block.href) || undefined,
        };
      default:
        return block;
    }
}

/**
 * A column's width as a percentage of the row, with one decimal, after the
 * gaps between columns. The gap cells keep a fixed pixel width, so the
 * column percentages have to leave room for them: when the percentages add
 * up to 100%, the table squeezes every gap to the width of its &nbsp;.
 */
function columnPercent(
  block: ColumnsBlock,
  column: ColumnsBlock["columns"][number],
  document: RenderDoc,
): number {
  const total = block.columns.reduce((sum, c) => sum + (c.width || 1), 0) || 1;
  const row = contentWidth(document);
  const cells = Math.max(0, row - block.gap * Math.max(0, block.columns.length - 1));
  return Math.round(((cells * (column.width || 1)) / total / row) * 1000) / 10;
}

function hasUnequalWidths(block: ColumnsBlock): boolean {
  return block.columns.some((c) => (c.width || 1) !== (block.columns[0]?.width || 1));
}

/** Class that pins a "stay in a row" column to its share on phones. */
function rowWidthClass(percent: number): string {
  return `ls-w${String(percent).replace(".", "-")}`;
}

/**
 * Extra rules for the mobile media query, only for features the email uses —
 * a document without them gets the media query it always had.
 *
 * Columns that stay in a row on phones normally go to width:auto, which
 * throws their ratio away; a row with unequal widths pins each cell to its
 * share instead.
 */
function mobileRules(document: RenderDoc): string {
  const rules = new Set<string>();
  if (document.blocks.some((block) => block.type === "articleCard")) {
    // Stacked article card: image above text, a gap between, and no side
    // padding left over from the desktop gutter.
    rules.add(".ls-col.ls-card-img { padding:0 0 16px 0 !important; }");
    rules.add(".ls-col.ls-card-text { padding:0 !important; }");
  }
  for (const block of document.blocks) {
    if (block.type !== "columns") continue;
    if (block.gap > 0) {
      // Stacked columns keep their gap as vertical space (the cell's own
      // height); a row that stays side by side keeps it as a cell.
      rules.add(
        block.mobile === "row"
          ? ".ls-gap.ls-cgap-row { display:table-cell !important; }"
          : ".ls-gap.ls-cgap { display:block !important; width:auto !important; }",
      );
    }
    if (block.mobile === "row" && hasUnequalWidths(block)) {
      for (const column of block.columns) {
        const percent = columnPercent(block, column, document);
        rules.add(`.ls-col.ls-row.${rowWidthClass(percent)} { width:${percent}% !important; }`);
      }
    }
  }
  return [...rules].map((rule) => `\n        ${rule}`).join("");
}

/** Width inside the content table's side padding, in pixels. */
function contentWidth(document: RenderDoc): number {
  return Math.max(1, (document.frameWidth ?? document.settings.maxWidth) - document.settings.padding * 2);
}

/** href="…" with a leading space, or nothing when there is no link. */
function hrefAttr(url: string | undefined): string {
  return url ? ` href="${escapeAttribute(url)}"` : "";
}

const BLOCK_STYLE_FIELDS = [
  "backgroundColor",
  "textColor",
  "borderColor",
  "columnBackgroundColor",
  "fontFamily",
  "pillColor",
  "pillTextColor",
  "buttonColor",
  "buttonTextColor",
  "secondaryButtonColor",
  "secondaryButtonTextColor",
  "cardBackground",
  "cardBorderColor",
  "linkColor",
  "barColor",
  "trackColor",
  "labelColor",
  "lineColor",
] as const;

/**
 * Colours and the font list are interpolated straight into style="…" by the
 * renderers below. sanitizeEmailDocument() has already checked that each one
 * is the kind of value it claims to be; escaping them as well means a quote
 * can never close the attribute early — and font lists legitimately contain
 * quotes ('Trebuchet MS'). Every other attribute value is escaped where it is
 * written, or is a number or an enum.
 */
function withAttributeSafeStyles(document: EmailDocument): EmailDocument {
  const settings = { ...document.settings } as Record<string, unknown>;
  for (const [key, value] of Object.entries(settings)) {
    if (key !== "previewText" && typeof value === "string") {
      settings[key] = escapeAttribute(value);
    }
  }
  const escapeBlock = (block: EmailBlock) => {
    const copy = { ...block } as Record<string, unknown>;
    for (const key of BLOCK_STYLE_FIELDS) {
      if (typeof copy[key] === "string") copy[key] = escapeAttribute(copy[key] as string);
    }
    return copy as EmailBlock;
  };
  const escapeOptional = (value: string | undefined) =>
    value === undefined ? undefined : escapeAttribute(value);
  return {
    ...document,
    settings: settings as EmailDocument["settings"],
    // Section colours go into style="" too, so they are escaped the same way
    // as block colours, and every block in every section is covered.
    sections: document.sections.map((section) => ({
      ...section,
      backgroundColor: escapeOptional(section.backgroundColor),
      textColor: escapeOptional(section.textColor),
      border: section.border
        ? { ...section.border, color: escapeAttribute(section.border.color) }
        : undefined,
      blocks: section.blocks.map(escapeBlock),
    })),
  };
}

function renderBlock(block: EmailBlock, document: RenderDoc): string {
  const inner = renderBlockInner(block, document);
  const bg = block.backgroundColor;
  const pt = block.paddingTop ?? 0;
  const pb = block.paddingBottom ?? 0;

  if (!bg && !pt && !pb) return inner;

  const style = [
    bg ? `background:${bg};` : "",
    pt || pb ? `padding-top:${pt}px;padding-bottom:${pb}px;` : "",
  ]
    .filter(Boolean)
    .join("");

  return `
            <tr>
              <td style="${style}">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  ${inner}
                </table>
              </td>
            </tr>`;
}

function renderBlockInner(block: EmailBlock, document: RenderDoc): string {
  switch (block.type) {
    case "text":
      return renderTextBlock(block, document);
    case "heading":
      return renderHeadingBlock(block, document);
    case "paragraph":
      return renderParagraphBlock(block, document);
    case "image": {
      // No usable image URL: an <img src=""> is a broken-image icon in
      // every client, so the block is left out of the email.
      if (!block.src) return "";
      // Centered like the editor canvas (margin:auto for modern clients,
      // align="center" for table-based ones). The width attribute is scaled
      // to the block's percentage so Outlook doesn't stretch partial-width
      // images to the full column.
      const frame = document.frameWidth ?? document.settings.maxWidth;
      const img = `<img src="${escapeAttribute(block.src)}" width="${Math.round((frame * block.width) / 100)}" alt="${escapeAttribute(block.alt)}" style="display:block;margin:0 auto;width:${block.width}%;max-width:${frame}px;height:auto;border:0;">`;
      const content = block.href
        ? `<a href="${escapeAttribute(block.href)}" style="display:block;text-decoration:none;">${img}</a>`
        : img;
      return `
            <tr>
              <td align="center" style="padding:0;">
                ${content}
              </td>
            </tr>`;
    }
    case "button":
      return renderButtonBlock(block, document);
    case "divider":
      return `
            <tr>
              <td style="padding:8px ${document.settings.padding}px 28px ${document.settings.padding}px;">
                <div style="height:1px;background:${block.textColor ?? document.settings.textColor};opacity:0.24;line-height:1px;font-size:1px;">&nbsp;</div>
              </td>
            </tr>`;
    case "spacer":
      return `
            <tr>
              <td style="height:${block.height}px;line-height:${block.height}px;font-size:1px;">&nbsp;</td>
            </tr>`;
    case "columns":
      return renderColumnsBlock(block, document);
    case "articleCard":
      return renderArticleCardBlock(block, document);
    case "rawHtml":
      return renderRawHtmlBlock(block, document);
    case "video":
      return renderVideoBlock(block, document);
    case "social":
      return renderSocialBlock(block, document);
    case "logo":
      return renderLogoBlock(block, document);
    case "footer":
      return renderFooterBlock(block, document);
    case "badge":
      return renderBadgeBlock(block, document);
    case "progress":
      return renderProgressBlock(block, document);
    case "agenda":
      return renderAgendaBlock(block, document);
  }
}

const HEX = /^#[0-9a-f]{6}$/i;

/** `color` washed towards `toward`, or `fallback` when either is not a plain hex. */
function wash(color: string, toward: string, amount: number, fallback: string): string {
  return HEX.test(color) && HEX.test(toward) ? mix(color, toward, amount) : fallback;
}

/**
 * The amount raised, the goal, and a bar. The bar is a one-row table whose
 * first cell is filled to the percentage, which every client draws (no
 * background images, no divs with widths). Outlook draws the ends square.
 */
function renderProgressBlock(block: ProgressBlock, document: RenderDoc) {
  const s = document.settings;
  const p = s.padding;
  const text = block.textColor ?? s.textColor;
  const pct = Math.round(Math.max(0, Math.min(100, block.percent)));
  const bar = block.barColor ?? s.buttonBackgroundColor;
  const track = block.trackColor ?? wash(bar, "#ffffff", 0.8, "#e6e6e6");
  const radius = block.rounded ? 999 : 0;
  const amountType = textType(document, "h1", "font-size:32px;line-height:1.15;font-weight:800;");
  const rest = pct < 100 ? `<td width="${100 - pct}%" style="width:${100 - pct}%;font-size:1px;line-height:1px;">&nbsp;</td>` : "";
  const fill = pct > 0
    ? `<td width="${pct}%" bgcolor="${bar}" style="width:${pct}%;height:14px;background:${bar};border-radius:${radius}px;font-size:1px;line-height:1px;">&nbsp;</td>`
    : `<td height="14" style="height:14px;font-size:1px;line-height:1px;">&nbsp;</td>`;
  const note = block.note.trim()
    ? ` &middot; ${escapeHtml(block.note)}`
    : "";
  return `
            <tr>
              <td style="padding:8px ${p}px 20px ${p}px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td valign="bottom" style="color:${text};font-family:${headingFont(document)};${amountType}letter-spacing:0;">${escapeHtml(block.raised)}</td>
                    <td valign="bottom" align="right" style="color:${text};font-family:${s.fontFamily};font-size:15px;line-height:1.4;">raised of <strong>${escapeHtml(block.goal)}</strong></td>
                  </tr>
                </table>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${track}" style="width:100%;margin-top:12px;background:${track};border-radius:${radius}px;">
                  <tr>${fill}${rest}</tr>
                </table>
                <p style="margin:10px 0 0 0;color:${text};font-family:${s.fontFamily};font-size:15px;line-height:1.5;"><strong>${pct}%</strong>${note}</p>
              </td>
            </tr>`;
}

/**
 * Rows split by hairlines: a narrow label column (a time or a number) and
 * the item with an optional detail line. The label column keeps its width
 * on phones, so the list reads the same everywhere.
 */
function renderAgendaBlock(block: AgendaBlock, document: RenderDoc) {
  const s = document.settings;
  const p = s.padding;
  const items = block.items.filter((item) => item.title.trim() || item.label.trim());
  if (!items.length) return "";
  const text = block.textColor ?? s.textColor;
  const label = block.labelColor ?? s.accentColor;
  const line = block.lineColor ?? wash(text, s.contentColor, 0.84, "#e5e5e5");
  const ff = s.fontFamily;
  const hasLabels = items.some((item) => item.label.trim());
  const rows = items
    .map((item, i) => {
      const edge = `border-top:1px solid ${line};${i === items.length - 1 ? `border-bottom:1px solid ${line};` : ""}`;
      const labelCell = hasLabels
        ? `<td width="76" valign="top" style="width:76px;padding:14px 12px 14px 0;${edge}color:${label};font-family:${ff};font-size:15px;line-height:1.5;font-weight:700;">${escapeHtml(item.label)}</td>`
        : "";
      const detail = item.detail.trim()
        ? `<br><span style="font-size:15px;opacity:0.8;">${escapeHtml(item.detail)}</span>`
        : "";
      return `<tr>${labelCell}<td valign="top" style="padding:14px 0;${edge}color:${text};font-family:${ff};font-size:16px;line-height:1.5;"><strong>${escapeHtml(item.title)}</strong>${detail}</td></tr>`;
    })
    .join("");
  return `
            <tr>
              <td style="padding:4px ${p}px 24px ${p}px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;">${rows}</table>
              </td>
            </tr>`;
}

const BADGE_SIZES: Record<BadgeSize, { font: number; py: number; px: number }> = {
  sm: { font: 11, py: 4, px: 10 },
  md: { font: 12, py: 6, px: 14 },
  lg: { font: 14, py: 8, px: 18 },
};

/**
 * A pill label as a one-cell table: the cell carries the fill and padding,
 * which Outlook honours (it ignores padding on inline elements). Outlook on
 * Windows draws the corners square.
 */
function badgePill(
  label: string,
  opts: {
    background: string;
    color: string;
    radius: number;
    size: BadgeSize;
    uppercase: boolean;
    fontFamily: string;
    align: string;
  },
): string {
  const z = BADGE_SIZES[opts.size];
  const caps = opts.uppercase ? "letter-spacing:1px;text-transform:uppercase;" : "letter-spacing:0;";
  return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="${opts.align}" style="border-collapse:separate;"><tr><td bgcolor="${opts.background}" style="background:${opts.background};border-radius:${opts.radius}px;padding:${z.py}px ${z.px}px;mso-padding-alt:${z.py}px ${z.px}px;color:${opts.color};font-family:${opts.fontFamily};font-size:${z.font}px;line-height:1.2;font-weight:700;${caps}white-space:nowrap;">${escapeHtml(label)}</td></tr></table>`;
}

function renderBadgeBlock(block: BadgeBlock, document: RenderDoc) {
  if (!block.text.trim()) return "";
  const p = document.settings.padding;
  const pill = badgePill(block.text, {
    background: block.pillColor ?? document.settings.accentColor,
    color: block.pillTextColor ?? "#ffffff",
    radius: block.radius,
    size: block.size,
    uppercase: block.uppercase,
    fontFamily: document.settings.fontFamily,
    align: block.align,
  });
  return `
            <tr>
              <td align="${block.align}" style="padding:24px ${p}px 0 ${p}px;">
                ${pill}
              </td>
            </tr>`;
}

function renderTextBlock(block: TextBlock, document: RenderDoc) {
  const textColor = block.textColor ?? document.settings.textColor;
  const ff = document.settings.fontFamily;
  const p = document.settings.padding;

  const eyebrow = !block.eyebrow
    ? ""
    : block.eyebrowStyle === "badge"
      ? `${badgePill(block.eyebrow, {
          background: document.settings.accentColor,
          color: "#ffffff",
          radius: 999,
          size: "sm",
          uppercase: true,
          fontFamily: ff,
          align: block.align,
        })}<div style="height:12px;line-height:12px;font-size:1px;">&nbsp;</div>`
      : `<p style="margin:0 0 8px 0;color:${document.settings.accentColor};font-family:${ff};font-size:12px;font-weight:700;letter-spacing:0;text-transform:uppercase;">${escapeHtml(block.eyebrow)}</p>`;

  const headingHtml = stripOuterP(block.heading);
  const bodyType = textType(document, "body", "font-size:16px;line-height:1.65;");
  const bodyHtml = styleBodyHtml(block.body, textColor, ff, bodyType, document.settings.typeScale, document.settings.headingFontFamily, document.richLinkColor);
  const headingType = textType(
    document,
    "h1",
    "font-size:30px;line-height:1.14;font-weight:800;letter-spacing:0;",
  );

  return `
            <tr>
              <td align="${block.align}" style="padding:28px ${p}px 18px ${p}px;">
                ${eyebrow}
                <h1${document.roleClasses ? ' class="ls-t-h1"' : ""} style="margin:0 0 12px 0;color:${textColor};font-family:${headingFont(document)};${headingType}">${headingHtml}</h1>
                <div style="margin:0;color:${textColor};font-family:${ff};${bodyType}">${bodyHtml}</div>
              </td>
            </tr>`;
}

function renderHeadingBlock(block: HeadingBlock, document: RenderDoc) {
  const textColor = block.textColor ?? document.settings.textColor;
  const ff = block.fontFamily ?? headingFont(document);
  const p = document.settings.padding;
  const scale = document.settings.typeScale;
  let type: string;
  if (scale || block.level === 0) {
    // Display has no classic size, so it always reads from a scale.
    const role = (scale ?? CLASSIC_TYPE_SCALE)[HEADING_LEVEL_ROLE[block.level]];
    type = typeCss({
      ...role,
      size: block.fontSize ?? role.size,
      weight: block.fontWeight ?? role.weight,
    });
  } else {
    const sizes: Record<1 | 2 | 3, string> = { 1: "32px", 2: "24px", 3: "18px" };
    const size = block.fontSize !== undefined ? `${block.fontSize}px` : sizes[block.level];
    type = `font-size:${size};line-height:1.2;font-weight:${block.fontWeight ?? 800};`;
  }
  const base = `color:${textColor};font-family:${ff};${type}`;
  // The editor can emit multi-paragraph headings. Block-level <p> tags inside
  // an <h1> get split apart by HTML parsers (losing every inline style), so
  // render in a <div> — like the canvas does — and style inner <p>s directly.
  // stripOuterP only handles a single paragraph; leave multi-paragraph HTML
  // intact so every line keeps its wrapper.
  const paragraphCount = (block.text.match(/<p[\s>]/gi) ?? []).length;
  const source = paragraphCount > 1 ? block.text : stripOuterP(block.text);
  const text = source.replace(
    /<p(\s[^>]*)?>(?!<\/p>)/g,
    (_, attrs = "") => mergeStyle("p", `margin:0;${base}`, attrs),
  );
  // A heading with its own size keeps it on phones too.
  const role =
    document.roleClasses && block.fontSize === undefined && block.level !== 3
      ? ` class="ls-t-${HEADING_LEVEL_ROLE[block.level]}"`
      : "";
  return `
            <tr>
              <td align="${block.align}" style="padding:24px ${p}px 12px ${p}px;">
                <div${role} style="margin:0;${base}">${text}</div>
              </td>
            </tr>`;
}

function renderParagraphBlock(block: ParagraphBlock, document: RenderDoc) {
  const textColor = block.textColor ?? document.settings.textColor;
  const ff = document.settings.fontFamily;
  const p = document.settings.padding;
  const bodyType = textType(document, "body", "font-size:16px;line-height:1.65;");
  const bodyHtml = styleBodyHtml(block.body, textColor, ff, bodyType, document.settings.typeScale, document.settings.headingFontFamily, document.richLinkColor);
  return `
            <tr>
              <td align="${block.align}" style="padding:8px ${p}px 16px ${p}px;">
                <div style="margin:0;color:${textColor};font-family:${ff};${bodyType}">${bodyHtml}</div>
              </td>
            </tr>`;
}

function renderVideoBlock(block: VideoBlock, document: RenderDoc) {
  const p = document.settings.padding;
  return `
            <tr>
              <td style="padding:16px ${p}px;">
                <a${hrefAttr(block.url)} style="display:block;background:#111;text-align:center;padding:48px 24px;text-decoration:none;border-radius:4px;">
                  <p style="margin:0;color:#ffffff;font-family:${document.settings.fontFamily};font-size:18px;font-weight:700;">&#9654; Watch video</p>
                </a>
                ${block.caption ? `<p style="margin:8px 0 0;color:${document.settings.textColor};font-family:${document.settings.fontFamily};font-size:13px;text-align:center;">${escapeHtml(block.caption)}</p>` : ""}
              </td>
            </tr>`;
}

/**
 * Where social icon PNGs are served from.
 *
 * Absolute, always: a recipient's mail client has no origin to resolve
 * "/social/x.png" against. On the server (the send path) APP_URL wins; in the
 * browser, where a non-public env var is simply undefined, this falls back to
 * production — which is correct, because what the preview must show is what
 * the recipient will actually load.
 */
const SOCIAL_ASSET_BASE =
  (typeof process !== "undefined" ? process.env.APP_URL : undefined) ??
  "https://letterstack.site";

function renderSocialBlock(block: SocialBlock, document: RenderDoc) {
  const p = document.settings.padding;
  // Real brand icons as images — email clients drop inline SVG and icon
  // fonts, so these are the PNGs generated by scripts/generate-social-icons.ts
  // at 2x and displayed at 32px.
  //
  // A link with no URL is dropped rather than shipped as <a href="">: the
  // canvas still shows it (it is being edited), but a dead icon in a
  // recipient's inbox helps nobody.
  const links = block.links
    .filter((link) => link.url)
    .map((link) => {
      const label = escapeAttribute(socialLabel(link));
      const src = escapeAttribute(socialIconSrc(link, SOCIAL_ASSET_BASE, block.iconStyle));
      // width/height as attributes as well as CSS: Outlook sizes from the
      // attributes and ignores the style. border:0 kills its blue link ring.
      // Bare glyphs (dark, light) are smaller and sit further apart.
      const size = socialIconSize(block.iconStyle);
      const margin = size === 32 ? 4 : 6;
      return `<a${hrefAttr(link.url)} title="${label}" style="display:inline-block;margin:0 ${margin}px;text-decoration:none;"><img src="${src}" alt="${label}" width="${size}" height="${size}" style="display:block;width:${size}px;height:${size}px;border:0;outline:none;text-decoration:none;" /></a>`;
    })
    .join("");
  return `
            <tr>
              <td align="${block.align}" style="padding:16px ${p}px;">
                ${links}
              </td>
            </tr>`;
}

function renderLogoBlock(block: LogoBlock, document: RenderDoc) {
  const p = document.settings.padding;
  if (!block.src) {
    return `<tr><td style="padding:16px ${p}px;height:60px;"></td></tr>`;
  }
  // Outlook sizes images from the width attribute and ignores CSS widths;
  // without one it shows the logo at its natural size. Same maths as the
  // style: a percentage of the content width, capped at 200px.
  const pixels = Math.min(200, Math.round((contentWidth(document) * block.width) / 100));
  const img = `<img src="${escapeAttribute(block.src)}" alt="${escapeAttribute(block.alt)}" width="${pixels}" style="display:inline-block;width:${block.width}%;max-width:200px;height:auto;border:0;">`;
  return `
            <tr>
              <td align="${block.align}" style="padding:16px ${p}px;">
                ${block.href ? `<a href="${escapeAttribute(block.href)}" style="display:inline-block;">${img}</a>` : img}
              </td>
            </tr>`;
}

function renderFooterBlock(block: FooterBlock, document: RenderDoc) {
  const p = document.settings.padding;
  if (isStyledFooter(block)) {
    const align = block.align ?? "center";
    const color = block.textColor;
    // On a band of its own colour the hairline divider is noise.
    const divider = block.backgroundColor ? "" : "border-top:1px solid rgba(0,0,0,0.08);";
    return `
            <tr>
              <td align="${align}" style="padding:24px ${p}px;${divider}">
                <p style="margin:0 0 4px 0;font-family:${document.settings.fontFamily};font-size:13px;color:${color ?? "#888"};text-align:${align};">© ${escapeHtml(block.companyName)}</p>
                <p style="margin:0;font-family:${document.settings.fontFamily};font-size:12px;color:${color ?? "#aaa"};text-align:${align};">${escapeHtml(block.address)}</p>
              </td>
            </tr>`;
  }
  return `
            <tr>
              <td align="center" style="padding:24px ${p}px;border-top:1px solid rgba(0,0,0,0.08);">
                <p style="margin:0 0 4px 0;font-family:${document.settings.fontFamily};font-size:13px;color:#888;">© ${escapeHtml(block.companyName)}</p>
                <p style="margin:0;font-family:${document.settings.fontFamily};font-size:12px;color:#aaa;">${escapeHtml(block.address)}</p>
              </td>
            </tr>`;
}

function renderColumnsBlock(block: ColumnsBlock, document: RenderDoc): string {
  const p = document.settings.padding;
  const total = block.columns.reduce((sum, c) => sum + (c.width || 1), 0) || 1;
  const valign =
    block.valign === "middle" ? "middle" : block.valign === "bottom" ? "bottom" : "top";
  const border =
    block.borderStyle === "none"
      ? ""
      : `border:1px ${block.borderStyle} ${block.borderColor};`;
  const radius = block.borderRadius ? `border-radius:${block.borderRadius}px;` : "";
  const bg = block.columnBackgroundColor ? `background:${block.columnBackgroundColor};` : "";

  // On mobile, columns stack to full width unless the block opts to stay in a
  // row; a row with unequal widths keeps them (see mobileRules).
  const pinWidths = block.mobile === "row" && hasUnequalWidths(block);
  const colClassFor = (column: ColumnsBlock["columns"][number]) =>
    block.mobile === "row"
      ? `ls-col ls-row${pinWidths ? ` ${rowWidthClass(columnPercent(block, column, document))}` : ""}`
      : "ls-col";
  const ff = document.settings.fontFamily;
  // The block's own text colour, as the canvas shows it.
  const textColor = block.textColor ?? document.settings.textColor;

  // "Reverse" stacks the last column first on mobile. The cells are written
  // in reverse order inside a dir="rtl" row, so a desktop client still lays
  // them out left to right; when the media query turns them into blocks they
  // stack in source order, which is the reversed one. Each cell sets
  // dir="ltr" back so its own text is unaffected.
  const reverse = block.mobile === "stack-reverse";
  const ordered = reverse ? [...block.columns].reverse() : block.columns;
  const columnHeadingType = textType(
    document,
    "h3",
    "font-size:18px;line-height:1.25;font-weight:800;",
  );
  const columnBodyType = textType(document, "small", "font-size:14px;line-height:1.55;");

  const cells = ordered
    .map((column) => {
      const widthPct = columnPercent(block, column, document);
      // A numeric width for Outlook, which ignores width:100% on images and
      // would show them at natural size: the column's share of the row,
      // less the gaps, the cell padding and the border.
      const cellsWidth =
        contentWidth(document) - block.gap * Math.max(0, block.columns.length - 1);
      const imageWidth = Math.max(
        1,
        Math.floor(
          (cellsWidth * (column.width || 1)) / total -
            block.cellPadding * 2 -
            (block.borderStyle === "none" ? 0 : 2),
        ),
      );
      const image = column.showImage
        ? column.imageSrc
          ? `<img src="${escapeAttribute(column.imageSrc)}" alt="${escapeAttribute(column.imageAlt)}" width="${imageWidth}" style="display:block;width:100%;height:auto;border:0;border-radius:${Math.max(4, block.borderRadius)}px;margin:0 0 14px 0;">`
          : `<div style="height:132px;border-radius:${Math.max(4, block.borderRadius)}px;background:#e8e8e8;color:#888;font-family:${ff};font-size:18px;font-weight:700;line-height:132px;text-align:center;margin:0 0 14px 0;">Image</div>`
        : "";
      // The small label keeps its exact declarations, so older emails compile unchanged.
      const eyebrowType =
        block.eyebrowSize === "label"
          ? "font-size:13px;font-weight:700;letter-spacing:1px;"
          : "font-size:11px;font-weight:700;letter-spacing:0;";
      const eyebrow = column.eyebrow
        ? `<p style="margin:0 0 6px 0;color:${document.settings.accentColor};font-family:${ff};${eyebrowType}text-transform:uppercase;">${escapeHtml(column.eyebrow)}</p>`
        : "";
      const bodyHtml = styleBodyHtml(column.body, textColor, ff, columnBodyType, document.settings.typeScale, document.settings.headingFontFamily, document.richLinkColor);
      const cta =
        column.showCta && (column.linkLabel || column.linkUrl)
          ? `<a${hrefAttr(column.linkUrl)} style="color:${document.settings.linkColor};font-family:${ff};font-size:13px;font-weight:700;text-decoration:none;">${escapeHtml(column.linkLabel || "Learn more")} →</a>`
          : "";
      const inner = `
                        ${image}
                        ${eyebrow}
                        <h3 style="margin:0 0 8px 0;color:${textColor};font-family:${headingFont(document)};${columnHeadingType}">${stripOuterP(column.heading)}</h3>
                        <div style="margin:0 0 ${cta ? "12px" : "0"} 0;color:${textColor};font-family:${ff};${columnBodyType}">${bodyHtml}</div>
                        ${cta}`;
      return `
                    <td class="${colClassFor(column)}"${reverse ? ' dir="ltr"' : ""} valign="${valign}" width="${widthPct}%" style="width:${widthPct}%;vertical-align:${valign};padding:${block.cellPadding}px;${bg}${border}${radius}box-sizing:border-box;">
                      ${inner}
                    </td>`;
    })
    .join(
      block.gap > 0
        ? `<td class="ls-gap ${block.mobile === "row" ? "ls-cgap-row" : "ls-cgap"}" width="${block.gap}" style="width:${block.gap}px;height:${block.gap}px;font-size:1px;line-height:1px;">&nbsp;</td>`
        : `<td class="ls-gap" width="0" style="width:0px;font-size:1px;line-height:1px;">&nbsp;</td>`,
    );

  return `
            <tr>
              <td style="padding:4px ${p}px 24px ${p}px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"${reverse ? ' dir="rtl"' : ""}>
                  <tr>
                    ${cells}
                  </tr>
                </table>
              </td>
            </tr>`;
}

function renderArticleCardBlock(
  block: ArticleCardBlock,
  document: RenderDoc
) {
  // Card styling (all optional): a framed table around the row.
  const card = hasCardStyle(block);
  const cardPadding = card ? (block.cardPadding ?? 0) : 0;
  const cardBorder = card && block.cardBorderColor ? 1 : 0;
  // 40% of the row beside a 16px gutter; numeric for Outlook (see columns).
  const imageWidth = Math.floor(
    (contentWidth(document) - cardPadding * 2 - cardBorder * 2 - 16) * 0.4,
  );
  // Image on the right: the cells are written image first inside a dir="rtl"
  // row, so desktop clients still show the image on the right, and when the
  // phone media query turns the cells into blocks the image stacks first.
  // Each cell sets dir="ltr" back for its own content.
  const right = block.imagePosition === "right";
  const ltr = right ? ' dir="ltr"' : "";
  const imageCell = `
                    <td class="ls-col ls-card-img"${ltr} width="40%" valign="top" style="padding:0;">
                      <img src="${escapeAttribute(block.imageSrc)}" alt="${escapeAttribute(block.imageAlt)}" width="${imageWidth}" style="display:block;width:100%;height:auto;border:0;border-radius:${block.imageRadius ?? 4}px;">
                    </td>`;

  const textColor = block.textColor ?? document.settings.textColor;
  const ff = document.settings.fontFamily;
  const headlineType = textType(document, "h3", "font-size:18px;line-height:1.3;font-weight:800;");
  const bodyType = textType(document, "small", "font-size:14px;line-height:1.6;");
  const bodyHtml = styleBodyHtml(block.body, textColor, ff, bodyType, document.settings.typeScale, document.settings.headingFontFamily, document.richLinkColor);
  const showCta = block.showCta ?? Boolean(block.linkUrl);
  const ctaStyle = block.ctaStyle ?? "link";
  const cta =
    showCta && (block.linkLabel || block.linkUrl)
      ? ctaStyle === "button"
        ? `<a${hrefAttr(block.linkUrl)} style="display:inline-block;background:${document.settings.buttonBackgroundColor};color:${document.settings.buttonTextColor};border:1px solid transparent;text-decoration:none;font-family:${ff};font-size:${Math.max(12, document.settings.buttonFontSize - 2)}px;font-weight:700;line-height:1;padding:${Math.max(7, document.settings.buttonPaddingY - 5)}px ${Math.max(12, document.settings.buttonPaddingX - 6)}px;border-radius:${document.settings.buttonRadius}px;">${escapeHtml(block.linkLabel || "Read more")}</a>`
        : `<a${hrefAttr(block.linkUrl)} style="color:${document.settings.linkColor};font-family:${ff};font-size:14px;font-weight:700;text-decoration:none;">${escapeHtml(block.linkLabel || "Read more")} →</a>`
      : "";

  const textCell = `
                    <td class="ls-col ls-card-text"${ltr} width="60%" valign="top" style="padding:0 0 0 ${block.imagePosition === "left" ? "16" : "0"}px;">
                      <h2 style="margin:0 0 10px 0;color:${textColor};font-family:${headingFont(document)};${headlineType}">${stripOuterP(block.headline)}</h2>
                      <div style="margin:0 0 14px 0;color:${textColor};font-family:${ff};${bodyType}">${bodyHtml}</div>
                      ${cta}
                    </td>`;

  const cells = `${imageCell}<td class="ls-gap" width="16" style="font-size:1px;line-height:1px;">&nbsp;</td>${textCell}`;

  const row = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"${right ? ' dir="rtl"' : ""}>
                  <tr>
                    ${cells}
                  </tr>
                </table>`;

  const framed = card
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"${block.cardBackground ? ` bgcolor="${block.cardBackground}"` : ""} style="border-collapse:separate;${block.cardBackground ? `background:${block.cardBackground};` : ""}${block.cardBorderColor ? `border:1px solid ${block.cardBorderColor};` : ""}${block.cardRadius ? `border-radius:${block.cardRadius}px;` : ""}">
                  <tr>
                    <td style="padding:${cardPadding}px;">
                ${row}
                    </td>
                  </tr>
                </table>`
    : row;

  return `
            <tr>
              <td style="padding:16px ${document.settings.padding}px;">
                ${framed}
              </td>
            </tr>`;
}

function hasCardStyle(block: ArticleCardBlock): boolean {
  return (
    block.cardBackground !== undefined ||
    block.cardBorderColor !== undefined ||
    block.cardRadius !== undefined ||
    block.cardPadding !== undefined
  );
}

function renderRawHtmlBlock(block: RawHtmlBlock, document: RenderDoc) {
  // In the section layout the markup is set aside while whitespace is
  // collapsed, then put back exactly as written.
  const html = document.rawHtml
    ? RAW_TOKEN(document.rawHtml.push(block.html) - 1)
    : block.html;
  return `
            <tr>
              <td style="padding:24px ${document.settings.padding}px;color:${block.textColor ?? document.settings.textColor};font-family:${document.settings.fontFamily};${textType(document, "body", "font-size:16px;line-height:1.6;")}">
                ${html}
              </td>
            </tr>`;
}

/**
 * The plain-text part, block by block. Rich text goes through htmlToText(),
 * so links keep their URLs ("text (url)"), lists keep their bullets and
 * paragraphs keep their breaks. URLs here are the normalized ones the HTML
 * uses, so both parts link to the same places.
 */
function blockToText(block: EmailBlock): string[] {
  switch (block.type) {
    case "text":
      return [block.eyebrow ?? "", htmlToText(block.heading), htmlToText(block.body)];
    case "heading":
      return [htmlToText(block.text)];
    case "paragraph":
      return [htmlToText(block.body)];
    case "image":
      return [block.src && block.href ? linkText(block.alt || "Image", block.href) : ""];
    case "button":
      // The trailing icon is decoration; the plain-text part keeps the label.
      return getButtonItems(block).map((button) => linkText(button.label, button.href));
    case "divider":
    case "spacer":
      return [];
    case "columns":
      return block.columns.map((column) =>
        joinSections([
          column.eyebrow ?? "",
          htmlToText(column.heading),
          htmlToText(column.body),
          column.showCta && (column.linkLabel || column.linkUrl)
            ? linkText(column.linkLabel || "Learn more", column.linkUrl)
            : "",
        ]),
      );
    case "articleCard":
      return [
        htmlToText(block.headline),
        htmlToText(block.body),
        (block.showCta ?? Boolean(block.linkUrl)) && (block.linkLabel || block.linkUrl)
          ? linkText(block.linkLabel || "Read more", block.linkUrl)
          : "",
      ];
    case "rawHtml":
      // Derived from the markup at send time: the stored text was a lossy
      // tag strip, and older documents may not have one at all.
      return [htmlToText(block.html) || block.text];
    case "video":
      return [block.url ? linkText(block.caption || "Watch video", block.url) : ""];
    case "social":
      // Same filter as the HTML — a link with no usable URL isn't in the
      // email, so it isn't in the plain-text part either.
      return [
        block.links
          .filter((l) => l.url)
          .map((l) => `${socialLabel(l)}: ${l.url}`)
          .join("\n"),
      ];
    case "logo":
      return [block.src && block.href ? linkText(block.alt, block.href) : ""];
    case "badge":
      return [block.text];
    case "progress": {
      const pct = Math.round(Math.max(0, Math.min(100, block.percent)));
      return [[`${block.raised} raised of ${block.goal} (${pct}%)`, block.note].filter((l) => l.trim()).join("\n")];
    }
    case "agenda":
      return [
        block.items
          .filter((item) => item.title.trim() || item.label.trim())
          .map((item) => [item.label, item.title].filter((l) => l.trim()).join("  ") + (item.detail.trim() ? ` (${item.detail})` : ""))
          .join("\n"),
      ];
    case "footer":
      // The compiler already appends a guaranteed unsubscribe section to every
      // email, so the footer block carries only the identity lines.
      return [[block.companyName, block.address].filter(Boolean).join("\n")];
    default:
      return [];
  }
}

export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttribute(value: string) {
  return escapeHtml(value).replaceAll("`", "&#096;");
}

function stripOuterP(html: string): string {
  const stripped = html
    .replace(/^<p[^>]*>([\s\S]*?)<\/p>\s*$/i, "$1")
    .trim();
  return stripped || html;
}

/**
 * Type declarations for one role: from the document's type scale when it has
 * one, otherwise the classic declarations the compiler always wrote there —
 * passed in literally, so a document without a scale compiles byte for byte
 * as before.
 */
function textType(document: RenderDoc, role: TypeRole, classic: string): string {
  const scale = document.settings.typeScale;
  return scale ? typeCss(scale[role]) : classic;
}

/**
 * Inline styles for every element of a rich-text field. `type` is the run's
 * font declarations (see textType); with a type scale, headings inside the
 * text take the scale's H2/H3 instead of the classic fixed sizes.
 */
function styleBodyHtml(
  html: string,
  color: string,
  fontFamily: string,
  type: string,
  scale?: TypeScale,
  headingFontFamily?: string,
  linkColor?: string,
): string {
  const base = `color:${color};font-family:${fontFamily};${type}`;
  // Only written when the theme has its own heading font, so documents
  // without one keep their exact output.
  const headingFontDecl = headingFontFamily ? `font-family:${headingFontFamily};` : "";
  const h2Type = (scale ? typeCss(scale.h2) : "font-size:20px;font-weight:800;") + headingFontDecl;
  const h3Type = (scale ? typeCss(scale.h3) : "font-size:16px;font-weight:700;") + headingFontDecl;
  return html
    .replace(
      /<p(\s[^>]*)?>(?!<\/p>)/g,
      (_, a = "") => mergeStyle("p", `margin:0 0 8px 0;${base}`, a)
    )
    .replace(
      /<h2(\s[^>]*)?>(?!<\/h2>)/g,
      (_, a = "") =>
        mergeStyle(
          "h2",
          `margin:0 0 10px 0;${base}${h2Type}`,
          a
        )
    )
    .replace(
      /<h3(\s[^>]*)?>(?!<\/h3>)/g,
      (_, a = "") =>
        mergeStyle(
          "h3",
          `margin:0 0 8px 0;${base}${h3Type}`,
          a
        )
    )
    .replace(
      /<blockquote(\s[^>]*)?>(?!<\/blockquote>)/g,
      (_, a = "") =>
        mergeStyle(
          "blockquote",
          `margin:0 0 12px 0;padding:8px 12px;border-left:3px solid rgba(0,0,0,0.15);${base}`,
          a
        )
    )
    .replace(
      /<ul(\s[^>]*)?>(?!<\/ul>)/g,
      (_, a = "") =>
        mergeStyle("ul", `margin:0 0 8px 0;padding-left:20px;${base}`, a)
    )
    .replace(
      /<ol(\s[^>]*)?>(?!<\/ol>)/g,
      (_, a = "") =>
        mergeStyle("ol", `margin:0 0 8px 0;padding-left:20px;${base}`, a)
    )
    .replace(
      /<li(\s[^>]*)?>(?!<\/li>)/g,
      (_, a = "") => mergeStyle("li", `margin:0 0 4px 0;${base}`, a)
    )
    .replace(/<a(\s[^>]*)?>/g, (match, a = "") =>
      linkColor ? mergeStyle("a", `color:${linkColor};`, a) : match
    );
}

function mergeStyle(tag: string, baseStyle: string, attrs: string): string {
  const styleMatch = attrs.match(/style="([^"]*)"/);
  if (styleMatch) {
    return `<${tag}${attrs.replace(/style="[^"]*"/, `style="${baseStyle}${styleMatch[1]}"`)}>`;
  }
  return `<${tag} style="${baseStyle}"${attrs}>`;
}

function getButtonColors(
  variant: ButtonVariant | undefined,
  document: RenderDoc,
) {
  if (variant === "secondary") {
    return {
      backgroundColor: document.settings.secondaryButtonBackgroundColor,
      color: document.settings.secondaryButtonTextColor,
    };
  }

  return {
    backgroundColor: document.settings.buttonBackgroundColor,
    color: document.settings.buttonTextColor,
  };
}

function getButtonItems(block: ButtonBlock) {
  return [
    {
      label: block.label,
      href: block.href,
      variant: block.variant ?? "primary",
    },
    block.secondaryLabel
      ? {
          label: block.secondaryLabel,
          href: block.secondaryHref ?? "",
          variant: block.secondaryVariant ?? "secondary",
        }
      : null,
  ].filter(Boolean) as {
    label: string;
    href: string;
    variant: ButtonVariant;
  }[];
}

/**
 * Buttons are table cells, not padded links. Outlook on Windows ignores
 * padding (and display:inline-block) on an <a>, which leaves a bare
 * underlined word. This is the usual hybrid: the cell carries the colour,
 * border and radius, plus mso-padding-alt so Outlook pads the cell; every
 * other client pads the link itself, so the whole button stays clickable.
 * No VML, so Outlook shows square corners.
 */
function renderButtonCell(
  button: { label: string; href: string; variant: ButtonVariant },
  document: RenderDoc,
  full: boolean,
): string {
  const s = document.settings;
  const colors = getButtonColors(button.variant, document);
  const border =
    button.variant === "secondary"
      ? `border:1px solid ${s.secondaryButtonTextColor};`
      : `border:1px solid ${colors.backgroundColor};`;
  const padding = `${s.buttonPaddingY}px ${s.buttonPaddingX}px`;
  const width = full ? ' width="100%"' : "";
  return `<td align="center" bgcolor="${colors.backgroundColor}"${width} style="background:${colors.backgroundColor};${border}border-radius:${s.buttonRadius}px;mso-padding-alt:${padding};">
                      <a${hrefAttr(button.href)} style="display:${full ? "block" : "inline-block"};padding:${padding};mso-padding-alt:0;color:${colors.color};font-family:${s.fontFamily};font-size:${s.buttonFontSize}px;font-weight:700;line-height:1;text-decoration:none;border-radius:${s.buttonRadius}px;"><span style="color:${colors.color};">${escapeHtml(button.label)}</span></a>
                    </td>`;
}

/**
 * A designed button: the theme-token cell above, plus VML. Outlook on Windows
 * draws a <v:roundrect> — rounded corners, fill and border intact — and every
 * other client gets the padded link. VML needs a fixed width and height, so
 * the width is estimated from the label (full-width buttons use the content
 * width); the label is centred inside it, so an estimate a little wide is
 * harmless.
 */
function renderDesignedButtonCell(
  button: { label: string; href: string },
  design: ButtonDesign,
  document: RenderDoc,
  full: boolean,
): string {
  const ff = document.settings.fontFamily;
  const label = escapeHtml(button.label) + (design.icon ? `&nbsp;${BUTTON_ICON_HTML[design.icon]}` : "");
  const lineHeight = Math.round(design.fontSize * 1.2);
  const height = lineHeight + design.paddingY * 2 + 2;
  const width = full
    ? contentWidth(document)
    : Math.ceil(
        button.label.length * design.fontSize * 0.6 +
          (design.icon ? design.fontSize * 1.2 : 0) +
          design.paddingX * 2 +
          2,
      );
  const arcsize = Math.min(50, Math.round((design.radius / height) * 100));
  const href = hrefAttr(button.href);
  return `<td align="center"${full ? ' width="100%"' : ""} style="border-radius:${design.radius}px;">
                      <!--[if mso]>
                      <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word"${href} style="height:${height}px;v-text-anchor:middle;width:${width}px;" arcsize="${arcsize}%" strokecolor="${design.border}" strokeweight="1px" fillcolor="${design.background}">
                        <w:anchorlock/>
                        <center style="color:${design.color};font-family:${ff};font-size:${design.fontSize}px;font-weight:bold;">${label}</center>
                      </v:roundrect>
                      <![endif]-->
                      <!--[if !mso]><!--><a${href} style="display:${full ? "block" : "inline-block"};background:${design.background};border:1px solid ${design.border};border-radius:${design.radius}px;color:${design.color};font-family:${ff};font-size:${design.fontSize}px;font-weight:700;line-height:${lineHeight}px;padding:${design.paddingY}px ${design.paddingX}px;text-align:center;text-decoration:none;"><span style="color:${design.color};">${label}</span></a><!--<![endif]-->
                    </td>`;
}

function renderButtonBlock(block: ButtonBlock, document: RenderDoc) {
  const p = document.settings.padding;
  const full = block.fullWidth ?? false;
  const designed = isDesignedButton(block);
  const cells = getButtonItems(block).map((button, index) =>
    designed
      ? renderDesignedButtonCell(
          button,
          resolveButtonDesign(
            block,
            index === 0 ? "primary" : "secondary",
            button.variant,
            document.settings,
          ),
          document,
          full,
        )
      : renderButtonCell(button, document, full),
  );

  // Stretched buttons fill the content width, one per row, 8px apart; the
  // others sit side by side, 8px apart — the same spacing as the canvas.
  // In the section layout a pair of buttons stacks on phones, each one full
  // width, instead of squeezing two labels onto one line.
  const stack = document.stackButtons && !full && cells.length > 1;
  const rowCells = stack ? cells.map((cell) => cell.replace(/^<td /, '<td class="ls-col ls-bcell" ')) : cells;
  const rows = full
    ? cells
        .map((cell) => `<tr>${cell}</tr>`)
        .join(`<tr><td height="8" style="height:8px;font-size:1px;line-height:1px;">&nbsp;</td></tr>`)
    : `<tr>${rowCells.join(`<td${stack ? ' class="ls-bgap"' : ""} width="8" style="width:8px;font-size:1px;line-height:1px;">&nbsp;</td>`)}</tr>`;

  return `
            <tr>
              <td align="${full ? "center" : block.align}" style="padding:4px ${p}px 20px ${p}px;">
                <table${stack ? ' class="ls-btable"' : ""} role="presentation" cellspacing="0" cellpadding="0" border="0"${full ? ' width="100%"' : ` align="${block.align}"`} style="border-collapse:separate;${full ? "width:100%;" : ""}">
                  ${rows}
                </table>
              </td>
            </tr>`;
}
