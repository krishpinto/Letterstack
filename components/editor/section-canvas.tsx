"use client";

import * as React from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Add01Icon,
  ArrowDown01Icon,
  ArrowUp01Icon,
  Copy01Icon,
  Delete02Icon,
} from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";
import type { EmailDocument, EmailSection } from "@/lib/email/document";
import { getEmailContainerShadow } from "@/lib/email/shadow";
import { SectionBlockList } from "./sortable-block-list";

export type SectionActions = {
  selectedSectionId: string;
  onSelectSection: (id: string) => void;
  /** Add a section at this index (0 is above the first). */
  onAddSection: (index: number) => void;
  onMoveSection: (id: string, direction: -1 | 1) => void;
  onDuplicateSection: (id: string) => void;
  onRemoveSection: (id: string) => void;
};

/**
 * The email on the canvas as a stack of sections, each drawn the way it
 * compiles: an inset card or a full-width band. Each section is a framed
 * row: hovering shows its outline and name, clicking its tab (or its own
 * padding) selects it, and an "Add section" seam sits between sections.
 */
export function SectionList({
  document,
  actions,
}: {
  document: EmailDocument;
  actions: SectionActions;
}) {
  const count = document.sections.length;
  const gap = document.settings.sectionGap ?? 0;
  return (
    <div className="flex w-full flex-col items-stretch">
      <SectionSeam index={0} onAdd={actions.onAddSection} edge="top" />
      {document.sections.map((section, index) => (
        <React.Fragment key={section.id}>
          <div style={{ marginTop: index > 0 ? gap : 0 }}>
            <SectionFrame
              section={section}
              index={index}
              count={count}
              document={document}
              selected={actions.selectedSectionId === section.id}
              actions={actions}
            />
          </div>
          <SectionSeam index={index + 1} onAdd={actions.onAddSection} edge={index === count - 1 ? "bottom" : "between"} />
        </React.Fragment>
      ))}
    </div>
  );
}

/** Where a new section can go: a line with an "Add section" button on hover. */
function SectionSeam({
  index,
  onAdd,
  edge,
}: {
  index: number;
  onAdd: (index: number) => void;
  edge: "top" | "between" | "bottom";
}) {
  return (
    <div className={cn("group/seam relative z-40 flex justify-center", edge === "bottom" ? "h-12" : "h-0")}>
      {/* A hover area around the button, narrow so it never covers a section
          tab, and before the button so it never covers the button either. */}
      {edge !== "bottom" && <div className="absolute left-1/2 -top-3 h-6 w-48 -translate-x-1/2" />}
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 flex items-center justify-center",
          edge === "bottom" ? "top-3" : "-top-3",
          // The bottom seam is always visible: it is how a first section is added.
          edge === "bottom" ? "opacity-100" : "opacity-0 transition-opacity group-hover/seam:opacity-100 focus-within:opacity-100",
        )}
      >
        {edge !== "bottom" && <div className="absolute inset-x-6 top-1/2 h-px bg-primary/50" />}
        <button
          type="button"
          onClick={() => onAdd(index)}
          className="pointer-events-auto relative inline-flex h-6 items-center gap-1 rounded-full border bg-card px-2.5 text-[11px] font-medium text-muted-foreground shadow-sm transition-colors hover:border-primary/50 hover:text-foreground"
        >
          <HugeiconsIcon icon={Add01Icon} strokeWidth={2} className="size-3" />
          Add section
        </button>
      </div>
    </div>
  );
}

function visibilityLabel(section: EmailSection): string | null {
  if (section.mobile.visibility === "desktop") return "Hidden on phones";
  if (section.mobile.visibility === "mobile") return "Phones only";
  return null;
}

function SectionFrame({
  section,
  index,
  count,
  document,
  selected,
  actions,
}: {
  section: EmailSection;
  index: number;
  count: number;
  document: EmailDocument;
  selected: boolean;
  actions: SectionActions;
}) {
  const s = document.settings;
  const legacy = section.legacy === true;
  const full = section.layout === "full" && !legacy;
  const image = legacy ? undefined : section.backgroundImage;
  // What the compiled email shows, so the canvas never drifts from it.
  const fill = legacy
    ? s.contentColor
    : section.backgroundColor ?? (full ? (image ? s.backgroundColor : undefined) : s.contentColor);
  const surface: React.CSSProperties = {
    backgroundColor: fill,
    backgroundImage: image ? `url("${image.src.replace(/"/g, "%22")}")` : undefined,
    backgroundSize: image?.size,
    backgroundPosition: image?.position,
    backgroundRepeat: image ? "no-repeat" : undefined,
  };
  const card: React.CSSProperties = legacy
    ? { borderRadius: s.radius, boxShadow: getEmailContainerShadow(s) }
    : full
      ? {}
      : {
          borderRadius: section.radius,
          border: section.border
            ? `${section.border.width}px ${section.border.style} ${section.border.color}`
            : undefined,
          boxShadow: section.shadow ? getEmailContainerShadow(s) : undefined,
        };
  const padding = legacy
    ? undefined
    : `${section.padding.top}px ${section.padding.right}px ${section.padding.bottom}px ${section.padding.left}px`;
  const hidden = visibilityLabel(section);

  const select = (event: React.MouseEvent) => {
    // Only the section's own padding, not a click inside a block.
    if (event.target === event.currentTarget) {
      event.stopPropagation();
      actions.onSelectSection(section.id);
    }
  };

  const content = (
    <div className="relative" style={{ padding }} onClick={select} data-section-padding="">
      <SectionBlockList section={section} sectionCount={count} />
    </div>
  );

  return (
    <div
      className={cn("group/section relative w-full", !full && "flex justify-center")}
      data-section-id={section.id}
    >
      <div
        className={cn(
          "relative w-full",
          // Frame: a hover outline, a stronger ring when selected.
          "after:pointer-events-none after:absolute after:inset-0 after:z-20 after:rounded-[inherit] after:transition-shadow",
          selected
            ? "after:shadow-[0_0_0_2px_var(--primary)]"
            : "group-hover/section:after:shadow-[0_0_0_1px_color-mix(in_oklch,var(--primary),transparent_55%)]",
        )}
        style={{ ...surface, ...card, maxWidth: full ? undefined : s.maxWidth }}
        onClick={select}
      >
        {full ? <div className="mx-auto" style={{ maxWidth: s.maxWidth }}>{content}</div> : content}

        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            actions.onSelectSection(section.id);
          }}
          className={cn(
            "absolute left-2 top-0 z-30 inline-flex -translate-y-1/2 items-center gap-1.5 rounded-full border bg-card px-2 py-0.5 text-[11px] font-medium shadow-sm transition-opacity",
            selected
              ? "border-primary text-foreground opacity-100"
              : "text-muted-foreground opacity-0 group-hover/section:opacity-100 focus-visible:opacity-100",
          )}
          aria-label={`Select section ${section.name}`}
        >
          {section.name}
          {hidden && <span className="rounded bg-muted px-1 text-[10px] text-muted-foreground">{hidden}</span>}
        </button>
        {hidden && !selected && (
          <span className="pointer-events-none absolute right-2 top-2 z-30 rounded-full bg-foreground/70 px-2 py-0.5 text-[10px] font-medium text-background">
            {hidden}
          </span>
        )}

        {selected && (
          <SectionToolbar
            section={section}
            index={index}
            count={count}
            actions={actions}
            inside={full}
          />
        )}
      </div>
    </div>
  );
}

/** Move, duplicate and delete, pinned just outside the section's left edge. */
function SectionToolbar({
  section,
  index,
  count,
  actions,
  inside,
}: {
  section: EmailSection;
  index: number;
  count: number;
  actions: SectionActions;
  /** Inside the left edge: a full-width band has no room beside it. */
  inside: boolean;
}) {
  return (
    <div
      className={cn(
        "absolute z-30 flex flex-col items-center gap-0.5 rounded-lg border bg-card p-1 shadow-lg",
        inside ? "left-2 top-5" : "left-0 top-1 -translate-x-[calc(100%+10px)]",
      )}
      onClick={(event) => event.stopPropagation()}
      role="toolbar"
      aria-label="Section actions"
    >
      <ToolbarButton title="Move section up" disabled={index === 0} onClick={() => actions.onMoveSection(section.id, -1)} icon={ArrowUp01Icon} />
      <ToolbarButton title="Move section down" disabled={index === count - 1} onClick={() => actions.onMoveSection(section.id, 1)} icon={ArrowDown01Icon} />
      <div className="my-0.5 h-px w-5 bg-border" />
      <ToolbarButton title="Duplicate section" onClick={() => actions.onDuplicateSection(section.id)} icon={Copy01Icon} />
      <ToolbarButton
        title="Delete section"
        disabled={count <= 1}
        onClick={() => actions.onRemoveSection(section.id)}
        icon={Delete02Icon}
        className="text-destructive/70 hover:bg-destructive/10 hover:text-destructive"
      />
    </div>
  );
}

function ToolbarButton({
  title,
  icon,
  onClick,
  disabled,
  className,
}: {
  title: string;
  icon: typeof Copy01Icon;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex size-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30",
        className,
      )}
    >
      <HugeiconsIcon icon={icon} strokeWidth={2} className="size-3.5" />
    </button>
  );
}
