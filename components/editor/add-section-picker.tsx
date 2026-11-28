"use client";

import * as React from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon } from "@hugeicons/core-free-icons";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/coss-dialog";
import { HtmlThumb } from "@/components/email-thumbnail";
import { compileEmailDocument } from "@/lib/email/compiler";
import { createSection, type EmailDocument, type EmailSection } from "@/lib/email/document";
import { SECTION_PRESETS } from "@/lib/email/section-presets";

/**
 * "Add section": a blank section or a ready-made one. Each thumbnail is the
 * compiled HTML of that section in this email's theme, rendered small, so a
 * tile never drifts from what the section really looks like.
 */
export function AddSectionPicker({
  open,
  document,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  document: EmailDocument;
  onOpenChange: (open: boolean) => void;
  onPick: (section: EmailSection) => void;
}) {
  const settings = document.settings;
  // Built once per theme while the picker is open; each pick builds afresh,
  // so inserted sections get their own ids.
  const previews = React.useMemo(() => {
    if (!open) return [];
    return SECTION_PRESETS.map((preset) => {
      const section = preset.build(settings);
      const html = compileEmailDocument({ ...document, sections: [section] }).html;
      return { preset, html };
    });
    // The rest of the document doesn't change how a lone section looks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, settings]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Add section</DialogTitle>
          <DialogDescription>
            Start from a blank section or a ready-made one. Everything in it can be changed after.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" role="list" aria-label="Sections">
            <Tile
              title="Blank"
              description="One paragraph in a card."
              onClick={() => onPick(createSection(document))}
            >
              <div className="flex aspect-[16/11] w-full items-center justify-center">
                <HugeiconsIcon icon={Add01Icon} strokeWidth={1.5} className="size-7 text-muted-foreground" />
              </div>
            </Tile>
            {previews.map(({ preset, html }) => (
              <Tile
                key={preset.id}
                title={preset.name}
                description={preset.description}
                onClick={() => onPick(preset.build(settings))}
              >
                <HtmlThumb html={html} title={preset.name} size="compact" />
              </Tile>
            ))}
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

function Tile({
  title,
  description,
  onClick,
  children,
}: {
  title: string;
  description: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="listitem"
      onClick={onClick}
      className="group flex flex-col overflow-hidden rounded-xl border bg-card text-left text-foreground transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="bg-muted/60">{children}</div>
      <div className="flex flex-col gap-0.5 px-3 py-2">
        <span className="text-sm font-medium">{title}</span>
        <span className="line-clamp-2 text-xs text-muted-foreground">{description}</span>
      </div>
    </button>
  );
}
