"use client";

import * as React from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon } from "@hugeicons/core-free-icons";
import { cn } from "@/lib/utils";
import { compileEmailDocument } from "@/lib/email/compiler";
import type { EmailDocument } from "@/lib/email/document";
import {
  GMAIL_CLIP_BYTES,
  GMAIL_CLIP_MESSAGE,
  estimateSentBytes,
  formatKb,
  gmailClipRisk,
} from "@/lib/email/size";

/**
 * About what Gmail receives: the compiled HTML plus what click tracking adds
 * to each link (see estimateSentBytes), recomputed shortly after the document stops
 * changing (compiling runs the sanitizer over every block, so not on every
 * keystroke). Null until the first compile.
 */
export function useCompiledSize(document: EmailDocument, delayMs = 700): number | null {
  const [bytes, setBytes] = React.useState<number | null>(null);
  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setBytes(estimateSentBytes(compileEmailDocument(document).html));
      } catch {
        // A document mid-edit that cannot compile has no size to report.
      }
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [document, delayMs]);
  return bytes;
}

/**
 * Floating notice on the canvas when the email is close to, or over, the
 * size where Gmail clips it. Nothing is shown below the warning threshold.
 */
export function EmailSizeNotice({ bytes }: { bytes: number | null }) {
  if (bytes === null) return null;
  const risk = gmailClipRisk(bytes);
  if (risk === "ok") return null;
  return (
    <div
      role="status"
      className={cn(
        "pointer-events-auto flex max-w-md items-start gap-2 rounded-xl border px-3 py-2 text-xs shadow-lg",
        risk === "over"
          ? "border-red-500/40 bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-100"
          : "border-amber-500/40 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100",
      )}
    >
      <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} className="mt-px size-4 shrink-0" />
      <span>
        <span className="font-semibold">{GMAIL_CLIP_MESSAGE}.</span>{" "}
        With link tracking it is about {formatKb(bytes)}; Gmail clips at about{" "}
        {formatKb(GMAIL_CLIP_BYTES)}. Remove a block, a section or a large raw-HTML block.
      </span>
    </div>
  );
}
