// The fonts the editor offers. Web-safe stacks render everywhere. Web fonts
// are loaded with a <link> in the email's <head>, which Apple Mail and iOS
// Mail honour; Gmail and Outlook ignore it and render the stack's fallback,
// so every web font carries a web-safe fallback stack of the same kind.

export type FontOption = {
  label: string;
  /** The CSS font-family list written into the email. */
  value: string;
  kind: "safe" | "web";
  /** Google Fonts css2 `family=` parameter, for web fonts. */
  googleFamily?: string;
  /** What Gmail and Outlook show instead, for web fonts. */
  fallback?: string;
};

export const FONT_OPTIONS: FontOption[] = [
  // Values unchanged from before web fonts existed: stored documents match
  // these strings exactly.
  { label: "Arial", value: "Arial, Helvetica, sans-serif", kind: "safe" },
  { label: "Georgia", value: "Georgia, 'Times New Roman', serif", kind: "safe" },
  { label: "Trebuchet MS", value: "'Trebuchet MS', Tahoma, sans-serif", kind: "safe" },
  { label: "Verdana", value: "Verdana, Geneva, sans-serif", kind: "safe" },
  { label: "Tahoma", value: "Tahoma, Verdana, sans-serif", kind: "safe" },
  {
    label: "Inter",
    value: "Inter, Arial, Helvetica, sans-serif",
    kind: "web",
    googleFamily: "Inter:wght@300;400;500;600;700;800",
    fallback: "Arial",
  },
  {
    label: "Lato",
    value: "Lato, Arial, Helvetica, sans-serif",
    kind: "web",
    googleFamily: "Lato:wght@300;400;700;900",
    fallback: "Arial",
  },
  {
    label: "DM Sans",
    value: "'DM Sans', Arial, Helvetica, sans-serif",
    kind: "web",
    googleFamily: "DM+Sans:wght@300;400;500;600;700;800",
    fallback: "Arial",
  },
  {
    label: "Playfair Display",
    value: "'Playfair Display', Georgia, 'Times New Roman', serif",
    kind: "web",
    googleFamily: "Playfair+Display:wght@400;500;600;700;800;900",
    fallback: "Georgia",
  },
  {
    label: "Lora",
    value: "Lora, Georgia, 'Times New Roman', serif",
    kind: "web",
    googleFamily: "Lora:wght@400;500;600;700",
    fallback: "Georgia",
  },
  {
    label: "DM Serif Display",
    value: "'DM Serif Display', Georgia, 'Times New Roman', serif",
    kind: "web",
    googleFamily: "DM+Serif+Display",
    fallback: "Georgia",
  },
];

/** The first family in a font-family list, unquoted and lower-cased. */
function primaryFamily(stack: string): string {
  return (stack.split(",")[0] ?? "").trim().replace(/^['"]|['"]$/g, "").toLowerCase();
}

/** The web font a stack starts with, if it is one of ours. */
export function webFontFor(stack: string | undefined): FontOption | undefined {
  if (!stack) return undefined;
  const family = primaryFamily(stack);
  return FONT_OPTIONS.find((f) => f.kind === "web" && f.label.toLowerCase() === family);
}

/**
 * One Google Fonts stylesheet URL for every web font in `stacks`, or null
 * when none of them is a web font (the common case — and then the email gets
 * no <link> at all).
 */
export function googleFontsHref(stacks: (string | undefined)[]): string | null {
  const families: string[] = [];
  for (const stack of stacks) {
    const font = webFontFor(stack);
    if (font?.googleFamily && !families.includes(font.googleFamily)) {
      families.push(font.googleFamily);
    }
  }
  if (families.length === 0) return null;
  return `https://fonts.googleapis.com/css2?${families.map((f) => `family=${f}`).join("&")}&display=swap`;
}
