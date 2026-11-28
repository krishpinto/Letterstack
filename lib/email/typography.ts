// The theme's type scale: one size, weight, line height and letter spacing per
// text role. It is optional on a document. A document without one compiles
// with the sizes the compiler always used (CLASSIC_TYPE_SCALE describes them
// for the editor; the compiler writes them literally), so documents saved
// before the scale existed keep sending exactly the same HTML.

export type TypeRole = "display" | "h1" | "h2" | "h3" | "body" | "small";

export type TypeStyle = {
  /** px */
  size: number;
  /** 100–900 */
  weight: number;
  /** unitless multiplier */
  lineHeight: number;
  /** px, may be negative */
  letterSpacing: number;
};

export type TypeScale = Record<TypeRole, TypeStyle>;

export const TYPE_ROLES: { role: TypeRole; label: string; hint: string }[] = [
  { role: "display", label: "Display", hint: "Hero headlines" },
  { role: "h1", label: "Heading 1", hint: "Headings, text-section titles" },
  { role: "h2", label: "Heading 2", hint: "Section headings" },
  { role: "h3", label: "Heading 3", hint: "Card and column titles" },
  { role: "body", label: "Body", hint: "Paragraphs" },
  { role: "small", label: "Small", hint: "Card and column text" },
];

/**
 * The default for new documents: a large, light headline with tight leading,
 * comfortable 17px body text.
 */
export const EDITORIAL_TYPE_SCALE: TypeScale = {
  display: { size: 52, weight: 400, lineHeight: 1.05, letterSpacing: -1 },
  h1: { size: 36, weight: 500, lineHeight: 1.12, letterSpacing: -0.5 },
  h2: { size: 26, weight: 600, lineHeight: 1.2, letterSpacing: -0.2 },
  h3: { size: 19, weight: 600, lineHeight: 1.3, letterSpacing: 0 },
  body: { size: 17, weight: 400, lineHeight: 1.6, letterSpacing: 0 },
  small: { size: 14, weight: 400, lineHeight: 1.55, letterSpacing: 0 },
};

/**
 * What a document without a scale renders with, as a scale — the starting
 * values when someone first edits a role. Display had no classic size; it
 * borrows the editorial one.
 */
export const CLASSIC_TYPE_SCALE: TypeScale = {
  display: EDITORIAL_TYPE_SCALE.display,
  h1: { size: 32, weight: 800, lineHeight: 1.2, letterSpacing: 0 },
  h2: { size: 24, weight: 800, lineHeight: 1.2, letterSpacing: 0 },
  h3: { size: 18, weight: 800, lineHeight: 1.25, letterSpacing: 0 },
  body: { size: 16, weight: 400, lineHeight: 1.65, letterSpacing: 0 },
  small: { size: 14, weight: 400, lineHeight: 1.55, letterSpacing: 0 },
};

export const TYPE_SCALE_PRESETS: { id: string; label: string; scale: TypeScale | undefined }[] = [
  { id: "classic", label: "Classic", scale: undefined },
  { id: "editorial", label: "Editorial", scale: EDITORIAL_TYPE_SCALE },
];

export type HeadingLevel = 0 | 1 | 2 | 3;

/** Heading level 0 is "Display". */
export const HEADING_LEVEL_ROLE: Record<HeadingLevel, TypeRole> = {
  0: "display",
  1: "h1",
  2: "h2",
  3: "h3",
};

/** The style declarations for one role, ready for a style="" attribute. */
export function typeCss(style: TypeStyle): string {
  return `font-size:${style.size}px;line-height:${style.lineHeight};font-weight:${style.weight};letter-spacing:${style.letterSpacing}px;`;
}

export const FONT_WEIGHTS: { value: number; label: string }[] = [
  { value: 300, label: "Light" },
  { value: 400, label: "Regular" },
  { value: 500, label: "Medium" },
  { value: 600, label: "Semibold" },
  { value: 700, label: "Bold" },
  { value: 800, label: "Extra bold" },
  { value: 900, label: "Black" },
];

function clamp(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** A valid scale, or undefined when there is none. Never throws. */
export function sanitizeTypeScale(raw: unknown): TypeScale | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const input = raw as Record<string, unknown>;
  const scale = {} as TypeScale;
  for (const { role } of TYPE_ROLES) {
    const fallback = EDITORIAL_TYPE_SCALE[role];
    const style = (input[role] && typeof input[role] === "object" ? input[role] : {}) as Record<
      string,
      unknown
    >;
    scale[role] = {
      size: clamp(style.size, fallback.size, 8, 120),
      weight: Math.round(clamp(style.weight, fallback.weight, 100, 900) / 100) * 100,
      lineHeight: clamp(style.lineHeight, fallback.lineHeight, 0.8, 3),
      letterSpacing: clamp(style.letterSpacing, fallback.letterSpacing, -10, 20),
    };
  }
  return scale;
}

/**
 * The size, weight, line height and spacing a heading block renders with
 * before its own overrides: its role in the scale, or the classic heading
 * sizes (32/24/18px, weight 800, line height 1.2) when there is no scale.
 */
export function headingTypeStyle(scale: TypeScale | undefined, level: HeadingLevel): TypeStyle {
  if (scale) return scale[HEADING_LEVEL_ROLE[level]];
  if (level === 0) return CLASSIC_TYPE_SCALE.display;
  const size = level === 1 ? 32 : level === 2 ? 24 : 18;
  return { size, weight: 800, lineHeight: 1.2, letterSpacing: 0 };
}
