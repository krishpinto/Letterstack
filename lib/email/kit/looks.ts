// The three looks a template can wear. A look is the theme settings plus a
// few choices the section presets read (does a section sit on the page as a
// card or span it as a band, how round is a card, what is a button).
//
// - classic: a serif display face on a warm paper sheet. Calm, for councils
//   and associations.
// - modern:  a geometric sans in rounded cards on a cool grey page.
// - bold:    heavy sans type on full-width bands of colour.
//
// Every web font has a web-safe fallback of the same kind, so Gmail and
// Outlook (which ignore web fonts) still get a serif or a sans as designed.

import type { EmailDocumentSettings } from "../document";
import type { ButtonShape, ButtonSize } from "../buttons";
import type { TypeScale } from "../typography";
import type { BrandPalette } from "./palette";

export type LookId = "classic" | "modern" | "bold";

export const LOOKS: { id: LookId; label: string; hint: string }[] = [
  { id: "classic", label: "Classic", hint: "Serif headlines on a paper sheet" },
  { id: "modern", label: "Modern", hint: "Clean sans in rounded cards" },
  { id: "bold", label: "Bold", hint: "Big type on bands of colour" },
];

/** The 8px spacing scale every preset uses for section padding. */
export const SPACE = { xs: 8, sm: 16, md: 24, lg: 32, xl: 48, xxl: 64 } as const;

export type Look = {
  id: LookId;
  /** Sections sit on the page as cards (inset) or span it as bands (full). */
  layout: "inset" | "full";
  /** Corner radius of a section card and of inner cards. */
  radius: number;
  innerRadius: number;
  button: { shape: ButtonShape; size: ButtonSize };
  /** Badge corner radius: 999 is a pill. */
  badgeRadius: number;
  /** Headline uses a second colour for its last words. */
  twoTone: boolean;
  /** The page colour behind the sections. */
  page: (p: BrandPalette) => string;
  /** The default fill of a section. */
  surface: (p: BrandPalette) => string;
  settings: (p: BrandPalette) => Partial<EmailDocumentSettings>;
};

const SERIF_DISPLAY = "'Playfair Display', Georgia, 'Times New Roman', serif";
const LATO = "Lato, Arial, Helvetica, sans-serif";
const DM_SANS = "'DM Sans', Arial, Helvetica, sans-serif";
const INTER = "Inter, Arial, Helvetica, sans-serif";

// Playfair at 500 and 700: Georgia, its fallback, has 400 and 700, so the
// small headings stay bold and the large ones stay light without it.
const CLASSIC_SCALE: TypeScale = {
  display: { size: 46, weight: 500, lineHeight: 1.1, letterSpacing: -0.5 },
  h1: { size: 34, weight: 500, lineHeight: 1.15, letterSpacing: -0.3 },
  h2: { size: 27, weight: 700, lineHeight: 1.2, letterSpacing: -0.2 },
  h3: { size: 22, weight: 700, lineHeight: 1.3, letterSpacing: 0 },
  body: { size: 17, weight: 400, lineHeight: 1.65, letterSpacing: 0 },
  small: { size: 15, weight: 400, lineHeight: 1.6, letterSpacing: 0 },
};

const MODERN_SCALE: TypeScale = {
  display: { size: 44, weight: 700, lineHeight: 1.08, letterSpacing: -1.2 },
  h1: { size: 32, weight: 700, lineHeight: 1.15, letterSpacing: -0.8 },
  h2: { size: 24, weight: 700, lineHeight: 1.25, letterSpacing: -0.4 },
  h3: { size: 18, weight: 700, lineHeight: 1.35, letterSpacing: -0.1 },
  body: { size: 16, weight: 400, lineHeight: 1.65, letterSpacing: 0 },
  small: { size: 15, weight: 400, lineHeight: 1.6, letterSpacing: 0 },
};

// 700, not 800: Arial, the fallback in Gmail, at 800 turns into Arial Black.
const BOLD_SCALE: TypeScale = {
  display: { size: 52, weight: 700, lineHeight: 1.04, letterSpacing: -1 },
  h1: { size: 36, weight: 700, lineHeight: 1.1, letterSpacing: -0.6 },
  h2: { size: 26, weight: 700, lineHeight: 1.2, letterSpacing: -0.3 },
  h3: { size: 18, weight: 700, lineHeight: 1.35, letterSpacing: -0.2 },
  body: { size: 17, weight: 400, lineHeight: 1.6, letterSpacing: 0 },
  small: { size: 15, weight: 400, lineHeight: 1.6, letterSpacing: 0 },
};

function shared(p: BrandPalette): Partial<EmailDocumentSettings> {
  return {
    accentColor: p.brandText,
    linkColor: p.brandText,
    textColor: p.ink,
    buttonBackgroundColor: p.button,
    buttonTextColor: p.onButton,
    secondaryButtonBackgroundColor: "#ffffff",
    secondaryButtonTextColor: p.brandText,
    maxWidth: 600,
    padding: 32,
    shadowEnabled: false,
    buttonPaddingY: 14,
    buttonPaddingX: 26,
    buttonFontSize: 16,
  };
}

export const LOOK: Record<LookId, Look> = {
  classic: {
    id: "classic",
    layout: "inset",
    radius: 0,
    innerRadius: 4,
    button: { shape: "square", size: "md" },
    badgeRadius: 2,
    twoTone: false,
    page: () => "#f4efe6",
    surface: () => "#fffdf9",
    settings: (p) => ({
      ...shared(p),
      backgroundColor: "#f4efe6",
      contentColor: "#fffdf9",
      fontFamily: LATO,
      headingFontFamily: SERIF_DISPLAY,
      typeScale: CLASSIC_SCALE,
      radius: 0,
      buttonRadius: 2,
      sectionGap: 0,
    }),
  },
  modern: {
    id: "modern",
    layout: "inset",
    radius: 20,
    innerRadius: 14,
    button: { shape: "pill", size: "md" },
    badgeRadius: 999,
    twoTone: true,
    page: () => "#eef0f3",
    surface: () => "#ffffff",
    settings: (p) => ({
      ...shared(p),
      backgroundColor: "#eef0f3",
      contentColor: "#ffffff",
      fontFamily: DM_SANS,
      headingFontFamily: DM_SANS,
      typeScale: MODERN_SCALE,
      radius: 20,
      // The theme button radius is capped at 100 (a pill at any height).
      buttonRadius: 100,
      sectionGap: 12,
    }),
  },
  bold: {
    id: "bold",
    layout: "full",
    radius: 0,
    innerRadius: 0,
    button: { shape: "square", size: "lg" },
    badgeRadius: 0,
    twoTone: true,
    page: (p) => p.ink,
    surface: () => "#ffffff",
    settings: (p) => ({
      ...shared(p),
      backgroundColor: p.ink,
      contentColor: "#ffffff",
      fontFamily: INTER,
      headingFontFamily: INTER,
      typeScale: BOLD_SCALE,
      radius: 0,
      buttonRadius: 0,
      sectionGap: 0,
    }),
  },
};
