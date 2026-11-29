"use client";

import * as React from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { CodeIcon, Image01Icon, Link01Icon, Video01Icon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";
import {
  DEFAULT_FONT_SIZE_BY_TEXT_TYPE,
  type FormattingTextType,
} from "./formatting-options";
import { previewHtml, sanitizePreviewHtml } from "./preview-html";
import { RichTextEditor } from "./rich-text-editor";
import {
  type ArticleCardBlock,
  type ButtonBlock,
  type ButtonVariant,
  type EmailBlock,
  type EmailDocument,
  type HeadingBlock,
  type ParagraphBlock,
  type RawHtmlBlock,
  type TextBlock,
} from "@/lib/email/document";
import {
  BUTTON_ICON_TEXT,
  isDesignedButton,
  resolveButtonDesign,
} from "@/lib/email/buttons";
import { htmlToText } from "@/lib/email/plain-text";
import { safeColor, safeFontFamily } from "@/lib/email/sanitize";
import { socialIconSize, socialIconSrc, socialLabel } from "@/lib/email/social";
import { mix } from "@/lib/email/kit/palette";
import {
  headingTypeStyle,
  type TypeRole,
  type TypeScale,
} from "@/lib/email/typography";

/**
 * H2 and H3 inside a rich-text field, sized as the compiler sizes them
 * (styleBodyHtml): the theme scale's H2 and H3 in the heading font, or the
 * classic 20px and 16px. Set as variables so one class list serves every
 * theme.
 */
const RICH_HEADINGS = cn(
  "[&_h2]:[font-size:var(--ls-rt-h2-size)]! [&_h2]:[font-weight:var(--ls-rt-h2-weight)]! [&_h2]:[line-height:var(--ls-rt-h2-lh)]! [&_h2]:[letter-spacing:var(--ls-rt-h2-ls)]! [&_h2]:[font-family:var(--ls-rt-hf)]! [&_h2]:mb-2.5!",
  "[&_h3]:[font-size:var(--ls-rt-h3-size)]! [&_h3]:[font-weight:var(--ls-rt-h3-weight)]! [&_h3]:[line-height:var(--ls-rt-h3-lh)]! [&_h3]:[letter-spacing:var(--ls-rt-h3-ls)]! [&_h3]:[font-family:var(--ls-rt-hf)]! [&_h3]:mb-2!",
  "[&_p]:mb-2 [&_p:last-child]:mb-0",
);

function richHeadingVars(s: EmailDocument["settings"]): React.CSSProperties {
  const h2 = s.typeScale?.h2 ?? { size: 20, weight: 800, lineHeight: 1.2, letterSpacing: 0 };
  const h3 = s.typeScale?.h3 ?? { size: 16, weight: 700, lineHeight: 1.3, letterSpacing: 0 };
  return {
    "--ls-rt-h2-size": `${h2.size}px`,
    "--ls-rt-h2-weight": h2.weight,
    "--ls-rt-h2-lh": h2.lineHeight,
    "--ls-rt-h2-ls": `${h2.letterSpacing}px`,
    "--ls-rt-h3-size": `${h3.size}px`,
    "--ls-rt-h3-weight": h3.weight,
    "--ls-rt-h3-lh": h3.lineHeight,
    "--ls-rt-h3-ls": `${h3.letterSpacing}px`,
    "--ls-rt-hf": s.headingFontFamily ?? s.fontFamily,
  } as React.CSSProperties;
}

/** A plain #rrggbb colour, the only kind mix() can wash. */
const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Canvas type for one role: the document's type scale when it has one,
 * otherwise `classic` — the canvas's own long-standing values, so documents
 * without a scale look exactly as they did.
 */
export function scaleStyle(
  scale: TypeScale | undefined,
  role: TypeRole,
  classic: React.CSSProperties,
): React.CSSProperties {
  if (!scale) return classic;
  const t = scale[role];
  return {
    fontSize: t.size,
    fontWeight: t.weight,
    lineHeight: t.lineHeight,
    letterSpacing: t.letterSpacing,
  };
}

function stripOuterP(html: string): string {
  const stripped = html.replace(/^<p[^>]*>([\s\S]*?)<\/p>\s*$/i, "$1").trim();
  return stripped || html;
}

/**
 * The Custom HTML block's rendered preview, made directly editable. It's an
 * uncontrolled contentEditable surface: the stored HTML is pushed into the DOM
 * only when it differs from what's already there (e.g. an edit from the
 * inspector's source field), so typing here never resets the caret. `block.html`
 * stays the single source of truth — the inspector textarea and this preview are
 * two views of it, not two separate editors.
 */
function EditableHtmlBlock({
  block,
  settings,
  textColor,
  onUpdateBlock,
}: {
  block: RawHtmlBlock;
  settings: EmailDocument["settings"];
  textColor: string;
  onUpdateBlock: (updater: (b: EmailBlock) => EmailBlock) => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const el = ref.current;
    // Sanitized before it touches the DOM: this surface lives in the app's
    // origin, and block.html can come from a shared template or the agent.
    // Compared in sanitized form, so the DOM is only replaced when the
    // content really changed and typing never resets the caret.
    const safe = sanitizePreviewHtml(block.html || "");
    if (el && sanitizePreviewHtml(el.innerHTML) !== safe) {
      el.innerHTML = safe;
    }
  }, [block.html]);

  return (
    <div style={{ padding: `18px ${settings.padding}px` }} onClick={(e) => e.stopPropagation()}>
      <div className="mb-2 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        <HugeiconsIcon icon={CodeIcon} strokeWidth={1.75} className="size-3.5" />
        {block.label || "Custom HTML"} · editable preview
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label="Editable HTML preview"
        onInput={(e) => {
          // A paste lands in the DOM before anything can check it.
          const html = sanitizePreviewHtml(e.currentTarget.innerHTML);
          onUpdateBlock((b) => ({ ...b, html, text: htmlToText(html) }) as RawHtmlBlock);
        }}
        className="min-h-[44px] rounded-md border border-dashed border-muted-foreground/30 p-3 text-sm outline-none focus:border-ring"
        style={{ color: textColor, fontFamily: settings.fontFamily }}
      />
    </div>
  );
}

/**
 * Read-only preview of a Custom HTML block, in a sandboxed iframe.
 *
 * This is the one block whose whole point is arbitrary markup, so it gets a
 * second wall behind DOMPurify: the sandbox has no allow-scripts, so even
 * markup that slipped past the sanitizer cannot run. allow-same-origin is
 * there only so this component can read the content height and size the
 * frame to it — without scripts in the frame, there is nothing to use it.
 * pointer-events:none lets a click fall through to the block, which selects it.
 */
function RawHtmlFrame({
  html,
  textColor,
  fontFamily,
}: {
  html: string;
  textColor: string;
  fontFamily: string;
}) {
  const ref = React.useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = React.useState(44);

  const srcDoc = React.useMemo(() => {
    const color = safeColor(textColor) ?? "#1a1a1a";
    const font = safeFontFamily(fontFamily) ?? "Arial, Helvetica, sans-serif";
    return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:transparent;}body{color:${color};font-family:${font};font-size:14px;line-height:1.5;overflow:hidden;}img{max-width:100%;height:auto;}</style></head><body>${sanitizePreviewHtml(html)}</body></html>`;
  }, [html, textColor, fontFamily]);

  const measure = React.useCallback(() => {
    const doc = ref.current?.contentDocument;
    if (!doc?.body) return;
    setHeight(Math.max(20, Math.ceil(doc.documentElement.scrollHeight)));
  }, []);

  const handleLoad = React.useCallback(() => {
    measure();
    // Images finish after the frame's load event and change its height.
    const doc = ref.current?.contentDocument;
    doc?.querySelectorAll("img").forEach((img) => {
      if (!img.complete) img.addEventListener("load", measure, { once: true });
    });
  }, [measure]);

  return (
    <iframe
      ref={ref}
      title="Custom HTML preview"
      srcDoc={srcDoc}
      sandbox="allow-same-origin"
      onLoad={handleLoad}
      className="pointer-events-none block w-full border-0"
      style={{ height }}
    />
  );
}

const BADGE_SIZES = {
  sm: { fontSize: 11, padding: "4px 10px" },
  md: { fontSize: 12, padding: "6px 14px" },
  lg: { fontSize: 14, padding: "8px 18px" },
} as const;

/** The badge pill as the compiler draws it (see badgePill in the compiler). */
function BadgePill({
  label,
  background,
  color,
  radius,
  size,
  uppercase,
  muted,
}: {
  label: string;
  background: string;
  color: string;
  radius: number;
  size: keyof typeof BADGE_SIZES;
  uppercase: boolean;
  muted?: boolean;
}) {
  return (
    <span
      className={cn("inline-block whitespace-nowrap", muted && "opacity-40")}
      style={{
        background,
        color,
        borderRadius: radius,
        fontSize: BADGE_SIZES[size].fontSize,
        padding: BADGE_SIZES[size].padding,
        fontWeight: 700,
        lineHeight: 1.2,
        letterSpacing: uppercase ? 1 : 0,
        textTransform: uppercase ? "uppercase" : "none",
      }}
    >
      {label}
    </span>
  );
}

function getButtonColors(
  variant: ButtonVariant | undefined,
  settings: EmailDocument["settings"],
) {
  if (variant === "secondary") {
    return {
      backgroundColor: settings.secondaryButtonBackgroundColor,
      color: settings.secondaryButtonTextColor,
    };
  }

  return {
    backgroundColor: settings.buttonBackgroundColor,
    color: settings.buttonTextColor,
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

function getHeadingTextType(level: HeadingBlock["level"]): FormattingTextType {
  return level <= 1 ? "h1" : level === 2 ? "h2" : "h3";
}

export function CanvasBlockPreview({
  block,
  document,
  isSelected,
  onUpdateBlock,
}: {
  block: EmailBlock;
  document: EmailDocument;
  isSelected?: boolean;
  onUpdateBlock?: (updater: (b: EmailBlock) => EmailBlock) => void;
}) {
  const s = document.settings;
  const textColor = block.textColor ?? s.textColor;
  const editable = isSelected && !!onUpdateBlock;

  switch (block.type) {
    case "logo":
      return (
        <div style={{ padding: `16px ${s.padding}px`, textAlign: block.align }}>
          {block.src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={block.src}
              alt={block.alt}
              style={{ display: "inline-block", width: `${block.width}%`, maxWidth: 200, height: "auto" }}
            />
          ) : (
            <div className="inline-flex h-12 w-32 items-center justify-center rounded border-2 border-dashed border-muted-foreground/30 text-xs text-muted-foreground">
              Your logo
            </div>
          )}
        </div>
      );

    case "image":
      return (
        <div className="relative">
          {block.src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={block.src}
              alt={block.alt}
              title={block.href || undefined}
              style={{ display: "block", width: `${block.width}%`, maxWidth: "100%", height: "auto", margin: "0 auto" }}
            />
          ) : (
            <div className="flex h-40 flex-col items-center justify-center gap-2 bg-muted">
              <HugeiconsIcon icon={Image01Icon} strokeWidth={1.5} className="size-8 text-muted-foreground/40" />
              <span className="text-xs text-muted-foreground">Add an image URL in the inspector</span>
            </div>
          )}
          {block.href && block.src && (
            <span className="pointer-events-none absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-foreground/70 px-2 py-0.5 text-[10px] font-medium text-background">
              <HugeiconsIcon icon={Link01Icon} strokeWidth={2} className="size-3" />
              Linked
            </span>
          )}
        </div>
      );

    case "heading": {
      const inherited = headingTypeStyle(s.typeScale, block.level);
      const headingType: React.CSSProperties = {
        fontSize: block.fontSize ?? inherited.size,
        fontWeight: block.fontWeight ?? inherited.weight,
        lineHeight: inherited.lineHeight,
        letterSpacing: inherited.letterSpacing,
      };
      return (
        <div
          style={{
            padding: `24px ${s.padding}px 12px`,
            textAlign: block.align,
            fontFamily: block.fontFamily ?? s.headingFontFamily ?? s.fontFamily,
          }}
        >
          {editable ? (
            <RichTextEditor
              value={block.text}
              onChange={(html) => onUpdateBlock!((b) => ({ ...b, text: html }) as HeadingBlock)}
              editable
              defaultTextType={getHeadingTextType(block.level)}
              defaultFontSize={`${block.fontSize ?? inherited.size}px`}
              style={{ color: textColor, ...headingType }}
            />
          ) : (
            <div
              style={{ color: textColor, ...headingType }}
              dangerouslySetInnerHTML={previewHtml(stripOuterP(block.text))}
            />
          )}
        </div>
      );
    }

    case "paragraph":
      return (
        <div style={{ padding: `8px ${s.padding}px 16px`, textAlign: block.align, fontFamily: s.fontFamily }}>
          {editable ? (
            <RichTextEditor
              value={block.body}
              onChange={(html) => onUpdateBlock!((b) => ({ ...b, body: html }) as ParagraphBlock)}
              editable
              defaultTextType="p"
              defaultFontSize={s.typeScale ? `${s.typeScale.body.size}px` : DEFAULT_FONT_SIZE_BY_TEXT_TYPE.p}
              className={RICH_HEADINGS}
              style={{ color: textColor, ...scaleStyle(s.typeScale, "body", { fontSize: 15, lineHeight: 1.65 }), ...richHeadingVars(s) }}
            />
          ) : (
            <div
              className={cn("text-[15px] leading-relaxed", RICH_HEADINGS)}
              style={{ color: textColor, ...scaleStyle(s.typeScale, "body", {}), ...richHeadingVars(s) }}
              dangerouslySetInnerHTML={previewHtml(block.body)}
            />
          )}
        </div>
      );

    case "badge":
      return (
        <div style={{ padding: `24px ${s.padding}px 0`, textAlign: block.align, fontFamily: s.fontFamily }}>
          <BadgePill
            label={block.text || "Badge"}
            background={block.pillColor ?? s.accentColor}
            color={block.pillTextColor ?? "#ffffff"}
            radius={block.radius}
            size={block.size}
            uppercase={block.uppercase}
            muted={!block.text.trim()}
          />
        </div>
      );

    case "text":
      return (
        <div style={{ padding: `28px ${s.padding}px 18px`, textAlign: block.align, fontFamily: s.fontFamily }}>
          {block.eyebrow && block.eyebrowStyle === "badge" && !editable ? (
            <div style={{ marginBottom: 12 }}>
              <BadgePill
                label={block.eyebrow}
                background={s.accentColor}
                color="#ffffff"
                radius={999}
                size="sm"
                uppercase
              />
            </div>
          ) : (block.eyebrow || editable) && (
            editable ? (
              <textarea
                value={block.eyebrow ?? ""}
                rows={1}
                onChange={(e) =>
                  onUpdateBlock!((b) => ({ ...b, eyebrow: e.target.value }) as TextBlock)
                }
                onClick={(e) => e.stopPropagation()}
                placeholder="Eyebrow label…"
                className="mb-2 block w-full resize-none overflow-hidden bg-transparent text-[11px] font-bold uppercase tracking-wider outline-none placeholder:opacity-30"
                style={{ color: s.accentColor, borderBottom: "1px dashed currentColor" }}
              />
            ) : (
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider" style={{ color: s.accentColor }}>
                {block.eyebrow}
              </p>
            )
          )}
          {editable ? (
            <RichTextEditor
              value={block.heading}
              onChange={(html) => onUpdateBlock!((b) => ({ ...b, heading: html }) as TextBlock)}
              editable
              defaultTextType="h2"
              defaultFontSize={s.typeScale ? `${s.typeScale.h1.size}px` : "26px"}
              style={{
                color: textColor,
                ...scaleStyle(s.typeScale, "h1", { fontSize: 26, fontWeight: 800, lineHeight: 1.14 }),
                fontFamily: s.headingFontFamily,
                marginBottom: 12,
              }}
            />
          ) : (
            <h2
              className="mb-3 text-[26px] font-extrabold leading-tight"
              style={{ color: textColor, ...scaleStyle(s.typeScale, "h1", {}), fontFamily: s.headingFontFamily }}
              dangerouslySetInnerHTML={previewHtml(stripOuterP(block.heading))}
            />
          )}
          {editable ? (
            <RichTextEditor
              value={block.body}
              onChange={(html) => onUpdateBlock!((b) => ({ ...b, body: html }) as TextBlock)}
              editable
              defaultTextType="p"
              defaultFontSize={s.typeScale ? `${s.typeScale.body.size}px` : "14px"}
              style={{ color: textColor, ...scaleStyle(s.typeScale, "body", { fontSize: 14, lineHeight: 1.65 }) }}
            />
          ) : (
            <div
              className="text-sm leading-relaxed"
              style={{ color: textColor, ...scaleStyle(s.typeScale, "body", {}) }}
              dangerouslySetInnerHTML={previewHtml(block.body)}
            />
          )}
        </div>
      );

    case "articleCard": {
      const showCta = block.showCta ?? Boolean(block.linkUrl);
      const ctaStyle = block.ctaStyle ?? "link";
      const articleImage = (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={block.imageSrc || "https://placehold.co/280x180/e8e8e8/888888?text=Image"}
          alt={block.imageAlt}
          className="aspect-[4/3] w-full rounded-md object-cover"
          style={block.imageRadius !== undefined ? { borderRadius: block.imageRadius } : undefined}
        />
      );
      const framed =
        block.cardBackground !== undefined ||
        block.cardBorderColor !== undefined ||
        block.cardRadius !== undefined ||
        block.cardPadding !== undefined;
      const articleCta =
        showCta && (block.linkLabel || block.linkUrl) ? (
          ctaStyle === "button" ? (
            <span
              className="inline-block self-start"
              style={{
                backgroundColor: s.buttonBackgroundColor,
                border: "1px solid transparent",
                borderRadius: s.buttonRadius,
                color: s.buttonTextColor,
                fontSize: Math.max(12, s.buttonFontSize - 2),
                fontWeight: 700,
                lineHeight: 1,
                padding: `${Math.max(7, s.buttonPaddingY - 5)}px ${Math.max(12, s.buttonPaddingX - 6)}px`,
              }}
            >
              {block.linkLabel || "Read more"}
            </span>
          ) : (
            <span className="text-xs font-bold" style={{ color: s.linkColor }}>
              {block.linkLabel || "Read more"} →
            </span>
          )
        ) : null;

      return (
        <div style={{ padding: `18px ${s.padding}px 22px`, fontFamily: s.fontFamily }}>
          <div
            className={cn(
              "grid items-start gap-5",
              block.imagePosition === "left"
                ? "grid-cols-[40%_minmax(0,1fr)]"
                : "grid-cols-[minmax(0,1fr)_40%]",
            )}
            style={
              framed
                ? {
                    background: block.cardBackground,
                    border: block.cardBorderColor ? `1px solid ${block.cardBorderColor}` : undefined,
                    borderRadius: block.cardRadius,
                    padding: block.cardPadding,
                  }
                : undefined
            }
          >
            {block.imagePosition === "left" && articleImage}
            <div className="flex min-w-0 flex-col justify-start">
              {editable ? (
                <RichTextEditor
                  value={block.headline}
                  onChange={(html) => onUpdateBlock!((b) => ({ ...b, headline: html }) as ArticleCardBlock)}
                  editable
                  defaultTextType="h3"
                  defaultFontSize={s.typeScale ? `${s.typeScale.h3.size}px` : "16px"}
                  style={{
                    color: textColor,
                    ...scaleStyle(s.typeScale, "h3", { fontSize: 16, fontWeight: 800, lineHeight: 1.25 }),
                    fontFamily: s.headingFontFamily,
                    marginBottom: 8,
                  }}
                />
              ) : (
                <h3
                  className="mb-2 text-base font-extrabold leading-tight"
                  style={{ color: textColor, ...scaleStyle(s.typeScale, "h3", {}), fontFamily: s.headingFontFamily }}
                  dangerouslySetInnerHTML={previewHtml(stripOuterP(block.headline))}
                />
              )}
              {editable ? (
                <RichTextEditor
                  value={block.body}
                  onChange={(html) => onUpdateBlock!((b) => ({ ...b, body: html }) as ArticleCardBlock)}
                  editable
                  defaultTextType="p"
                  defaultFontSize={s.typeScale ? `${s.typeScale.small.size}px` : "13px"}
                  style={{
                    color: textColor,
                    ...scaleStyle(s.typeScale, "small", { fontSize: 13, lineHeight: 1.6 }),
                    opacity: 0.82,
                    marginBottom: showCta ? 14 : 0,
                  }}
                />
              ) : (
                <div
                  className={cn("text-[13px] leading-relaxed", showCta && "mb-3")}
                  style={{ color: textColor, opacity: 0.82, ...scaleStyle(s.typeScale, "small", {}) }}
                  dangerouslySetInnerHTML={previewHtml(block.body)}
                />
              )}
              {articleCta}
            </div>
            {block.imagePosition === "right" && articleImage}
          </div>
        </div>
      );
    }

    case "columns": {
      // Read-only render — interactive editing lives in <ColumnsCanvas>; this
      // path is used for the drag overlay snapshot.
      const cellBorder =
        block.borderStyle !== "none"
          ? `1px ${block.borderStyle} ${block.borderColor}`
          : undefined;
      return (
        <div style={{ padding: `4px ${s.padding}px 24px` }}>
          <div
            className="grid items-stretch"
            style={{
              gap: block.gap,
              gridTemplateColumns: block.columns.map((column) => `${column.width || 1}fr`).join(" "),
            }}
          >
            {block.columns.map((column) => (
              <div
                key={column.id}
                className="min-w-0"
                style={{
                  padding: block.cellPadding,
                  border: cellBorder,
                  borderRadius: block.borderRadius,
                  backgroundColor: block.columnBackgroundColor,
                }}
              >
                {column.showImage ? (
                  column.imageSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={column.imageSrc}
                      alt={column.imageAlt}
                      className="mb-3 aspect-[4/3] w-full rounded-md object-cover"
                    />
                  ) : (
                    <div className="mb-3 flex aspect-[4/3] w-full items-center justify-center rounded-md bg-muted text-sm font-semibold text-muted-foreground">
                      Image
                    </div>
                  )
                ) : null}
                {column.eyebrow ? (
                  <p
                    className={cn(
                      "mb-1 font-bold uppercase",
                      block.eyebrowSize === "label" ? "text-[13px] tracking-[1px]" : "text-[11px] tracking-wider",
                    )}
                    style={{ color: s.accentColor }}
                  >
                    {column.eyebrow}
                  </p>
                ) : null}
                <h3
                  className="mb-2 text-lg font-extrabold leading-tight"
                  style={{ color: textColor, ...scaleStyle(s.typeScale, "h3", {}), fontFamily: s.headingFontFamily }}
                  dangerouslySetInnerHTML={previewHtml(stripOuterP(column.heading))}
                />
                <div
                  className={cn("text-sm leading-relaxed", column.showCta && "mb-3")}
                  style={{ color: textColor, opacity: 0.82, ...scaleStyle(s.typeScale, "small", {}) }}
                  dangerouslySetInnerHTML={previewHtml(column.body)}
                />
                {column.showCta ? (
                  <span className="text-xs font-bold" style={{ color: s.linkColor }}>
                    {column.linkLabel || "Learn more"} →
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      );
    }

    case "button": {
      const full = block.fullWidth ?? false;
      if (isDesignedButton(block)) {
        return (
          <div style={{ padding: `4px ${s.padding}px 12px`, textAlign: full ? "center" : block.align, fontFamily: s.fontFamily }}>
            <span className={cn(full ? "flex flex-col gap-2" : "inline-flex flex-wrap gap-2 align-top")}>
              {getButtonItems(block).map((button, index) => {
                const d = resolveButtonDesign(
                  block,
                  index === 0 ? "primary" : "secondary",
                  button.variant,
                  s,
                );
                return (
                  <span
                    key={`${button.label}-${index}`}
                    className={cn("inline-block", full && "block w-full text-center")}
                    style={{
                      backgroundColor: d.background,
                      color: d.color,
                      border: `1px solid ${d.border}`,
                      borderRadius: d.radius,
                      fontSize: d.fontSize,
                      fontWeight: 700,
                      lineHeight: 1.2,
                      padding: `${d.paddingY}px ${d.paddingX}px`,
                    }}
                  >
                    {button.label}
                    {d.icon && <>&nbsp;{BUTTON_ICON_TEXT[d.icon]}</>}
                  </span>
                );
              })}
            </span>
          </div>
        );
      }
      return (
        <div style={{ padding: `4px ${s.padding}px 12px`, textAlign: full ? "center" : block.align, fontFamily: s.fontFamily }}>
          <span className={cn(full ? "flex flex-col gap-2" : "inline-flex flex-wrap gap-2 align-top")}>
            {getButtonItems(block).map((button, index) => (
              <span
                key={`${button.label}-${index}`}
                className={cn("inline-block", full && "block w-full text-center")}
                style={{
                  ...getButtonColors(button.variant, s),
                  border:
                    button.variant === "secondary"
                      ? `1px solid ${s.secondaryButtonTextColor}`
                      : "1px solid transparent",
                  borderRadius: s.buttonRadius,
                  fontSize: s.buttonFontSize,
                  fontWeight: 700,
                  lineHeight: 1,
                  padding: `${s.buttonPaddingY}px ${s.buttonPaddingX}px`,
                }}
              >
                {button.label}
              </span>
            ))}
          </span>
        </div>
      );
    }

    case "divider":
      return (
        <div style={{ padding: `8px ${s.padding}px 28px` }}>
          <div className="h-px" style={{ backgroundColor: textColor, opacity: 0.24 }} />
        </div>
      );

    case "spacer":
      return (
        <div style={{ height: block.height }} className="relative">
          {isSelected && (
            <div className="absolute inset-x-4 inset-y-1 rounded border border-dashed border-muted-foreground/25" />
          )}
        </div>
      );

    case "video":
      return (
        <div style={{ padding: `16px ${s.padding}px` }}>
          <div className="overflow-hidden rounded-lg bg-zinc-900">
            <div className="flex h-36 flex-col items-center justify-center gap-2">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10">
                <HugeiconsIcon icon={Video01Icon} strokeWidth={2} className="size-6 text-white" />
              </div>
              <p className="px-8 text-center text-xs text-white/40">
                {block.url || "Add a video URL in the inspector"}
              </p>
            </div>
          </div>
          {block.caption && (
            <p className="mt-2 text-center text-xs text-muted-foreground">{block.caption}</p>
          )}
        </div>
      );

    case "social":
      return (
        <div style={{ padding: `16px ${s.padding}px`, textAlign: block.align }}>
          <div
            className={cn(
              "flex flex-wrap gap-2",
              block.align === "center" && "justify-center",
              block.align === "right" && "justify-end",
            )}
          >
            {block.links.map((link) => (
              // Same PNGs the compiler points at, served same-origin here.
              // Half-faded when there is no URL yet: the compiler drops those
              // from the sent email, and this is the only place that shows
              // which ones are still unfinished.
              // next/image is wrong here: the src is data-driven (it can be
              // any uploaded custom icon) and these are 32px, so a loader
              // round-trip per icon buys nothing.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={link.id}
                src={socialIconSrc(link, "", block.iconStyle)}
                alt={socialLabel(link)}
                title={socialLabel(link)}
                width={socialIconSize(block.iconStyle)}
                height={socialIconSize(block.iconStyle)}
                className={cn(
                  "rounded-full object-cover",
                  { 32: "h-8 w-8", 28: "mx-0.5 h-7 w-7", 24: "mx-1 h-6 w-6" }[socialIconSize(block.iconStyle)],
                  !link.url.trim() && "opacity-40",
                )}
              />
            ))}
          </div>
        </div>
      );

    case "footer": {
      const styled =
        block.backgroundColor !== undefined ||
        block.textColor !== undefined ||
        block.linkColor !== undefined ||
        block.align !== undefined;
      if (styled) {
        const color = block.textColor ?? "#888888";
        return (
          <div
            style={{
              padding: `24px ${s.padding}px`,
              fontFamily: s.fontFamily,
              textAlign: block.align ?? "center",
              color,
            }}
            className={cn(!block.backgroundColor && "border-t border-foreground/5")}
          >
            <p className="text-[13px]">© {block.companyName}</p>
            <p className="mt-1 text-xs">{block.address}</p>
            {/* What the compiler appends under a styled footer. */}
            <p className="mt-5 text-xs leading-normal" style={{ color: block.textColor ?? "#999999" }}>
              You received this email because you are subscribed to updates.
              <br />
              <span className="underline" style={{ color: block.linkColor ?? block.textColor ?? "#999999" }}>
                Unsubscribe
              </span>
            </p>
          </div>
        );
      }
      return (
        <div
          style={{ padding: `20px ${s.padding}px`, fontFamily: s.fontFamily, textAlign: "center" }}
          className="border-t border-foreground/5"
        >
          <p className="text-xs text-muted-foreground">© {block.companyName}</p>
          <p className="mt-0.5 text-xs text-muted-foreground/70">{block.address}</p>
        </div>
      );
    }

    case "rawHtml": {
      if (editable) {
        return (
          <EditableHtmlBlock
            block={block}
            settings={s}
            textColor={textColor}
            onUpdateBlock={onUpdateBlock!}
          />
        );
      }
      return block.html.trim() ? (
        <div className="px-4 py-3">
          <RawHtmlFrame html={block.html} textColor={textColor} fontFamily={s.fontFamily} />
        </div>
      ) : (
        <div className="flex items-center gap-2 px-4 py-3 text-xs text-muted-foreground">
          <HugeiconsIcon icon={CodeIcon} strokeWidth={1.75} className="size-4" />
          {block.label || "Raw HTML block"}
        </div>
      );
    }

    // Progress and agenda are edited in the inspector; the canvas draws them
    // the way the compiler does (renderProgressBlock / renderAgendaBlock).
    case "progress": {
      const pct = Math.round(Math.max(0, Math.min(100, block.percent)));
      const bar = block.barColor ?? s.buttonBackgroundColor;
      const track = block.trackColor ?? (HEX.test(bar) ? mix(bar, "#ffffff", 0.8) : "#e6e6e6");
      const radius = block.rounded ? 999 : 0;
      return (
        <div style={{ padding: `8px ${s.padding}px 20px`, color: textColor, fontFamily: s.fontFamily }}>
          <div className="flex items-end justify-between gap-3">
            <span
              style={{
                fontFamily: s.headingFontFamily ?? s.fontFamily,
                ...scaleStyle(s.typeScale, "h1", { fontSize: 32, lineHeight: 1.15, fontWeight: 800 }),
                letterSpacing: 0,
              }}
            >
              {block.raised}
            </span>
            <span className="text-[15px]">
              raised of <strong>{block.goal}</strong>
            </span>
          </div>
          <div className="mt-3 h-3.5 overflow-hidden" style={{ background: track, borderRadius: radius }}>
            <div className="h-full" style={{ width: `${pct}%`, background: bar, borderRadius: radius }} />
          </div>
          <p className="mt-2.5 text-[15px] leading-normal">
            <strong>{pct}%</strong>
            {block.note.trim() ? ` · ${block.note}` : ""}
          </p>
        </div>
      );
    }

    case "agenda": {
      const items = block.items.filter((item) => item.title.trim() || item.label.trim());
      const label = block.labelColor ?? s.accentColor;
      const line = block.lineColor ?? (HEX.test(textColor) && HEX.test(s.contentColor) ? mix(textColor, s.contentColor, 0.84) : "#e5e5e5");
      const hasLabels = items.some((item) => item.label.trim());
      return (
        <div style={{ padding: `4px ${s.padding}px 24px`, color: textColor, fontFamily: s.fontFamily }}>
          {items.length === 0 ? (
            <p className="py-3 text-xs text-muted-foreground">Add items in the panel on the right.</p>
          ) : (
            <div style={{ borderBottom: `1px solid ${line}` }}>
              {items.map((item) => (
                <div key={item.id} className="flex py-3.5" style={{ borderTop: `1px solid ${line}` }}>
                  {hasLabels && (
                    <span className="w-[76px] shrink-0 pr-3 text-[15px] font-bold leading-normal" style={{ color: label }}>
                      {item.label}
                    </span>
                  )}
                  <span className="text-base leading-normal">
                    <strong>{item.title}</strong>
                    {item.detail.trim() && (
                      <>
                        <br />
                        <span className="text-[15px] opacity-80">{item.detail}</span>
                      </>
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }
  }
}
