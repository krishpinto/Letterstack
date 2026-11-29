"use client";

import * as React from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon, Bookmark01Icon, Copy01Icon, Delete02Icon } from "@hugeicons/core-free-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type {
  EmailDocument,
  EmailSection,
  HeadingScale,
  SectionVisibility,
  Sides,
} from "@/lib/email/document";
import { MIN_TEXT_CONTRAST, contrastRatio } from "@/lib/email/contrast";
import { ColorField } from "./block-inspector";
import { ImageUploadInput } from "./image-upload-input";
import { OptionToggle, SliderField } from "./inspector-controls";

type Tab = "style" | "mobile";

/**
 * Settings for one section, in the right inspector card: a Style tab and a
 * Mobile tab, with Duplicate and Delete at the bottom. A migrated email's
 * legacy section shows only a Customise button: until then it follows the
 * theme and is stored exactly as before.
 */
export function SectionInspector({
  section,
  document,
  canDelete,
  onUpdate,
  onCustomise,
  onDuplicate,
  onDelete,
  onSaveForReuse,
  onClose,
}: {
  section: EmailSection;
  document: EmailDocument;
  canDelete: boolean;
  onUpdate: (updater: (section: EmailSection) => EmailSection) => void;
  onCustomise: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  /** Save a copy to the workspace's saved sections. Absent where there is no workspace. */
  onSaveForReuse?: () => Promise<void>;
  onClose: () => void;
}) {
  const [saving, setSaving] = React.useState(false);
  const [tab, setTab] = React.useState<Tab>("style");
  const legacy = section.legacy === true;

  return (
    <>
      <div className="flex shrink-0 items-center gap-1 border-b px-2 py-1.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close section settings">
              <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} data-icon="icon" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Close</TooltipContent>
        </Tooltip>
        <div className="mx-0.5 h-3 w-px bg-border" />
        <Badge variant="secondary" className="text-[10px]">
          Section
        </Badge>
        <Input
          aria-label="Section name"
          value={section.name}
          maxLength={80}
          // Renaming is a section edit; the legacy section changes only through Customise.
          readOnly={legacy}
          onChange={(e) => onUpdate((s) => ({ ...s, name: e.target.value }))}
          className="ml-1 h-7 min-w-0 flex-1 border-transparent bg-transparent px-1.5 text-sm font-medium shadow-none hover:border-border focus-visible:border-border"
        />
      </div>

      <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-scrollbar]]:hidden">
        {legacy ? (
          <div className="flex flex-col gap-3 p-4">
            <p className="text-sm">Uses the theme&apos;s body style.</p>
            <p className="text-xs text-muted-foreground">
              This is your whole email as it was before sections. Customise it to give it its own
              background, padding and phone settings. It will look the same until you change something.
            </p>
            <Button size="sm" className="self-start" onClick={onCustomise}>
              Customise
            </Button>
          </div>
        ) : (
          <div className="p-4">
            <OptionToggle
              ariaLabel="Section settings"
              value={tab}
              onChange={(v) => setTab(v as Tab)}
              options={[
                { value: "style", label: "Style" },
                { value: "mobile", label: "Mobile" },
              ]}
            />
            <FieldGroup className="mt-4">
              {tab === "style" ? (
                <StyleFields section={section} document={document} onUpdate={onUpdate} />
              ) : (
                <MobileFields section={section} onUpdate={onUpdate} />
              )}
            </FieldGroup>
          </div>
        )}
      </ScrollArea>

      <div className="flex shrink-0 items-center gap-2 border-t px-3 py-2">
        <Button variant="outline" size="sm" onClick={onDuplicate}>
          <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} data-icon="inline-start" />
          Duplicate
        </Button>
        {onSaveForReuse && !legacy && (
          <Button
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onSaveForReuse();
              } finally {
                setSaving(false);
              }
            }}
          >
            <HugeiconsIcon icon={Bookmark01Icon} strokeWidth={2} data-icon="inline-start" />
            {saving ? "Saving…" : "Save for reuse"}
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
          disabled={!canDelete}
          onClick={onDelete}
        >
          <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} data-icon="inline-start" />
          Delete
        </Button>
      </div>
    </>
  );
}

/** Top, bottom and both sides; sides are one value, as the email is symmetric. */
function PaddingFields({
  value,
  onChange,
  label,
}: {
  value: Sides;
  onChange: (sides: Sides) => void;
  label: string;
}) {
  return (
    <>
      <SliderField
        label={`${label} top`}
        value={value.top}
        min={0}
        max={120}
        step={4}
        suffix="px"
        onChange={(top) => onChange({ ...value, top })}
      />
      <SliderField
        label={`${label} bottom`}
        value={value.bottom}
        min={0}
        max={120}
        step={4}
        suffix="px"
        onChange={(bottom) => onChange({ ...value, bottom })}
      />
      <SliderField
        label={`${label} sides`}
        value={value.left}
        min={0}
        max={80}
        step={4}
        suffix="px"
        description="Added to the theme's side padding."
        onChange={(side) => onChange({ ...value, left: side, right: side })}
      />
    </>
  );
}

function StyleFields({
  section,
  document,
  onUpdate,
}: {
  section: EmailSection;
  document: EmailDocument;
  onUpdate: (updater: (section: EmailSection) => EmailSection) => void;
}) {
  const s = document.settings;
  const inset = section.layout === "inset";
  const image = section.backgroundImage;
  // What shows behind the text when images are blocked.
  const fallback = section.backgroundColor ?? (inset ? s.contentColor : s.backgroundColor);
  const text = section.textColor ?? s.textColor;
  const ratio = contrastRatio(text, fallback);

  return (
    <>
      <Field>
        <FieldLabel>Layout</FieldLabel>
        <OptionToggle
          ariaLabel="Layout"
          value={section.layout}
          onChange={(v) => onUpdate((sec) => ({ ...sec, layout: v as EmailSection["layout"] }))}
          options={[
            { value: "inset", label: "Card" },
            { value: "full", label: "Full width" },
          ]}
        />
        <FieldDescription>
          {inset
            ? "A card inside the email's width."
            : "The background spans the whole email; the content keeps the email's width."}
        </FieldDescription>
      </Field>

      <ColorField
        label="Background"
        value={section.backgroundColor}
        fallback={fallback}
        placeholder={inset ? "Theme content colour" : "Page background"}
        onChange={(backgroundColor) => onUpdate((sec) => ({ ...sec, backgroundColor }))}
      />

      <Field>
        <FieldLabel htmlFor="section-bg-image">Background image</FieldLabel>
        <ImageUploadInput
          id="section-bg-image"
          value={image?.src ?? ""}
          placeholder="https://… or upload"
          onChange={(src) =>
            onUpdate((sec) => ({
              ...sec,
              backgroundImage: src
                ? { size: "cover", position: "center", ...sec.backgroundImage, src }
                : undefined,
            }))
          }
        />
        {image && (
          <div className="mt-2 flex flex-col gap-2">
            <OptionToggle
              ariaLabel="Image size"
              value={image.size}
              onChange={(size) =>
                onUpdate((sec) => ({ ...sec, backgroundImage: { ...image, size: size as "cover" | "contain" } }))
              }
              options={[
                { value: "cover", label: "Fill" },
                { value: "contain", label: "Fit" },
              ]}
            />
            <OptionToggle
              ariaLabel="Image position"
              value={image.position}
              onChange={(position) =>
                onUpdate((sec) => ({
                  ...sec,
                  backgroundImage: { ...image, position: position as "top" | "center" | "bottom" },
                }))
              }
              options={[
                { value: "top", label: "Top" },
                { value: "center", label: "Middle" },
                { value: "bottom", label: "Bottom" },
              ]}
            />
            <Button
              variant="ghost"
              size="sm"
              className="self-start px-2 text-xs"
              onClick={() => onUpdate((sec) => ({ ...sec, backgroundImage: undefined }))}
            >
              Remove image
            </Button>
          </div>
        )}
        <FieldDescription>
          Keep text as text, never in the image. The background colour shows when images are off.
          Outlook on Windows stretches the image to fill the section and
          draws square corners.
        </FieldDescription>
      </Field>

      <ColorField
        label="Text colour"
        value={section.textColor}
        fallback={s.textColor}
        placeholder="Theme text colour"
        onChange={(textColor) => onUpdate((sec) => ({ ...sec, textColor }))}
      />
      {ratio !== null && (
        <p
          role="status"
          className={cn(
            "-mt-2 text-xs",
            ratio < MIN_TEXT_CONTRAST ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground",
          )}
        >
          Contrast {ratio.toFixed(1)}:1 on {fallback}
          {ratio < MIN_TEXT_CONTRAST
            ? `. Hard to read${image ? " when images are off" : ""}; aim for ${MIN_TEXT_CONTRAST}:1.`
            : "."}
        </p>
      )}

      <PaddingFields
        label="Padding"
        value={section.padding}
        onChange={(padding) => onUpdate((sec) => ({ ...sec, padding }))}
      />

      {inset && (
        <>
          <SliderField
            label="Corner radius"
            value={section.radius}
            min={0}
            max={40}
            suffix="px"
            onChange={(radius) => onUpdate((sec) => ({ ...sec, radius }))}
          />
          <Field>
            <FieldLabel>Border</FieldLabel>
            <OptionToggle
              ariaLabel="Border"
              value={section.border?.style ?? "none"}
              onChange={(v) =>
                onUpdate((sec) => ({
                  ...sec,
                  border:
                    v === "none"
                      ? undefined
                      : { width: sec.border?.width ?? 1, color: sec.border?.color ?? "#e5e5e5", style: v as "solid" | "dashed" },
                }))
              }
              options={[
                { value: "none", label: "None" },
                { value: "solid", label: "Solid" },
                { value: "dashed", label: "Dashed" },
              ]}
            />
          </Field>
          {section.border && (
            <>
              <Field>
                <FieldLabel>Border width</FieldLabel>
                <OptionToggle
                  ariaLabel="Border width"
                  value={String(section.border.width)}
                  onChange={(v) =>
                    onUpdate((sec) => (sec.border ? { ...sec, border: { ...sec.border, width: v === "2" ? 2 : 1 } } : sec))
                  }
                  options={[
                    { value: "1", label: "1px" },
                    { value: "2", label: "2px" },
                  ]}
                />
              </Field>
              <ColorField
                label="Border colour"
                value={section.border.color}
                fallback="#e5e5e5"
                placeholder="#e5e5e5"
                onChange={(color) =>
                  onUpdate((sec) => (sec.border ? { ...sec, border: { ...sec.border, color: color ?? "#e5e5e5" } } : sec))
                }
              />
            </>
          )}
          <OnOffField
            label="Shadow"
            value={section.shadow}
            onChange={(shadow) => onUpdate((sec) => ({ ...sec, shadow }))}
          />
        </>
      )}
    </>
  );
}

/** An on/off setting, as the editor's other on/off pairs are drawn. */
function OnOffField({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <OptionToggle
        ariaLabel={label}
        value={value ? "on" : "off"}
        onChange={(v) => onChange(v === "on")}
        options={[
          { value: "off", label: "Off" },
          { value: "on", label: "On" },
        ]}
      />
      {description && <FieldDescription>{description}</FieldDescription>}
    </Field>
  );
}

const VISIBILITY_HELP: Record<SectionVisibility, string> = {
  all: "Shown everywhere.",
  desktop:
    "Hidden on phones. Apps that ignore email styles (some Android mail apps, Gmail with a non-Google account) still show it.",
  mobile:
    "Shown only on phones, never in Outlook. Apps that ignore email styles never show it, so don't put the only copy of key details here.",
};

function MobileFields({
  section,
  onUpdate,
}: {
  section: EmailSection;
  onUpdate: (updater: (section: EmailSection) => EmailSection) => void;
}) {
  const mobile = section.mobile;
  const setMobile = (patch: Partial<EmailSection["mobile"]>) =>
    onUpdate((sec) => ({ ...sec, mobile: { ...sec.mobile, ...patch } }));

  return (
    <>
      <Field>
        <FieldLabel>Show on</FieldLabel>
        <OptionToggle
          ariaLabel="Show on"
          value={mobile.visibility}
          onChange={(v) => setMobile({ visibility: v as SectionVisibility })}
          options={[
            { value: "all", label: "All" },
            { value: "desktop", label: "Desktop" },
            { value: "mobile", label: "Phones" },
          ]}
        />
        <FieldDescription>{VISIBILITY_HELP[mobile.visibility]}</FieldDescription>
      </Field>

      <OnOffField
        label="Different padding on phones"
        value={Boolean(mobile.padding)}
        onChange={(on) => setMobile({ padding: on ? { ...section.padding } : undefined })}
      />
      {mobile.padding && (
        <PaddingFields
          label="Phone padding"
          value={mobile.padding}
          onChange={(padding) => setMobile({ padding })}
        />
      )}

      {section.layout === "inset" && (
        <OnOffField
          label="Edge to edge on phones"
          description="No side gutter and square corners."
          value={Boolean(mobile.edgeToEdge)}
          onChange={(on) => setMobile({ edgeToEdge: on || undefined })}
        />
      )}

      <Field>
        <FieldLabel>Headline size on phones</FieldLabel>
        <OptionToggle
          ariaLabel="Headline size on phones"
          value={String(mobile.headingScale ?? 1)}
          onChange={(v) => {
            const scale = Number(v) as HeadingScale;
            setMobile({ headingScale: scale === 1 ? undefined : scale });
          }}
          options={[
            { value: "1", label: "100%" },
            { value: "0.85", label: "85%" },
            { value: "0.75", label: "75%" },
          ]}
        />
        <FieldDescription>Display, H1 and H2 headings without their own size.</FieldDescription>
      </Field>

      <p className="text-xs text-muted-foreground">
        Check the result in Preview on the phone view: the canvas shows the desktop layout.
      </p>
    </>
  );
}
