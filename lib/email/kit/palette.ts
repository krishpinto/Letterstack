// One brand colour in, every colour a template needs out. Templates never
// hard-code a colour of their own: they take these roles, so a template
// recolours from a single hex and the text stays readable whatever the
// brand is (a pale yellow brand gets dark text on its buttons, a dark navy
// gets white).

export type BrandPalette = {
  /** The colour as given. Button fills and progress bars. */
  brand: string;
  /** Text on a `brand` fill: white or ink, whichever reads better. */
  onBrand: string;
  /**
   * The main button fill. The brand itself when white text reads on it, or
   * when it is pale enough for ink text to read well; otherwise the darkened
   * band colour with white text (a mid orange with dark text looks muddy).
   */
  button: string;
  onButton: string;
  /** The brand as text on white or on `tint`: darkened until it passes AA. */
  brandText: string;
  /** A band or hero that always carries white text. */
  brandBand: string;
  /** A very light brand wash for soft bands and cards. */
  tint: string;
  /** A slightly stronger wash: progress tracks, hairlines on tint. */
  tintStrong: string;
  /** A near-black with a trace of the brand. Body text and dark bands. */
  ink: string;
  /** Secondary text on white and on tint. */
  muted: string;
  /** Hairlines and card borders on white. */
  line: string;
};

const WHITE = "#ffffff";
const BLACK = "#000000";
const BASE_INK = "#1b1a19";

/** #rgb or #rrggbb, lower-cased as #rrggbb. Anything else falls back. */
export function parseHex(value: string, fallback = "#2f6b4f"): string {
  const hex = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(hex)) return hex;
  if (/^#[0-9a-f]{3}$/.test(hex)) {
    return `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`;
  }
  return fallback;
}

function channels(hex: string): [number, number, number] {
  const h = parseHex(hex);
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function toHex([r, g, b]: number[]): string {
  return `#${[r, g, b]
    .map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, "0"))
    .join("")}`;
}

/** `a` moved towards `b` by `amount` (0 is `a`, 1 is `b`). */
export function mix(a: string, b: string, amount: number): string {
  const ca = channels(a);
  const cb = channels(b);
  return toHex(ca.map((c, i) => c + (cb[i] - c) * amount));
}

/** WCAG relative luminance. */
export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** `color` darkened in small steps until it reaches `ratio` against `against`. */
function darkenUntil(color: string, against: string, ratio: number): string {
  let out = color;
  for (let step = 1; step <= 20 && contrast(out, against) < ratio; step++) {
    out = mix(color, BLACK, step * 0.05);
  }
  return out;
}

export function brandPalette(input: string): BrandPalette {
  const brand = parseHex(input);
  const ink = mix(BASE_INK, brand, 0.06);
  const tint = mix(brand, WHITE, 0.9);
  // Text in the brand colour sits on white and on the tint, so it is
  // checked against the tint, the harder of the two, with some margin.
  const brandText = darkenUntil(brand, tint, 4.8);
  const whiteOnBrand = contrast(brand, WHITE) >= 4.5;
  const inkOnBrand = contrast(brand, ink) >= 7;
  const brandBand = darkenUntil(brand, WHITE, 4.8);
  return {
    brand,
    button: whiteOnBrand || inkOnBrand ? brand : brandBand,
    onButton: whiteOnBrand || !inkOnBrand ? WHITE : ink,
    onBrand: contrast(brand, WHITE) >= 4.5 ? WHITE : contrast(brand, ink) >= 4.5 ? ink : WHITE,
    brandText,
    brandBand,
    tint,
    tintStrong: mix(brand, WHITE, 0.78),
    ink,
    muted: mix(ink, WHITE, 0.3),
    line: mix(ink, WHITE, 0.86),
  };
}
