"use client";

// "Start from" picker for the create-campaign dialog: filter chips over a
// scrollable grid of live template thumbnails. It is a radio group, so one
// card is always selected and the arrow keys move the selection.

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { CheckIcon, PlusIcon } from "lucide-react";

import {
  PREBUILT_TEMPLATES,
  TEMPLATE_CATEGORIES,
  type PrebuiltTemplate,
  type TemplateCategory,
} from "@/lib/email/templates";
import type { EmailDocument } from "@/lib/email/document";
import {
  SavedTemplateThumb,
  TemplateThumb,
} from "@/components/email-thumbnail";
import { FieldTitle } from "@/components/ui/field";
import { cn } from "@/lib/utils";

export const BLANK_TEMPLATE_ID = "blank";

export type SavedTemplateOption = {
  id: string;
  name: string;
  document: EmailDocument | null;
};

type Filter = TemplateCategory | "all" | "saved";

type Option =
  | { kind: "blank"; id: string; name: string }
  | { kind: "prebuilt"; id: string; name: string; template: PrebuiltTemplate }
  | { kind: "saved"; id: string; name: string; template: SavedTemplateOption };

/** Display name for a template id, for the "<name> selected" line. */
export function templateOptionName(
  id: string,
  savedTemplates: SavedTemplateOption[],
): string {
  if (id === BLANK_TEMPLATE_ID) return "Blank";
  return (
    PREBUILT_TEMPLATES.find((template) => template.id === id)?.title ??
    savedTemplates.find((template) => template.id === id)?.name ??
    "Blank"
  );
}

const BLANK_OPTION: Option = {
  kind: "blank",
  id: BLANK_TEMPLATE_ID,
  name: "Blank",
};

function buildOptions(filter: Filter, saved: SavedTemplateOption[]): Option[] {
  const prebuilt: Option[] = PREBUILT_TEMPLATES.filter(
    (template) =>
      filter === "all" || (filter !== "saved" && template.category === filter),
  ).map((template) => ({
    kind: "prebuilt",
    id: template.id,
    name: template.title,
    template,
  }));
  const own: Option[] =
    filter === "all" || filter === "saved"
      ? saved.map((template) => ({
          kind: "saved",
          id: template.id,
          name: template.name,
          template,
        }))
      : [];
  // Blank stays first in every filter, so the default is always one step away.
  return [BLANK_OPTION, ...prebuilt, ...own];
}

export function TemplatePicker({
  value,
  onChange,
  savedTemplates,
}: {
  value: string;
  onChange: (id: string) => void;
  savedTemplates: SavedTemplateOption[];
}) {
  const [filter, setFilter] = useState<Filter>("all");
  // "Your templates" disappears when there are none, so never stay on it.
  const activeFilter: Filter =
    filter === "saved" && savedTemplates.length === 0 ? "all" : filter;

  const options = useMemo(
    () => buildOptions(activeFilter, savedTemplates),
    [activeFilter, savedTemplates],
  );

  const chips = useMemo(
    () => [
      ...TEMPLATE_CATEGORIES.map((item) => ({ key: item.key as Filter, label: item.label })),
      ...(savedTemplates.length > 0
        ? [{ key: "saved" as Filter, label: "Your templates" }]
        : []),
    ],
    [savedTemplates.length],
  );

  // The scroll area is state (not only a ref) so the lazy thumbnails can
  // watch it as their IntersectionObserver root.
  const [scrollArea, setScrollArea] = useState<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef(new Map<string, HTMLDivElement>());
  const [moreBelow, setMoreBelow] = useState(false);

  const updateFade = useCallback(() => {
    if (!scrollArea) return;
    const remaining =
      scrollArea.scrollHeight - scrollArea.scrollTop - scrollArea.clientHeight;
    setMoreBelow(remaining > 4);
  }, [scrollArea]);

  useEffect(() => {
    if (!scrollArea || !gridRef.current) return;
    updateFade();
    const observer = new ResizeObserver(updateFade);
    observer.observe(scrollArea);
    observer.observe(gridRef.current);
    return () => observer.disconnect();
  }, [scrollArea, updateFade]);

  // Roving tab stop: the selected card, or Blank when the selected template
  // is hidden by the current filter.
  const tabStopId = options.some((option) => option.id === value)
    ? value
    : BLANK_TEMPLATE_ID;

  function columnCount() {
    const grid = gridRef.current;
    if (!grid) return 1;
    const columns = getComputedStyle(grid).gridTemplateColumns;
    return Math.max(1, columns.split(" ").filter(Boolean).length);
  }

  function select(id: string, focus: boolean) {
    onChange(id);
    if (focus) cardRefs.current.get(id)?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const currentId = (event.target as HTMLElement).dataset.optionId;
    if (!currentId) return;
    const index = options.findIndex((option) => option.id === currentId);
    if (index === -1) return;

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      select(currentId, false);
      return;
    }

    const columns = columnCount();
    const last = options.length - 1;
    const step: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: columns,
      ArrowUp: -columns,
    };
    let next: number | null = null;
    if (event.key in step) {
      next = Math.min(last, Math.max(0, index + step[event.key]));
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = last;
    }
    if (next === null) return;
    event.preventDefault();
    select(options[next].id, true);
  }

  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <FieldTitle id="campaign-template-label">Start from</FieldTitle>
        <div
          role="group"
          aria-label="Filter templates"
          className="scrollbar-none flex min-w-0 gap-1.5 overflow-x-auto max-sm:w-full sm:flex-wrap"
        >
          {chips.map((chip) => {
            const active = chip.key === activeFilter;
            return (
              <button
                key={chip.key}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setFilter(chip.key);
                  // A new filter starts at the top of its list.
                  scrollArea?.scrollTo({ top: 0 });
                }}
                className={cn(
                  "h-7 shrink-0 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  active
                    ? "border-foreground/15 bg-accent text-foreground"
                    : "border-input text-muted-foreground hover:text-foreground",
                )}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative">
        <div
          ref={setScrollArea}
          onScroll={updateFade}
          className="-mx-1 max-h-[300px] overflow-y-auto px-1 [scrollbar-color:color-mix(in_oklab,var(--muted-foreground)_35%,transparent)_transparent] [scrollbar-gutter:stable] [scrollbar-width:thin]"
        >
          <div
            ref={gridRef}
            role="radiogroup"
            aria-labelledby="campaign-template-label"
            onKeyDown={onKeyDown}
            className="grid grid-cols-2 gap-3 py-1 sm:grid-cols-4"
          >
            {options.map((option) => (
              <TemplateCard
                key={option.id}
                option={option}
                checked={option.id === value}
                tabbable={option.id === tabStopId}
                scrollArea={scrollArea}
                onSelect={() => select(option.id, false)}
                cardRef={(node) => {
                  if (node) cardRefs.current.set(option.id, node);
                  else cardRefs.current.delete(option.id);
                }}
              />
            ))}
          </div>
        </div>
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-linear-to-t from-popover to-transparent transition-opacity duration-150",
            moreBelow ? "opacity-100" : "opacity-0",
          )}
        />
      </div>
    </div>
  );
}

function TemplateCard({
  option,
  checked,
  tabbable,
  scrollArea,
  onSelect,
  cardRef,
}: {
  option: Option;
  checked: boolean;
  tabbable: boolean;
  scrollArea: HTMLDivElement | null;
  onSelect: () => void;
  cardRef: (node: HTMLDivElement | null) => void;
}) {
  const isBlank = option.kind === "blank";
  return (
    <div
      ref={cardRef}
      role="radio"
      aria-checked={checked}
      aria-label={option.name}
      tabIndex={tabbable ? 0 : -1}
      data-option-id={option.id}
      onClick={onSelect}
      className="group/card min-w-0 cursor-pointer outline-none"
    >
      <div
        className={cn(
          "relative overflow-hidden rounded-[10px] border bg-muted transition-[border-color,box-shadow] duration-150 dark:bg-background",
          // Outline, not ring: the selected state already uses box-shadow.
          "outline-offset-2 group-focus-visible/card:outline-2 group-focus-visible/card:outline-ring",
          isBlank && "border-dashed",
          checked
            ? "border-primary shadow-[0_0_0_1px_var(--primary)]"
            : isBlank
              ? "border-muted-foreground/35 group-hover/card:border-muted-foreground/60"
              : "border-border group-hover/card:border-muted-foreground/40",
        )}
      >
        {option.kind === "blank" && (
          <div className="flex aspect-[16/11] w-full items-center justify-center text-muted-foreground">
            <PlusIcon className="size-5" />
          </div>
        )}
        {option.kind === "prebuilt" && (
          <TemplateThumb
            template={option.template}
            size="compact"
            lazy
            lazyRoot={scrollArea}
          />
        )}
        {option.kind === "saved" && (
          <SavedTemplateThumb
            template={option.template}
            size="compact"
            lazy
            lazyRoot={scrollArea}
          />
        )}
        {checked && (
          <span className="absolute right-1.5 top-1.5 flex size-[18px] items-center justify-center rounded-full bg-primary text-primary-foreground">
            <CheckIcon className="size-3" strokeWidth={3} />
          </span>
        )}
      </div>
      <p className="mt-1.5 truncate px-0.5 text-[12.5px] font-medium text-foreground">
        {option.name}
      </p>
    </div>
  );
}
