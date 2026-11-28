"use client";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CLASSIC_TYPE_SCALE,
  FONT_WEIGHTS,
  TYPE_ROLES,
  TYPE_SCALE_PRESETS,
  type TypeRole,
  type TypeScale,
  type TypeStyle,
} from "@/lib/email/typography";
import { SliderField } from "./inspector-controls";

function sameScale(a: TypeScale, b: TypeScale) {
  return TYPE_ROLES.every(({ role }) =>
    (Object.keys(a[role]) as (keyof TypeStyle)[]).every((key) => a[role][key] === b[role][key]),
  );
}

/**
 * The theme's type scale: a preset picker, then size / weight / line height /
 * letter spacing for each role. "Classic" means no scale at all — the sizes
 * documents have always compiled with — so picking it is how a document opts
 * back out. Editing a role on a classic document starts from those sizes.
 */
export function TypeScaleFields({
  value,
  onChange,
}: {
  value: TypeScale | undefined;
  onChange: (scale: TypeScale | undefined) => void;
}) {
  const preset = value
    ? TYPE_SCALE_PRESETS.find((p) => p.scale && sameScale(p.scale, value))?.id ?? "custom"
    : "classic";
  const shown = value ?? CLASSIC_TYPE_SCALE;

  const setRole = (role: TypeRole, patch: Partial<TypeStyle>) =>
    onChange({ ...shown, [role]: { ...shown[role], ...patch } });

  return (
    <div className="flex flex-col gap-3">
      <Field>
        <FieldLabel>Type scale</FieldLabel>
        <Select
          value={preset}
          onValueChange={(id) => {
            const next = TYPE_SCALE_PRESETS.find((p) => p.id === id);
            if (next) onChange(next.scale);
          }}
        >
          <SelectTrigger className="h-8 w-full text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TYPE_SCALE_PRESETS.map((p) => (
              <SelectItem key={p.id} value={p.id} className="text-xs">
                {p.label}
              </SelectItem>
            ))}
            {preset === "custom" && (
              <SelectItem value="custom" className="text-xs" disabled>
                Custom
              </SelectItem>
            )}
          </SelectContent>
        </Select>
        <FieldDescription>
          {preset === "classic"
            ? "The original sizes. Edit any role below to customise."
            : "Headings, text sections, cards and columns all follow this scale."}
        </FieldDescription>
      </Field>

      {TYPE_ROLES.map(({ role, label, hint }) => (
        <div key={role} className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium">{label}</span>
            <span className="truncate text-[11px] text-muted-foreground">{hint}</span>
          </div>
          <div className="grid grid-cols-[56px_minmax(0,1fr)_56px_56px] gap-1.5">
            <NumberCell
              label="Size"
              value={shown[role].size}
              min={8}
              max={120}
              step={1}
              onChange={(size) => setRole(role, { size })}
            />
            <div className="flex flex-col gap-0.5">
              <span className="text-[10px] text-muted-foreground">Weight</span>
              <Select
                value={String(shown[role].weight)}
                onValueChange={(v) => setRole(role, { weight: Number(v) })}
              >
                <SelectTrigger size="sm" className="h-7 w-full px-2 text-xs" aria-label={`${label} weight`}>
                  <SelectValue>{shown[role].weight}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {FONT_WEIGHTS.map((w) => (
                    <SelectItem key={w.value} value={String(w.value)} className="text-xs">
                      {w.value} {w.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <NumberCell
              label="Line"
              value={shown[role].lineHeight}
              min={0.8}
              max={3}
              step={0.05}
              onChange={(lineHeight) => setRole(role, { lineHeight })}
            />
            <NumberCell
              label="Spacing"
              value={shown[role].letterSpacing}
              min={-10}
              max={20}
              step={0.1}
              onChange={(letterSpacing) => setRole(role, { letterSpacing })}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function NumberCell({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[10px] text-muted-foreground">{label}</span>
      <Input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (e.target.value !== "" && Number.isFinite(n)) {
            onChange(Math.min(max, Math.max(min, Math.round(n * 100) / 100)));
          }
        }}
        className="h-7 px-1.5 text-xs tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
    </label>
  );
}

/**
 * Size and weight overrides for one heading. Unset means "follow the theme's
 * type scale"; the slider shows the inherited value until it is moved.
 */
export function TypeOverrideFields({
  inherited,
  fontSize,
  fontWeight,
  onChange,
}: {
  inherited: TypeStyle;
  fontSize: number | undefined;
  fontWeight: number | undefined;
  onChange: (patch: { fontSize?: number; fontWeight?: number }) => void;
}) {
  return (
    <>
      <SliderField
        label={fontSize === undefined ? "Size (theme)" : "Size"}
        value={fontSize ?? inherited.size}
        min={12}
        max={96}
        step={1}
        suffix="px"
        onChange={(v) => onChange({ fontSize: v, fontWeight })}
      />
      <Field>
        <FieldLabel>{fontWeight === undefined ? "Weight (theme)" : "Weight"}</FieldLabel>
        <Select
          value={String(fontWeight ?? inherited.weight)}
          onValueChange={(v) => onChange({ fontSize, fontWeight: Number(v) })}
        >
          <SelectTrigger className="h-8 w-full text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FONT_WEIGHTS.map((w) => (
              <SelectItem key={w.value} value={String(w.value)} className="text-xs">
                {w.value} {w.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {(fontSize !== undefined || fontWeight !== undefined) && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 self-start px-2 text-xs"
          onClick={() => onChange({ fontSize: undefined, fontWeight: undefined })}
        >
          Use theme size and weight
        </Button>
      )}
    </>
  );
}
