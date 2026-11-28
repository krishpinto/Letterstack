"use client";

// Live email thumbnails, shared by the templates gallery and the "Start from"
// picker in the create-campaign dialog. Each one renders the compiled email
// HTML in a scaled, sandboxed iframe. There is no screenshot pipeline.

import { useEffect, useMemo, useRef, useState } from "react";
import { MailIcon } from "lucide-react";

import type { PrebuiltTemplate } from "@/lib/email/templates";
import { normalizeDocument, type EmailDocument } from "@/lib/email/document";
import { compileEmailDocument } from "@/lib/email/compiler";
import { cn } from "@/lib/utils";

export type ThumbSize = "default" | "compact";

/**
 * Sheet placement per size. "default" is the gallery tile: the email peeks in
 * from the top with fixed side margins. "compact" is for small cards (about
 * 150px wide), so the margins are relative and the email is scaled down more
 * to keep a roughly 600px wide viewport inside the sheet.
 */
const SIZES: Record<
  ThumbSize,
  { sheet: string; scale: number; frame: { width: string; height: string } }
> = {
  default: {
    sheet:
      "inset-x-8 top-7 bottom-0 rounded-t-md shadow-[0_8px_32px_rgba(0,0,0,0.35)]",
    scale: 0.4,
    frame: { width: "250%", height: "800%" },
  },
  compact: {
    sheet:
      "inset-x-[14%] top-[12%] bottom-0 rounded-t-[3px] shadow-[0_6px_18px_rgba(0,0,0,0.4)]",
    scale: 0.18,
    frame: { width: "556%", height: "600%" },
  },
};

/**
 * Live thumbnail, Resend-style: the compiled email renders as a white sheet
 * that peeks in from the top of the tile with side margins and is cropped at
 * the bottom, so only the top of the email shows. Inert to the page so
 * clicking the card still works.
 */
export function HtmlThumb({
  html,
  title,
  size = "default",
}: {
  html: string;
  title: string;
  size?: ThumbSize;
}) {
  const config = SIZES[size];
  return (
    <div className="pointer-events-none relative aspect-[16/11] w-full select-none">
      <div className={cn("absolute overflow-hidden bg-white", config.sheet)}>
        <iframe
          title={`Preview of ${title}`}
          srcDoc={html}
          sandbox=""
          scrolling="no"
          tabIndex={-1}
          aria-hidden
          className="absolute left-0 top-0 origin-top-left border-0"
          style={{ ...config.frame, transform: `scale(${config.scale})` }}
        />
      </div>
    </div>
  );
}

function EmptyThumb() {
  return (
    <div className="flex aspect-[16/11] w-full items-center justify-center">
      <MailIcon className="size-8 text-muted-foreground/40" />
    </div>
  );
}

/** Same footprint as a thumbnail, with nothing in it yet. */
function PendingThumb() {
  return <div className="aspect-[16/11] w-full" aria-hidden />;
}

/**
 * True once the element has come within `rootMargin` of `root` (the viewport
 * when `root` is null). It stays true, so a thumbnail that scrolls back out
 * of view keeps its iframe and does not reload.
 */
function useSeen(enabled: boolean, root: Element | null | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(!enabled);

  useEffect(() => {
    if (seen) return;
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { root: root ?? null, rootMargin: "160px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [seen, root]);

  return { ref, seen };
}

// Built-in templates never change at runtime, so their compiled HTML is kept
// for the session. Reopening the dialog or switching a filter does not
// compile the same template again.
const prebuiltHtmlCache = new Map<string, string>();

function prebuiltHtml(template: PrebuiltTemplate) {
  let html = prebuiltHtmlCache.get(template.id);
  if (html === undefined) {
    html = compileEmailDocument(template.build()).html;
    prebuiltHtmlCache.set(template.id, html);
  }
  return html;
}

type LazyProps = {
  size?: ThumbSize;
  /**
   * Compile and mount the iframe only when the thumbnail scrolls into view.
   * Off by default, so the gallery renders exactly as it always has.
   */
  lazy?: boolean;
  /** Scroll container to watch when `lazy` is on. Defaults to the viewport. */
  lazyRoot?: Element | null;
};

function PrebuiltThumbInner({
  template,
  size,
}: {
  template: PrebuiltTemplate;
  size?: ThumbSize;
}) {
  const html = useMemo(() => prebuiltHtml(template), [template]);
  return <HtmlThumb html={html} title={template.title} size={size} />;
}

export function TemplateThumb({
  template,
  size,
  lazy = false,
  lazyRoot,
}: { template: PrebuiltTemplate } & LazyProps) {
  const { ref, seen } = useSeen(lazy, lazyRoot);
  if (!lazy) return <PrebuiltThumbInner template={template} size={size} />;
  return (
    <div ref={ref}>
      {seen ? <PrebuiltThumbInner template={template} size={size} /> : <PendingThumb />}
    </div>
  );
}

export type SavedThumbSource = {
  name: string;
  document: EmailDocument | null;
};

function SavedThumbInner({
  template,
  size,
}: {
  template: SavedThumbSource;
  size?: ThumbSize;
}) {
  const html = useMemo(() => {
    if (!template.document) return null;
    try {
      return compileEmailDocument(normalizeDocument(template.document)).html;
    } catch {
      return null; // partial/legacy document: fall back to the empty state
    }
  }, [template.document]);

  if (!html) return <EmptyThumb />;
  return <HtmlThumb html={html} title={template.name} size={size} />;
}

export function SavedTemplateThumb({
  template,
  size,
  lazy = false,
  lazyRoot,
}: { template: SavedThumbSource } & LazyProps) {
  const { ref, seen } = useSeen(lazy, lazyRoot);
  if (!lazy) return <SavedThumbInner template={template} size={size} />;
  return (
    <div ref={ref}>
      {seen ? <SavedThumbInner template={template} size={size} /> : <PendingThumb />}
    </div>
  );
}
