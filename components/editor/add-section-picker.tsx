"use client";

import * as React from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, Delete02Icon } from "@hugeicons/core-free-icons";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/coss-dialog";
import { Spinner } from "@/components/ui/spinner";
import { HtmlThumb } from "@/components/email-thumbnail";
import { compileEmailDocument } from "@/lib/email/compiler";
import {
  cloneSection,
  createSection,
  type EmailDocument,
  type EmailSection,
  type SavedSectionContent,
} from "@/lib/email/document";
import { SECTION_PRESETS } from "@/lib/email/section-presets";
import { errorMessage, fetchJson } from "@/lib/fetch-json";
import { OptionToggle } from "./inspector-controls";

type SavedSection = { id: string; name: string; content: SavedSectionContent };
type Tab = "ready" | "saved";

/** The compiled HTML of one section on its own, in this email's theme. */
function sectionHtml(document: EmailDocument, section: EmailSection): string {
  return compileEmailDocument({ ...document, sections: [section] }).html;
}

/**
 * "Add section": a blank section, a ready-made one, or one this workspace
 * saved. Each thumbnail is the compiled HTML of that section in this email's
 * theme, rendered small, so a tile never drifts from what it inserts.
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
  const [tab, setTab] = React.useState<Tab>("ready");
  const settings = document.settings;
  // Built once per theme while the picker is open; each pick builds afresh,
  // so inserted sections get their own ids.
  const previews = React.useMemo(() => {
    if (!open) return [];
    return SECTION_PRESETS.map((preset) => ({
      preset,
      html: sectionHtml(document, preset.build(settings)),
    }));
    // The rest of the document doesn't change how a lone section looks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, settings]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Add section</DialogTitle>
          <DialogDescription>
            Start from a blank section, a ready-made one, or one your workspace saved.
            Everything in it can be changed after.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <OptionToggle
            ariaLabel="Sections to show"
            value={tab}
            onChange={(v) => setTab(v as Tab)}
            className="mb-4 max-w-xs"
            options={[
              { value: "ready", label: "Ready-made" },
              { value: "saved", label: "Saved" },
            ]}
          />
          {tab === "ready" ? (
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
          ) : (
            <SavedSections open={open} document={document} onPick={onPick} />
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

/** The workspace's saved sections, loaded when the tab is opened. */
function SavedSections({
  open,
  document,
  onPick,
}: {
  open: boolean;
  document: EmailDocument;
  onPick: (section: EmailSection) => void;
}) {
  const [state, setState] = React.useState<
    { status: "loading" } | { status: "error"; message: string } | { status: "ready"; sections: SavedSection[] }
  >({ status: "loading" });

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setState({ status: "loading" });
    fetchJson<{ sections: SavedSection[] }>("/api/sections")
      .then((data) => {
        if (!cancelled) setState({ status: "ready", sections: data.sections });
      })
      .catch((error) => {
        if (!cancelled) setState({ status: "error", message: errorMessage(error, "Could not load saved sections.") });
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const remove = async (id: string) => {
    try {
      await fetchJson(`/api/sections/${id}`, { method: "DELETE" });
      setState((current) =>
        current.status === "ready"
          ? { status: "ready", sections: current.sections.filter((s) => s.id !== id) }
          : current,
      );
    } catch (error) {
      setState({ status: "error", message: errorMessage(error, "Could not delete that section.") });
    }
  };

  if (state.status === "loading") {
    return (
      <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
        <Spinner /> Loading saved sections…
      </div>
    );
  }
  if (state.status === "error") {
    return <p className="py-10 text-sm text-destructive">{state.message}</p>;
  }
  if (state.sections.length === 0) {
    return (
      <p className="py-10 text-sm text-muted-foreground">
        Nothing saved yet. Select a section in any email and choose &quot;Save for reuse&quot; to keep it here.
      </p>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" role="list" aria-label="Saved sections">
      {state.sections.map((saved) => (
        <div key={saved.id} className="relative">
          <Tile
            title={saved.name}
            description="Saved in this workspace"
            onClick={() =>
              onPick({ ...cloneSection(saved.content.section), source: { kind: "saved", id: saved.id } })
            }
          >
            <HtmlThumb html={sectionHtml(document, saved.content.section)} title={saved.name} size="compact" />
          </Tile>
          <button
            type="button"
            title={`Delete ${saved.name}`}
            aria-label={`Delete saved section ${saved.name}`}
            onClick={() => void remove(saved.id)}
            className="absolute right-1.5 top-1.5 flex size-7 items-center justify-center rounded-md border bg-card text-muted-foreground shadow-sm hover:text-destructive"
          >
            <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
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
      className="group flex w-full flex-col overflow-hidden rounded-xl border bg-card text-left text-foreground transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="bg-muted/60">{children}</div>
      <div className="flex flex-col gap-0.5 px-3 py-2">
        <span className="truncate text-sm font-medium">{title}</span>
        <span className="line-clamp-2 text-xs text-muted-foreground">{description}</span>
      </div>
    </button>
  );
}
