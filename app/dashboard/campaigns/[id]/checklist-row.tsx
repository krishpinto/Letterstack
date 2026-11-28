"use client";

import type { ReactNode } from "react";
import { CheckIcon, ChevronDownIcon } from "lucide-react";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

/**
 * Every row in the campaign checklist shares one grid: a 20px marker column,
 * the title and its one-line summary, then an optional right-hand slot. Open
 * content is indented to start under the title, not under the marker.
 */
const ROW_GRID =
  "grid grid-cols-[20px_minmax(0,1fr)_auto] items-start gap-3 px-4 py-4 sm:gap-4 sm:px-6 sm:py-5";
const CONTENT_INSET = "px-4 pb-5 sm:pb-6 sm:pl-[60px] sm:pr-6";

export type RowTone = "done" | "todo" | "warning";

export function StepMarker({ done }: { done: boolean }) {
  if (done) {
    return (
      <span
        className="mt-0.5 flex size-5 items-center justify-center rounded-full bg-emerald-600 text-white dark:bg-emerald-500 dark:text-emerald-950"
        aria-hidden
      >
        <CheckIcon className="size-3" strokeWidth={3} />
      </span>
    );
  }
  return (
    <span
      className="mt-0.5 size-5 rounded-full border-[1.5px] border-muted-foreground/40"
      aria-hidden
    />
  );
}

function RowText({
  title,
  summary,
  tone,
}: {
  title: string;
  summary: ReactNode;
  tone: RowTone;
}) {
  return (
    <span className="block min-w-0 text-left">
      <span className="block text-[15px] font-semibold leading-snug text-foreground">
        {title}
      </span>
      <span
        className={cn(
          "mt-1 block text-[13px]",
          tone === "done" && "truncate text-foreground",
          tone === "todo" && "truncate text-muted-foreground",
          // A warning says what to fix, so it wraps instead of cutting off.
          tone === "warning" && "text-amber-700 dark:text-amber-400",
        )}
      >
        {summary}
      </span>
    </span>
  );
}

/** A row that opens to show its fields. Only one is open at a time; the
 *  parent owns which. */
export function ChecklistRow({
  title,
  summary,
  done,
  tone,
  open,
  onOpenChange,
  children,
}: {
  title: string;
  summary: ReactNode;
  done: boolean;
  /** Defaults to "done" when done, else "todo". */
  tone?: RowTone;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      className={cn("transition-colors", open && "bg-muted/30")}
    >
      <CollapsibleTrigger
        className={cn(
          ROW_GRID,
          "group w-full cursor-pointer text-left outline-none focus-visible:bg-muted/40",
          !open && "hover:bg-muted/20",
        )}
      >
        <StepMarker done={done} />
        <RowText
          title={title}
          summary={summary}
          tone={tone ?? (done ? "done" : "todo")}
        />
        <ChevronDownIcon
          className="mt-1 size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
          aria-hidden
        />
      </CollapsibleTrigger>
      <CollapsibleContent className={CONTENT_INSET}>{children}</CollapsibleContent>
    </Collapsible>
  );
}

/** A row that never opens: the Content row (with its own actions) and every
 *  row of the read-only details list. */
export function StaticRow({
  title,
  summary,
  done,
  tone,
  actions,
}: {
  title: string;
  summary: ReactNode;
  done: boolean;
  tone?: RowTone;
  actions?: ReactNode;
}) {
  return (
    <div
      className={cn(
        ROW_GRID,
        actions && "max-sm:grid-cols-[20px_minmax(0,1fr)]",
      )}
    >
      <StepMarker done={done} />
      <RowText
        title={title}
        summary={summary}
        tone={tone ?? (done ? "done" : "todo")}
      />
      {actions && (
        <div className="flex items-center gap-2 max-sm:col-start-2">
          {actions}
        </div>
      )}
    </div>
  );
}
