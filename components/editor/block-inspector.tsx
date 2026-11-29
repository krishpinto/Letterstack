"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowDown01Icon,
  ArrowLeft01Icon,
  ArrowUp01Icon,
  TextAlignCenterIcon,
  TextAlignLeftIcon,
  TextAlignRightIcon,
} from "@hugeicons/core-free-icons";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { SocialLinksField } from "./social-links-field";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { HtmlCodeField } from "./html-code-field";
import { OptionToggle, SliderField } from "./inspector-controls";
import {
  applyColumnRatio,
  columnRatioLabel,
  COLUMN_RATIOS,
  updateBlock,
  createAgendaItem,
  type AgendaBlock,
  type AgendaItem,
  type ArticleCardBlock,
  type ArticleCtaStyle,
  type BadgeBlock,
  type BadgeSize,
  type BorderStyle,
  type ButtonBlock,
  type ButtonVariant,
  type ColumnMobile,
  type ColumnsBlock,
  type ColumnVAlign,
  type EmailBlock,
  type EmailDocument,
  type FooterBlock,
  type HeadingBlock,
  type ImageBlock,
  type LogoBlock,
  type ParagraphBlock,
  type ProgressBlock,
  type RawHtmlBlock,
  type SocialBlock,
  type SocialIconStyle,
  type SpacerBlock,
  type TextAlign,
  type TextBlock,
  type VideoBlock,
} from "@/lib/email/document";
import { headingTypeStyle, type HeadingLevel } from "@/lib/email/typography";
import {
  isDesignedButton,
  type ButtonIcon,
  type ButtonShape,
  type ButtonSize,
} from "@/lib/email/buttons";
import { BLOCK_LABELS } from "./editor-types";
import { ImageUploadInput } from "./image-upload-input";
import { TypeOverrideFields } from "./type-scale-fields";
import { FontSelect } from "./font-select";

/**
 * Blocks whose text "Text color" actually recolours, in the canvas and in
 * the sent email. The others have no text of their own (image, logo,
 * social, spacer), take theme colours (button), or use fixed muted colours
 * for small print (video caption, footer) — showing the control there would
 * be a setting that does nothing.
 */
const TEXT_COLOR_BLOCKS: ReadonlySet<EmailBlock["type"]> = new Set([
  "text",
  "heading",
  "paragraph",
  "articleCard",
  "columns",
  "divider",
  "rawHtml",
  "progress",
  "agenda",
]);

export function BlockInspector({
  block,
  document,
  onBack,
  onMoveUp,
  onMoveDown,
  onUpdateDocument,
}: {
  block: EmailBlock;
  document: EmailDocument;
  onBack: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onUpdateDocument: (updater: (current: EmailDocument) => EmailDocument) => void;
}) {
  const setBlock = (updater: (block: EmailBlock) => EmailBlock) => {
    onUpdateDocument((current) => updateBlock(current, block.id, updater));
  };

  return (
    <>
      {/* Header */}
      <div className="flex shrink-0 items-center gap-1 border-b px-2 py-1.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onBack}
              aria-label="Back to blocks"
            >
              <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} data-icon="icon" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Back to blocks</TooltipContent>
        </Tooltip>
        <div className="mx-0.5 h-3 w-px bg-border" />
        <Badge variant="secondary" className="text-[10px]">
          {BLOCK_LABELS[block.type]}
        </Badge>
        <div className="ml-auto flex items-center gap-0.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onMoveUp}
                aria-label="Move block up"
              >
                <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={2} data-icon="icon" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Move up</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onMoveDown}
                aria-label="Move block down"
              >
                <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} data-icon="icon" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Move down</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-scrollbar]]:hidden">
        {/* One section open at a time (like the theme editor); the block's own
            content section starts open. */}
        <Accordion type="single" collapsible defaultValue="content" className="w-full">
          <AccordionItem value="content">
            <AccordionTrigger className="px-4 py-3 text-sm font-medium hover:no-underline">
              {BLOCK_LABELS[block.type]}
            </AccordionTrigger>
            <AccordionContent className="h-auto px-4 pb-4">
              <FieldGroup>
                {block.type === "text"        && <TextBlockFields        block={block} onChange={setBlock} />}
                {block.type === "heading"     && <HeadingBlockFields     block={block} document={document} onChange={setBlock} />}
                {block.type === "paragraph"   && <ParagraphBlockFields   block={block} onChange={setBlock} />}
                {block.type === "image"       && <ImageBlockFields       block={block} onChange={setBlock} />}
                {block.type === "button"      && <ButtonBlockFields      block={block} document={document} onChange={setBlock} />}
                {block.type === "columns"     && <ColumnsBlockFields     block={block} onChange={setBlock} />}
                {block.type === "articleCard" && <ArticleCardBlockFields block={block} onChange={setBlock} />}
                {block.type === "spacer"      && <SpacerBlockFields      block={block} onChange={setBlock} />}
                {block.type === "rawHtml"     && <RawHtmlBlockFields     block={block} onChange={setBlock} />}
                {block.type === "video"       && <VideoBlockFields       block={block} onChange={setBlock} />}
                {block.type === "social"      && <SocialBlockFields      block={block} onChange={setBlock} />}
                {block.type === "logo"        && <LogoBlockFields        block={block} onChange={setBlock} />}
                {block.type === "footer"      && <FooterBlockFields      block={block} document={document} onChange={setBlock} />}
                {block.type === "badge"       && <BadgeBlockFields       block={block} document={document} onChange={setBlock} />}
                {block.type === "progress"    && <ProgressBlockFields    block={block} document={document} onChange={setBlock} />}
                {block.type === "agenda"      && <AgendaBlockFields      block={block} document={document} onChange={setBlock} />}
                {block.type === "divider" && (
                  <Field>
                    <FieldDescription>Renders as a 1px horizontal rule.</FieldDescription>
                  </Field>
                )}
              </FieldGroup>
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="styling">
            <AccordionTrigger className="px-4 py-3 text-sm font-medium hover:no-underline">
              Block styling
            </AccordionTrigger>
            <AccordionContent className="h-auto px-4 pb-4">
              <FieldGroup>
                <Field>
                  <FieldLabel>Background</FieldLabel>
                  <div className="flex items-center gap-2">
                    <div className="grid flex-1 grid-cols-[28px_1fr] items-center gap-2">
                      <input
                        type="color"
                        value={block.backgroundColor ?? "#ffffff"}
                        onChange={(e) => setBlock((b) => ({ ...b, backgroundColor: e.target.value }))}
                        className="h-7 w-7 cursor-pointer rounded border p-0.5"
                      />
                      <Input
                        value={block.backgroundColor ?? ""}
                        placeholder="Transparent"
                        onChange={(e) =>
                          setBlock((b) => ({ ...b, backgroundColor: e.target.value || undefined }))
                        }
                        className="h-7 font-mono text-xs"
                      />
                    </div>
                    {block.backgroundColor && (
                      <Button
                        variant="ghost" size="sm" className="h-7 shrink-0 px-2 text-xs"
                        onClick={() => setBlock((b) => ({ ...b, backgroundColor: undefined }))}
                      >
                        Clear
                      </Button>
                    )}
                  </div>
                </Field>

                {TEXT_COLOR_BLOCKS.has(block.type) && (
                <Field>
                  <FieldLabel>Text color</FieldLabel>
                  <div className="flex items-center gap-2">
                    <div className="grid flex-1 grid-cols-[28px_1fr] items-center gap-2">
                      <input
                        type="color"
                        value={block.textColor ?? document.settings.textColor}
                        onChange={(e) => setBlock((b) => ({ ...b, textColor: e.target.value }))}
                        className="h-7 w-7 cursor-pointer rounded border p-0.5"
                      />
                      <Input
                        value={block.textColor ?? ""}
                        placeholder="Default"
                        onChange={(e) =>
                          setBlock((b) => ({ ...b, textColor: e.target.value || undefined }))
                        }
                        className="h-7 font-mono text-xs"
                      />
                    </div>
                    {block.textColor && (
                      <Button
                        variant="ghost" size="sm" className="h-7 shrink-0 px-2 text-xs"
                        onClick={() => setBlock((b) => ({ ...b, textColor: undefined }))}
                      >
                        Clear
                      </Button>
                    )}
                  </div>
                </Field>
                )}

                <SliderField
                  label="Padding top" value={block.paddingTop ?? 0}
                  min={0} max={80} step={4} suffix="px"
                  onChange={(v) => setBlock((b) => ({ ...b, paddingTop: v || undefined }))}
                />
                <SliderField
                  label="Padding bottom" value={block.paddingBottom ?? 0}
                  min={0} max={80} step={4} suffix="px"
                  onChange={(v) => setBlock((b) => ({ ...b, paddingBottom: v || undefined }))}
                />
              </FieldGroup>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </ScrollArea>
    </>
  );
}

// ─── Per-block field editors ──────────────────────────────────────────────────

function TextBlockFields({
  block, onChange,
}: { block: TextBlock; onChange: (u: (b: EmailBlock) => EmailBlock) => void }) {
  return (
    <>
      <Field>
        <FieldTitle>Content</FieldTitle>
        <FieldDescription>Click the block on the canvas to edit inline.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="eyebrow">Eyebrow label</FieldLabel>
        <Input
          id="eyebrow"
          value={block.eyebrow ?? ""}
          onChange={(e) => onChange((b) => ({ ...b, eyebrow: e.target.value }) as TextBlock)}
        />
      </Field>
      <Field>
        <FieldLabel>Eyebrow style</FieldLabel>
        <OptionToggle
          ariaLabel="Eyebrow style"
          value={block.eyebrowStyle ?? "text"}
          onChange={(v) => onChange((b) => ({ ...b, eyebrowStyle: v as "text" | "badge" }) as TextBlock)}
          options={[
            { value: "text", label: "Text" },
            { value: "badge", label: "Pill" },
          ]}
        />
      </Field>
      <AlignmentField value={block.align} onChange={(align) => onChange((b) => ({ ...b, align }) as TextBlock)} />
    </>
  );
}

function HeadingBlockFields({
  block, document, onChange,
}: {
  block: HeadingBlock;
  document: EmailDocument;
  onChange: (u: (b: EmailBlock) => EmailBlock) => void;
}) {
  return (
    <>
      <Field>
        <FieldTitle>Content</FieldTitle>
        <FieldDescription>Click the block on the canvas to edit inline.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel>Heading level</FieldLabel>
        <OptionToggle
          ariaLabel="Heading level"
          value={String(block.level)}
          onChange={(v) => onChange((b) => ({ ...b, level: Number(v) as HeadingLevel }) as HeadingBlock)}
          options={[
            { value: "0", label: "Display" },
            { value: "1", label: "H1" },
            { value: "2", label: "H2" },
            { value: "3", label: "H3" },
          ]}
        />
      </Field>
      <TypeOverrideFields
        inherited={headingTypeStyle(document.settings.typeScale, block.level)}
        fontSize={block.fontSize}
        fontWeight={block.fontWeight}
        onChange={(patch) => onChange((b) => ({ ...b, ...patch }) as HeadingBlock)}
      />
      <FontSelect
        label="Font"
        value={block.fontFamily}
        inheritLabel="Theme heading font"
        onChange={(fontFamily) => onChange((b) => ({ ...b, fontFamily }) as HeadingBlock)}
      />
      <AlignmentField value={block.align} onChange={(align) => onChange((b) => ({ ...b, align }) as HeadingBlock)} />
    </>
  );
}

function ParagraphBlockFields({
  block, onChange,
}: { block: ParagraphBlock; onChange: (u: (b: EmailBlock) => EmailBlock) => void }) {
  return (
    <>
      <Field>
        <FieldTitle>Content</FieldTitle>
        <FieldDescription>Click the block on the canvas to edit inline.</FieldDescription>
      </Field>
      <AlignmentField value={block.align} onChange={(align) => onChange((b) => ({ ...b, align }) as ParagraphBlock)} />
    </>
  );
}

function ImageBlockFields({
  block, onChange,
}: { block: ImageBlock; onChange: (u: (b: EmailBlock) => EmailBlock) => void }) {
  return (
    <>
      <Field>
        <FieldLabel htmlFor="img-src">Image URL</FieldLabel>
        <ImageUploadInput id="img-src" value={block.src} onChange={(src) => onChange((b) => ({ ...b, src }) as ImageBlock)} />
      </Field>
      <Field>
        <FieldLabel htmlFor="img-alt">Alt text</FieldLabel>
        <Input id="img-alt" value={block.alt} onChange={(e) => onChange((b) => ({ ...b, alt: e.target.value }) as ImageBlock)} />
      </Field>
      <Field>
        <FieldLabel htmlFor="img-href">Link URL</FieldLabel>
        <Input
          id="img-href"
          value={block.href ?? ""}
          placeholder="https://… (optional)"
          onChange={(e) => onChange((b) => ({ ...b, href: e.target.value || undefined }) as ImageBlock)}
        />
        <FieldDescription>Makes the image clickable in the email.</FieldDescription>
      </Field>
      <SliderField
        label="Width" value={block.width} min={40} max={100} step={5} suffix="%"
        description="Percentage of the email container"
        onChange={(w) => onChange((b) => ({ ...b, width: w }) as ImageBlock)}
      />
    </>
  );
}

function ButtonBlockFields({
  block, document, onChange,
}: {
  block: ButtonBlock;
  document: EmailDocument;
  onChange: (u: (b: EmailBlock) => EmailBlock) => void;
}) {
  const setButton = (patch: Partial<ButtonBlock>) =>
    onChange((b) => ({ ...b, ...patch }) as ButtonBlock);
  const s = document.settings;
  const themeFill = (variant: ButtonVariant | undefined) =>
    variant === "secondary" ? s.secondaryButtonBackgroundColor : s.buttonBackgroundColor;
  const themeText = (variant: ButtonVariant | undefined) =>
    variant === "secondary" ? s.secondaryButtonTextColor : s.buttonTextColor;

  return (
    <>
      <Field>
        <FieldTitle>Primary button</FieldTitle>
      </Field>
      <Field>
        <FieldLabel htmlFor="btn-label">Label</FieldLabel>
        <Input id="btn-label" value={block.label} onChange={(e) => setButton({ label: e.target.value })} />
      </Field>
      <Field>
        <FieldLabel htmlFor="btn-href">Link URL</FieldLabel>
        <Input id="btn-href" value={block.href} onChange={(e) => setButton({ href: e.target.value })} />
      </Field>
      <ButtonVariantField
        value={block.variant ?? "primary"}
        onChange={(variant) => setButton({ variant })}
      />
      <ColorField
        label="Button colour"
        value={block.buttonColor}
        fallback={themeFill(block.variant)}
        placeholder="Theme"
        onChange={(buttonColor) => setButton({ buttonColor })}
      />
      <ColorField
        label="Label colour"
        value={block.buttonTextColor}
        fallback={themeText(block.variant)}
        placeholder="Theme"
        onChange={(buttonTextColor) => setButton({ buttonTextColor })}
      />

      {block.secondaryLabel ? (
        <>
          <Separator />
          <Field>
            <div className="flex items-center justify-between gap-2">
              <FieldTitle>Secondary button</FieldTitle>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() =>
                  setButton({
                    secondaryLabel: undefined,
                    secondaryHref: undefined,
                    secondaryVariant: undefined,
                  })
                }
              >
                Remove
              </Button>
            </div>
          </Field>
          <Field>
            <FieldLabel htmlFor="btn-secondary-label">Label</FieldLabel>
            <Input
              id="btn-secondary-label"
              value={block.secondaryLabel}
              onChange={(e) => setButton({ secondaryLabel: e.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="btn-secondary-href">Link URL</FieldLabel>
            <Input
              id="btn-secondary-href"
              value={block.secondaryHref ?? ""}
              onChange={(e) => setButton({ secondaryHref: e.target.value })}
            />
          </Field>
          <ButtonVariantField
            value={block.secondaryVariant ?? "secondary"}
            onChange={(variant) => setButton({ secondaryVariant: variant })}
          />
          <ColorField
            label="Button colour"
            value={block.secondaryButtonColor}
            fallback={themeFill(block.secondaryVariant ?? "secondary")}
            placeholder="Theme"
            onChange={(secondaryButtonColor) => setButton({ secondaryButtonColor })}
          />
          <ColorField
            label="Label colour"
            value={block.secondaryButtonTextColor}
            fallback={themeText(block.secondaryVariant ?? "secondary")}
            placeholder="Theme"
            onChange={(secondaryButtonTextColor) => setButton({ secondaryButtonTextColor })}
          />
        </>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 justify-start"
          onClick={() =>
            setButton({
              secondaryLabel: "Learn more",
              secondaryHref: "",
              secondaryVariant: "secondary",
            })
          }
        >
          Add secondary button
        </Button>
      )}

      <Field>
        <FieldTitle>Design</FieldTitle>
      </Field>
      <Field>
        <FieldLabel>Shape</FieldLabel>
        <OptionToggle
          ariaLabel="Button shape"
          value={block.shape ?? "theme"}
          onChange={(v) => setButton({ shape: v === "theme" ? undefined : (v as ButtonShape) })}
          options={[
            { value: "theme", label: "Theme" },
            { value: "pill", label: "Pill" },
            { value: "rounded", label: "Rounded" },
            { value: "square", label: "Square" },
          ]}
        />
      </Field>
      <Field>
        <FieldLabel>Size</FieldLabel>
        <OptionToggle
          ariaLabel="Button size"
          value={block.size ?? "theme"}
          onChange={(v) => setButton({ size: v === "theme" ? undefined : (v as ButtonSize) })}
          options={[
            { value: "theme", label: "Theme" },
            { value: "sm", label: "S" },
            { value: "md", label: "M" },
            { value: "lg", label: "L" },
          ]}
        />
      </Field>
      <Field>
        <FieldLabel>Trailing icon</FieldLabel>
        <OptionToggle
          ariaLabel="Trailing icon"
          value={block.icon ?? "none"}
          onChange={(v) => setButton({ icon: v === "none" ? undefined : (v as ButtonIcon) })}
          options={[
            { value: "none", label: "None" },
            { value: "arrow", label: "Arrow →" },
            { value: "chevron", label: "Chevron ›" },
          ]}
        />
        <FieldDescription>
          {isDesignedButton(block)
            ? "Outlook gets a VML button too, so the shape and colours show there."
            : "Uses the theme's button style. Change anything here to design this button."}
        </FieldDescription>
      </Field>

      <Field>
        <FieldTitle>Layout</FieldTitle>
      </Field>
      <Field>
        <FieldLabel>Button width</FieldLabel>
        <OptionToggle
          ariaLabel="Button width"
          value={block.fullWidth ? "full" : "auto"}
          onChange={(v) => setButton({ fullWidth: v === "full" })}
          options={[
            { value: "auto", label: "Default" },
            { value: "full", label: "Stretched" },
          ]}
        />
        <FieldDescription>
          {block.fullWidth ? "Fills the content width." : "Hugs the label."}
        </FieldDescription>
      </Field>
      {!block.fullWidth && (
        <AlignmentField value={block.align} onChange={(align) => onChange((b) => ({ ...b, align }) as ButtonBlock)} />
      )}
    </>
  );
}

function ButtonVariantField({
  value,
  onChange,
}: {
  value: ButtonVariant;
  onChange: (variant: ButtonVariant) => void;
}) {
  return (
    <Field>
      <FieldLabel>Button type</FieldLabel>
      <OptionToggle
        ariaLabel="Button type"
        value={value}
        onChange={(v) => onChange(v as ButtonVariant)}
        options={[
          { value: "primary", label: "Primary" },
          { value: "secondary", label: "Secondary" },
        ]}
      />
    </Field>
  );
}

function ArticleCardBlockFields({
  block, onChange,
}: { block: ArticleCardBlock; onChange: (u: (b: EmailBlock) => EmailBlock) => void }) {
  const setArticle = (patch: Partial<ArticleCardBlock>) =>
    onChange((b) => ({ ...b, ...patch }) as ArticleCardBlock);

  return (
    <>
      <Field>
        <FieldTitle>Content</FieldTitle>
        <FieldDescription>Click the block on the canvas to edit inline.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="article-img">Image URL</FieldLabel>
        <ImageUploadInput id="article-img" value={block.imageSrc} onChange={(imageSrc) => setArticle({ imageSrc })} />
      </Field>
      <Field>
        <FieldLabel>Image position</FieldLabel>
        <OptionToggle
          ariaLabel="Image position"
          value={block.imagePosition}
          onChange={(v) => setArticle({ imagePosition: v as ArticleCardBlock["imagePosition"] })}
          options={[
            { value: "left", label: "Left" },
            { value: "right", label: "Right" },
          ]}
        />
        <FieldDescription>On phones the image stacks above the text.</FieldDescription>
      </Field>

      <Separator />

      <Field>
        <div className="flex items-center justify-between gap-2">
          <FieldTitle>Card style</FieldTitle>
          {(block.cardBackground !== undefined ||
            block.cardBorderColor !== undefined ||
            block.cardRadius !== undefined ||
            block.cardPadding !== undefined ||
            block.imageRadius !== undefined) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() =>
                setArticle({
                  cardBackground: undefined,
                  cardBorderColor: undefined,
                  cardRadius: undefined,
                  cardPadding: undefined,
                  imageRadius: undefined,
                })
              }
            >
              Reset
            </Button>
          )}
        </div>
      </Field>
      <ColorField
        label="Background"
        value={block.cardBackground}
        fallback="#ffffff"
        placeholder="None"
        onChange={(cardBackground) => setArticle({ cardBackground })}
      />
      <ColorField
        label="Border"
        value={block.cardBorderColor}
        fallback="#e5e5e5"
        placeholder="None"
        onChange={(cardBorderColor) => setArticle({ cardBorderColor })}
      />
      <SliderField
        label="Corner radius" value={block.cardRadius ?? 0} min={0} max={32} step={1} suffix="px"
        onChange={(cardRadius) => setArticle({ cardRadius })}
      />
      <SliderField
        label="Inner padding" value={block.cardPadding ?? 0} min={0} max={40} step={2} suffix="px"
        onChange={(cardPadding) => setArticle({ cardPadding })}
      />
      <SliderField
        label="Image corners" value={block.imageRadius ?? 4} min={0} max={32} step={1} suffix="px"
        onChange={(imageRadius) => setArticle({ imageRadius })}
      />

      <Separator />

      <Field>
        <FieldLabel>Read more CTA</FieldLabel>
        <OptionToggle
          ariaLabel="Read more CTA"
          value={block.showCta ? "on" : "off"}
          onChange={(v) => setArticle({ showCta: v === "on" })}
          options={[
            { value: "on", label: "On" },
            { value: "off", label: "Off" },
          ]}
        />
        <FieldDescription>Show or hide the article action.</FieldDescription>
      </Field>

      {block.showCta && (
        <Field>
          <FieldLabel>CTA type</FieldLabel>
          <OptionToggle
            ariaLabel="CTA type"
            value={block.ctaStyle}
            onChange={(v) => setArticle({ ctaStyle: v as ArticleCtaStyle })}
            options={[
              { value: "link", label: "Link" },
              { value: "button", label: "Button" },
            ]}
          />
        </Field>
      )}

      <Field>
        <FieldLabel htmlFor="article-link-label">Link label</FieldLabel>
        <Input
          id="article-link-label"
          value={block.linkLabel}
          disabled={!block.showCta}
          onChange={(e) => setArticle({ linkLabel: e.target.value })}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="article-link-url">Link URL</FieldLabel>
        <Input
          id="article-link-url"
          value={block.linkUrl}
          disabled={!block.showCta}
          onChange={(e) => setArticle({ linkUrl: e.target.value })}
        />
      </Field>
    </>
  );
}

function ColumnsBlockFields({
  block, onChange,
}: { block: ColumnsBlock; onChange: (u: (b: EmailBlock) => EmailBlock) => void }) {
  const set = (patch: Partial<ColumnsBlock>) =>
    onChange((b) => ({ ...b, ...patch }) as ColumnsBlock);

  const setRatio = (widths: number[]) =>
    onChange((b) => (b.type === "columns" ? applyColumnRatio(b, widths) : b));
  const activeRatio = columnRatioLabel(block);

  const setColumn = (
    columnId: string,
    patch: Partial<ColumnsBlock["columns"][number]>,
  ) =>
    onChange((b) => {
      if (b.type !== "columns") return b;
      return {
        ...b,
        columns: b.columns.map((column) =>
          column.id === columnId ? { ...column, ...patch } : column,
        ),
      } as ColumnsBlock;
    });

  return (
    <>
      <Field>
        <FieldLabel>Layout</FieldLabel>
        <div role="radiogroup" aria-label="Column layout" className="grid grid-cols-4 gap-1.5">
          {COLUMN_RATIOS.map((ratio) => {
            const active = activeRatio === ratio.label;
            return (
              <button
                key={ratio.label}
                type="button"
                role="radio"
                aria-checked={active}
                title={`Columns ${ratio.label}`}
                onClick={() => setRatio(ratio.widths)}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-lg border p-1.5 transition-colors",
                  active
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border text-muted-foreground hover:bg-muted/50",
                )}
              >
                <span className="flex h-4 w-full gap-0.5">
                  {ratio.widths.map((w, i) => (
                    <span
                      key={i}
                      className={cn("rounded-[3px]", active ? "bg-primary/70" : "bg-muted-foreground/35")}
                      style={{ flexGrow: w, flexBasis: 0 }}
                    />
                  ))}
                </span>
                <span className="text-[10px] font-medium tabular-nums">{ratio.label}</span>
              </button>
            );
          })}
        </div>
        <FieldDescription>
          {activeRatio
            ? "Widths hold on desktop. On phones the columns stack, or keep these proportions in a row."
            : "Custom widths. Pick a layout to reset them."}
        </FieldDescription>
      </Field>

      <Field>
        <FieldLabel>Mobile content orientation</FieldLabel>
        <OptionToggle
          ariaLabel="Mobile content orientation"
          value={block.mobile}
          onChange={(v) => set({ mobile: v as ColumnMobile })}
          options={[
            { value: "stack", label: "Stack" },
            { value: "stack-reverse", label: "Reverse" },
            { value: "row", label: "Row" },
          ]}
        />
      </Field>

      <Field>
        <FieldLabel>Column background</FieldLabel>
        <div className="flex items-center gap-2">
          <div className="grid flex-1 grid-cols-[28px_1fr] items-center gap-2">
            <input
              type="color"
              value={block.columnBackgroundColor ?? "#ffffff"}
              onChange={(e) => set({ columnBackgroundColor: e.target.value })}
              className="h-7 w-7 cursor-pointer rounded border p-0.5"
            />
            <Input
              value={block.columnBackgroundColor ?? ""}
              placeholder="Transparent"
              onChange={(e) => set({ columnBackgroundColor: e.target.value || undefined })}
              className="h-7 font-mono text-xs"
            />
          </div>
          {block.columnBackgroundColor && (
            <Button
              variant="ghost" size="sm" className="h-7 shrink-0 px-2 text-xs"
              onClick={() => set({ columnBackgroundColor: undefined })}
            >
              Clear
            </Button>
          )}
        </div>
      </Field>

      <Field>
        <FieldLabel>Border</FieldLabel>
        <OptionToggle
          ariaLabel="Border style"
          value={block.borderStyle}
          onChange={(v) => set({ borderStyle: v as BorderStyle })}
          options={[
            { value: "none", label: "None" },
            { value: "solid", label: "Solid" },
            { value: "dashed", label: "Dashed" },
            { value: "dotted", label: "Dotted" },
          ]}
        />
      </Field>

      {block.borderStyle !== "none" && (
        <Field>
          <FieldLabel>Border color</FieldLabel>
          <div className="grid grid-cols-[28px_1fr] items-center gap-2">
            <input
              type="color"
              value={block.borderColor}
              onChange={(e) => set({ borderColor: e.target.value })}
              className="h-7 w-7 cursor-pointer rounded border p-0.5"
            />
            <Input
              value={block.borderColor}
              onChange={(e) => set({ borderColor: e.target.value })}
              className="h-7 font-mono text-xs"
            />
          </div>
        </Field>
      )}

      <Field>
        <FieldLabel>Labels</FieldLabel>
        <OptionToggle
          ariaLabel="Label size"
          value={block.eyebrowSize ?? "small"}
          onChange={(v) => set({ eyebrowSize: v === "small" ? undefined : "label" })}
          options={[
            { value: "small", label: "Small" },
            { value: "label", label: "Large" },
          ]}
        />
        <FieldDescription>The small capitals above each cell's heading.</FieldDescription>
      </Field>

      <Field>
        <FieldLabel>Vertical alignment</FieldLabel>
        <OptionToggle
          ariaLabel="Vertical alignment"
          value={block.valign}
          onChange={(v) => set({ valign: v as ColumnVAlign })}
          options={[
            { value: "top", label: "Top" },
            { value: "middle", label: "Middle" },
            { value: "bottom", label: "Bottom" },
          ]}
        />
      </Field>

      <SliderField
        label="Rounded corners" value={block.borderRadius} min={0} max={32} step={1} suffix="px"
        onChange={(v) => set({ borderRadius: v })}
      />

      <SliderField
        label="Column gap" value={block.gap} min={0} max={40} step={2} suffix="px"
        description="Space between columns"
        onChange={(v) => set({ gap: v })}
      />

      <SliderField
        label="Cell padding" value={block.cellPadding} min={0} max={40} step={2} suffix="px"
        description="Inside each column"
        onChange={(v) => set({ cellPadding: v })}
      />

      <Separator />

      <FieldGroup>
        {block.columns.map((column, index) => (
          <Field key={column.id} className="gap-3">
            <FieldTitle>Column {index + 1}</FieldTitle>
            <div className="grid gap-2">
              <Input
                value={plainFromHtml(column.heading)}
                placeholder="Column headline"
                disabled={hasInlineFormatting(column.heading)}
                onChange={(e) => setColumn(column.id, { heading: htmlFromPlain(e.target.value) })}
              />
              <Textarea
                rows={3}
                value={plainFromHtml(column.body)}
                placeholder="Column description"
                disabled={hasInlineFormatting(column.body)}
                onChange={(e) => setColumn(column.id, { body: htmlFromPlain(e.target.value) })}
              />
              {(hasInlineFormatting(column.heading) || hasInlineFormatting(column.body)) && (
                <FieldDescription>
                  Formatted text (colours, bold, links) is edited on the canvas, so
                  plain-text edits here can&apos;t strip it.
                </FieldDescription>
              )}
            </div>

            <Field>
              <FieldLabel>Image</FieldLabel>
              <OptionToggle
                ariaLabel="Column image"
                value={column.showImage ? "on" : "off"}
                onChange={(v) => setColumn(column.id, { showImage: v === "on" })}
                options={[
                  { value: "on", label: "On" },
                  { value: "off", label: "Off" },
                ]}
              />
            </Field>
            {column.showImage && (
              <Field>
                <FieldLabel>Image URL</FieldLabel>
                <ImageUploadInput
                  value={column.imageSrc}
                  placeholder="https://..."
                  onChange={(imageSrc) => setColumn(column.id, { imageSrc })}
                />
              </Field>
            )}

            <Field>
              <FieldLabel>CTA</FieldLabel>
              <OptionToggle
                ariaLabel="Column CTA"
                value={column.showCta ? "on" : "off"}
                onChange={(v) => setColumn(column.id, { showCta: v === "on" })}
                options={[
                  { value: "on", label: "On" },
                  { value: "off", label: "Off" },
                ]}
              />
            </Field>
            {column.showCta && (
              <div className="grid gap-2">
                <Input
                  value={column.linkLabel}
                  placeholder="CTA label"
                  onChange={(e) => setColumn(column.id, { linkLabel: e.target.value })}
                />
                <Input
                  value={column.linkUrl}
                  placeholder="https://..."
                  onChange={(e) => setColumn(column.id, { linkUrl: e.target.value })}
                />
              </div>
            )}
          </Field>
        ))}
      </FieldGroup>
    </>
  );
}

/** True when rich text carries inline formatting a plain field would lose. */
function hasInlineFormatting(html: string) {
  return /<(span|strong|em|b|i|u|s|a|mark|code)\b/i.test(html);
}

function plainFromHtml(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*<p[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .trim();
}

function htmlFromPlain(value: string) {
  const text = value.trim();
  return text ? `<p>${text}</p>` : "<p></p>";
}

function SpacerBlockFields({
  block, onChange,
}: { block: SpacerBlock; onChange: (u: (b: EmailBlock) => EmailBlock) => void }) {
  return (
    <SliderField
      label="Height" value={block.height} min={8} max={80} step={4} suffix="px"
      description="Vertical gap"
      onChange={(h) => onChange((b) => ({ ...b, height: h }) as SpacerBlock)}
    />
  );
}

function RawHtmlBlockFields({
  block, onChange,
}: { block: RawHtmlBlock; onChange: (u: (b: EmailBlock) => EmailBlock) => void }) {
  return (
    <>
      <Field>
        <FieldLabel htmlFor="raw-label">Label</FieldLabel>
        <Input id="raw-label" value={block.label} onChange={(e) => onChange((b) => ({ ...b, label: e.target.value }) as RawHtmlBlock)} />
      </Field>
      <Field>
        <FieldLabel>HTML</FieldLabel>
        <HtmlCodeField
          value={block.html}
          onCommit={({ html, text }) =>
            // text is derived from the markup so the plain-text part of the
            // email never falls out of sync with what's rendered.
            onChange((b) => ({ ...b, html, text }) as RawHtmlBlock)
          }
        />
        <FieldDescription>
          Goes inside the email&apos;s table cell, so paste content rather than a
          whole page — a full document is trimmed to its &lt;body&gt;. Use tables
          and inline styles; flexbox and grid don&apos;t render in Outlook.
        </FieldDescription>
      </Field>
    </>
  );
}

function VideoBlockFields({
  block, onChange,
}: { block: VideoBlock; onChange: (u: (b: EmailBlock) => EmailBlock) => void }) {
  return (
    <>
      <Field>
        <FieldLabel htmlFor="video-url">Video URL</FieldLabel>
        <Input id="video-url" value={block.url} placeholder="https://youtube.com/..."
          onChange={(e) => onChange((b) => ({ ...b, url: e.target.value }) as VideoBlock)} />
      </Field>
      <Field>
        <FieldLabel htmlFor="video-cap">Caption</FieldLabel>
        <Input id="video-cap" value={block.caption}
          onChange={(e) => onChange((b) => ({ ...b, caption: e.target.value }) as VideoBlock)} />
      </Field>
    </>
  );
}

function SocialBlockFields({
  block, onChange,
}: { block: SocialBlock; onChange: (u: (b: EmailBlock) => EmailBlock) => void }) {
  return (
    <>
      <SocialLinksField
        links={block.links}
        onChange={(links) => onChange((b) => ({ ...b, links }) as SocialBlock)}
      />
      <Field>
        <FieldLabel>Icons</FieldLabel>
        <OptionToggle
          ariaLabel="Icon style"
          value={block.iconStyle ?? "brand"}
          onChange={(v) =>
            onChange((b) => ({ ...b, iconStyle: v === "brand" ? undefined : (v as SocialIconStyle) }) as SocialBlock)
          }
          options={[
            { value: "brand", label: "Colour" },
            { value: "dark", label: "Dark" },
            { value: "light", label: "White" },
          ]}
        />
        <FieldDescription>Dark is a dark glyph on a white disc, for light footers. White is a bare white glyph, for dark bands.</FieldDescription>
      </Field>
      <AlignmentField value={block.align} onChange={(align) => onChange((b) => ({ ...b, align }) as SocialBlock)} />
    </>
  );
}

function LogoBlockFields({
  block, onChange,
}: { block: LogoBlock; onChange: (u: (b: EmailBlock) => EmailBlock) => void }) {
  return (
    <>
      <Field>
        <FieldLabel htmlFor="logo-src">Logo URL</FieldLabel>
        <ImageUploadInput id="logo-src" value={block.src} placeholder="https://yoursite.com/logo.png"
          onChange={(src) => onChange((b) => ({ ...b, src }) as LogoBlock)} />
      </Field>
      <Field>
        <FieldLabel htmlFor="logo-alt">Alt text</FieldLabel>
        <Input id="logo-alt" value={block.alt}
          onChange={(e) => onChange((b) => ({ ...b, alt: e.target.value }) as LogoBlock)} />
      </Field>
      <Field>
        <FieldLabel htmlFor="logo-href">Link URL</FieldLabel>
        <Input id="logo-href" value={block.href ?? ""}
          onChange={(e) => onChange((b) => ({ ...b, href: e.target.value || undefined }) as LogoBlock)} />
      </Field>
      <SliderField
        label="Width" value={block.width} min={10} max={80} step={5} suffix="%"
        onChange={(w) => onChange((b) => ({ ...b, width: w }) as LogoBlock)}
      />
      <AlignmentField value={block.align} onChange={(align) => onChange((b) => ({ ...b, align }) as LogoBlock)} />
    </>
  );
}

function FooterBlockFields({
  block, document, onChange,
}: {
  block: FooterBlock;
  document: EmailDocument;
  onChange: (u: (b: EmailBlock) => EmailBlock) => void;
}) {
  const set = (patch: Partial<FooterBlock>) => onChange((b) => ({ ...b, ...patch }) as FooterBlock);
  return (
    <>
      <Field>
        <FieldLabel htmlFor="footer-co">Company name</FieldLabel>
        <Input id="footer-co" value={block.companyName}
          onChange={(e) => set({ companyName: e.target.value })} />
      </Field>
      <Field>
        <FieldLabel htmlFor="footer-addr">Address</FieldLabel>
        <Input id="footer-addr" value={block.address}
          onChange={(e) => set({ address: e.target.value })} />
        <FieldDescription>A postal address is required in marketing email.</FieldDescription>
      </Field>

      <Separator />

      <Field>
        <FieldTitle>Footer style</FieldTitle>
        <FieldDescription>
          The unsubscribe link is always added below the footer and takes this styling.
        </FieldDescription>
      </Field>
      <ColorField
        label="Band colour"
        value={block.backgroundColor}
        fallback={document.settings.contentColor}
        placeholder="None"
        onChange={(backgroundColor) => set({ backgroundColor })}
      />
      <ColorField
        label="Text colour"
        value={block.textColor}
        fallback="#888888"
        placeholder="Muted grey"
        onChange={(textColor) => set({ textColor })}
      />
      <ColorField
        label="Link colour"
        value={block.linkColor}
        fallback={block.textColor ?? "#999999"}
        placeholder="Same as text"
        onChange={(linkColor) => set({ linkColor })}
      />
      <AlignmentField value={block.align ?? "center"} onChange={(align) => set({ align })} />
    </>
  );
}

const BADGE_SHAPES = [
  { value: "999", label: "Pill" },
  { value: "6", label: "Rounded" },
  { value: "0", label: "Square" },
];

function BadgeBlockFields({
  block, document, onChange,
}: {
  block: BadgeBlock;
  document: EmailDocument;
  onChange: (u: (b: EmailBlock) => EmailBlock) => void;
}) {
  const set = (patch: Partial<BadgeBlock>) => onChange((b) => ({ ...b, ...patch }) as BadgeBlock);
  const shape = BADGE_SHAPES.some((s) => Number(s.value) === block.radius) ? String(block.radius) : "";
  return (
    <>
      <Field>
        <FieldLabel htmlFor="badge-text">Label</FieldLabel>
        <Input id="badge-text" value={block.text} onChange={(e) => set({ text: e.target.value })} />
        <FieldDescription>Sits above a headline. An empty badge is left out of the email.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel>Size</FieldLabel>
        <OptionToggle
          ariaLabel="Badge size"
          value={block.size}
          onChange={(v) => set({ size: v as BadgeSize })}
          options={[
            { value: "sm", label: "Small" },
            { value: "md", label: "Medium" },
            { value: "lg", label: "Large" },
          ]}
        />
      </Field>
      <Field>
        <FieldLabel>Shape</FieldLabel>
        <OptionToggle
          ariaLabel="Badge shape"
          value={shape}
          onChange={(v) => set({ radius: Number(v) })}
          options={BADGE_SHAPES}
        />
      </Field>
      <Field>
        <FieldLabel>Capitals</FieldLabel>
        <OptionToggle
          ariaLabel="Uppercase"
          value={block.uppercase ? "on" : "off"}
          onChange={(v) => set({ uppercase: v === "on" })}
          options={[
            { value: "on", label: "Uppercase" },
            { value: "off", label: "As typed" },
          ]}
        />
      </Field>
      <ColorField
        label="Pill colour"
        value={block.pillColor}
        fallback={document.settings.accentColor}
        placeholder="Theme accent"
        onChange={(pillColor) => set({ pillColor })}
      />
      <ColorField
        label="Text colour"
        value={block.pillTextColor}
        fallback="#ffffff"
        placeholder="White"
        onChange={(pillTextColor) => set({ pillTextColor })}
      />
      <AlignmentField value={block.align} onChange={(align) => set({ align })} />
    </>
  );
}

function ProgressBlockFields({
  block, document, onChange,
}: {
  block: ProgressBlock;
  document: EmailDocument;
  onChange: (u: (b: EmailBlock) => EmailBlock) => void;
}) {
  const set = (patch: Partial<ProgressBlock>) => onChange((b) => ({ ...b, ...patch }) as ProgressBlock);
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Field>
          <FieldLabel htmlFor="progress-raised">Raised</FieldLabel>
          <Input id="progress-raised" value={block.raised} onChange={(e) => set({ raised: e.target.value })} />
        </Field>
        <Field>
          <FieldLabel htmlFor="progress-goal">Goal</FieldLabel>
          <Input id="progress-goal" value={block.goal} onChange={(e) => set({ goal: e.target.value })} />
        </Field>
      </div>
      <SliderField
        label="Bar filled" value={block.percent}
        min={0} max={100} step={1} suffix="%"
        onChange={(percent) => set({ percent })}
      />
      <Field>
        <FieldLabel htmlFor="progress-note">Line under the bar</FieldLabel>
        <Input id="progress-note" value={block.note} onChange={(e) => set({ note: e.target.value })} />
        <FieldDescription>Who has given, or how long is left. Optional.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel>Ends</FieldLabel>
        <OptionToggle
          ariaLabel="Bar ends"
          value={block.rounded ? "round" : "square"}
          onChange={(v) => set({ rounded: v === "round" })}
          options={[
            { value: "round", label: "Round" },
            { value: "square", label: "Square" },
          ]}
        />
      </Field>
      <ColorField
        label="Bar colour"
        value={block.barColor}
        fallback={document.settings.buttonBackgroundColor}
        placeholder="Theme button"
        onChange={(barColor) => set({ barColor })}
      />
      <ColorField
        label="Track colour"
        value={block.trackColor}
        fallback="#e6e6e6"
        placeholder="Light bar colour"
        onChange={(trackColor) => set({ trackColor })}
      />
    </>
  );
}

function AgendaBlockFields({
  block, document, onChange,
}: {
  block: AgendaBlock;
  document: EmailDocument;
  onChange: (u: (b: EmailBlock) => EmailBlock) => void;
}) {
  const setItems = (items: AgendaItem[]) => onChange((b) => ({ ...b, items }) as AgendaBlock);
  const setItem = (id: string, patch: Partial<AgendaItem>) =>
    setItems(block.items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  const move = (index: number, by: number) => {
    const next = [...block.items];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item);
    setItems(next);
  };
  return (
    <>
      <Field>
        <FieldLabel>Items</FieldLabel>
        <FieldDescription>A time or a number on the left, then the item. Leave the left column empty to hide it.</FieldDescription>
      </Field>
      {block.items.map((item, index) => (
        <div key={item.id} className="flex flex-col gap-1.5 rounded-md border p-2">
          <div className="grid grid-cols-[72px_1fr] gap-1.5">
            <Input
              aria-label={`Item ${index + 1} label`}
              placeholder="7:00pm"
              value={item.label}
              onChange={(e) => setItem(item.id, { label: e.target.value })}
              className="h-8 text-xs"
            />
            <Input
              aria-label={`Item ${index + 1} title`}
              placeholder="Item"
              value={item.title}
              onChange={(e) => setItem(item.id, { title: e.target.value })}
              className="h-8 text-xs"
            />
          </div>
          <Input
            aria-label={`Item ${index + 1} detail`}
            placeholder="Detail (optional)"
            value={item.detail}
            onChange={(e) => setItem(item.id, { detail: e.target.value })}
            className="h-8 text-xs"
          />
          <div className="flex justify-end gap-0.5">
            <Button variant="ghost" size="icon-sm" aria-label="Move item up" disabled={index === 0} onClick={() => move(index, -1)}>
              <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={2} data-icon="icon" />
            </Button>
            <Button
              variant="ghost" size="icon-sm" aria-label="Move item down"
              disabled={index === block.items.length - 1}
              onClick={() => move(index, 1)}
            >
              <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} data-icon="icon" />
            </Button>
            <Button
              variant="ghost" size="sm" className="h-7 px-2 text-xs"
              onClick={() => setItems(block.items.filter((i) => i.id !== item.id))}
            >
              Remove
            </Button>
          </div>
        </div>
      ))}
      <Button
        variant="outline" size="sm"
        disabled={block.items.length >= 40}
        onClick={() => setItems([...block.items, createAgendaItem()])}
      >
        Add item
      </Button>
      <ColorField
        label="Left column colour"
        value={block.labelColor}
        fallback={document.settings.accentColor}
        placeholder="Theme accent"
        onChange={(labelColor) => onChange((b) => ({ ...b, labelColor }) as AgendaBlock)}
      />
      <ColorField
        label="Line colour"
        value={block.lineColor}
        fallback="#e5e5e5"
        placeholder="Light text colour"
        onChange={(lineColor) => onChange((b) => ({ ...b, lineColor }) as AgendaBlock)}
      />
    </>
  );
}

/**
 * A colour override: swatch + hex field + Clear. Unset (undefined) means the
 * block follows the theme; `fallback` is what the swatch shows meanwhile.
 */
export function ColorField({
  label,
  value,
  fallback,
  placeholder,
  onChange,
}: {
  label: string;
  value: string | undefined;
  fallback: string;
  placeholder: string;
  onChange: (value: string | undefined) => void;
}) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <div className="flex items-center gap-2">
        <div className="grid flex-1 grid-cols-[28px_1fr] items-center gap-2">
          <input
            type="color"
            aria-label={label}
            value={value ?? fallback}
            onChange={(e) => onChange(e.target.value)}
            className="h-7 w-7 cursor-pointer rounded border p-0.5"
          />
          <Input
            value={value ?? ""}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value || undefined)}
            className="h-7 font-mono text-xs"
          />
        </div>
        {value && (
          <Button
            variant="ghost" size="sm" className="h-7 shrink-0 px-2 text-xs"
            onClick={() => onChange(undefined)}
          >
            Clear
          </Button>
        )}
      </div>
    </Field>
  );
}

function AlignmentField({
  value, onChange,
}: { value: TextAlign; onChange: (a: TextAlign) => void }) {
  return (
    <Field>
      <FieldLabel>Alignment</FieldLabel>
      <OptionToggle
        ariaLabel="Alignment"
        value={value}
        onChange={(v) => onChange(v as TextAlign)}
        options={[
          { value: "left", label: "Align left", icon: TextAlignLeftIcon },
          { value: "center", label: "Align center", icon: TextAlignCenterIcon },
          { value: "right", label: "Align right", icon: TextAlignRightIcon },
        ]}
      />
    </Field>
  );
}

