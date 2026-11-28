"use client";

import * as React from "react";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FONT_OPTIONS, googleFontsHref, webFontFor } from "@/lib/email/fonts";

const INHERIT = "__inherit";

/**
 * Font picker: web-safe stacks, then web fonts. Each option previews in its
 * own face. Picking a web font explains what Gmail will show instead.
 * `inheritLabel` adds a first option that clears the value (undefined).
 */
export function FontSelect({
  label,
  value,
  onChange,
  inheritLabel,
}: {
  label: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  inheritLabel?: string;
}) {
  useWebFonts(FONT_OPTIONS.map((f) => f.value));
  const web = webFontFor(value);
  const known = FONT_OPTIONS.some((f) => f.value === value);

  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select
        value={value === undefined ? INHERIT : value}
        onValueChange={(v) => onChange(v === INHERIT ? undefined : v)}
      >
        <SelectTrigger className="h-8 w-full text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {inheritLabel && (
            <>
              <SelectItem value={INHERIT} className="text-xs">
                {inheritLabel}
              </SelectItem>
              <SelectSeparator />
            </>
          )}
          {value !== undefined && !known && (
            <SelectItem value={value} className="text-xs">
              Custom ({value.split(",")[0]})
            </SelectItem>
          )}
          <SelectGroup>
            <SelectLabel className="text-[10px]">Web-safe</SelectLabel>
            {FONT_OPTIONS.filter((f) => f.kind === "safe").map((f) => (
              <SelectItem key={f.value} value={f.value} className="text-xs">
                <span style={{ fontFamily: f.value }}>{f.label}</span>
              </SelectItem>
            ))}
          </SelectGroup>
          <SelectSeparator />
          <SelectGroup>
            <SelectLabel className="text-[10px]">Web fonts</SelectLabel>
            {FONT_OPTIONS.filter((f) => f.kind === "web").map((f) => (
              <SelectItem key={f.value} value={f.value} className="text-xs">
                <span style={{ fontFamily: f.value }}>{f.label}</span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {web && (
        <FieldDescription>
          Gmail and Outlook show {web.fallback} instead: they don&apos;t load web fonts.
          Apple Mail and iOS Mail show {web.label}.
        </FieldDescription>
      )}
    </Field>
  );
}

/**
 * Load the Google Fonts stylesheet for any web fonts in `stacks` into the
 * app's own <head>, so the canvas and the font picker render them. One
 * <link> per distinct URL; links are left in place when the editor unmounts
 * (they are cached stylesheets, and removing them would flash the canvas).
 */
export function useWebFonts(stacks: (string | undefined)[]) {
  const href = googleFontsHref(stacks);
  React.useEffect(() => {
    if (!href || typeof document === "undefined") return;
    const exists = [...document.head.querySelectorAll<HTMLLinkElement>("link[data-ls-webfonts]")].some(
      (link) => link.href === new URL(href, window.location.href).href,
    );
    if (exists) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.dataset.lsWebfonts = "";
    document.head.appendChild(link);
  }, [href]);
}
