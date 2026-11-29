// Ready-made sections for clubs, councils, charities and community groups.
// Each preset takes the kit (a look plus a brand palette) and its content,
// and returns one EmailSection made only of ordinary blocks, so every word
// is editable and the section can be restyled like any other.
//
// Tones: a section sits on the look's surface (white or paper), on a soft
// brand tint, on the brand colour, or on near-black ink. The preset picks
// text, button and badge colours that read on that tone. A template uses at
// most one ink band besides its footer, so the dark bands keep their weight.

import {
  createAgendaItem,
  createId,
  type AgendaBlock,
  type EmailBlock,
  type EmailSection,
  type HeadingScale,
  type ProgressBlock,
  type Sides,
  type SocialLink,
  type TextAlign,
} from "../document";
import { brandPalette, contrast, mix, type BrandPalette } from "./palette";
import { LOOK, SPACE, type Look, type LookId } from "./looks";
import {
  articleCard,
  badge,
  button,
  columns,
  divider,
  esc,
  footer,
  heading,
  image,
  paragraph,
  paras,
  social,
  spacer,
  span,
  type Cell,
} from "./blocks";

export type Kit = { look: Look; p: BrandPalette };

export function makeKit(look: LookId, brand: string): Kit {
  return { look: LOOK[look], p: brandPalette(brand) };
}

export type Tone = "surface" | "tint" | "brand" | "ink";

export type ToneColors = {
  bg: string;
  text: string;
  muted: string;
  /** Labels, big numbers and highlighted words. */
  accent: string;
  /** Inner cards on this tone. */
  card: string;
  line: string;
  button: { fill: string; color: string };
  /** A second, quieter button: an outline in the accent colour. */
  secondary: { fill: string; color: string };
  badge: { fill: string; color: string };
};

export function toneColors(k: Kit, tone: Tone): ToneColors {
  const { p } = k;
  const surface = k.look.surface(p);
  switch (tone) {
    case "surface":
      return {
        bg: surface,
        text: p.ink,
        muted: p.muted,
        accent: p.brandText,
        card: p.tint,
        line: p.line,
        button: { fill: p.button, color: p.onButton },
        secondary: { fill: surface, color: p.brandText },
        badge: { fill: p.tint, color: p.brandText },
      };
    case "tint":
      return {
        bg: p.tint,
        text: p.ink,
        muted: p.muted,
        accent: p.brandText,
        card: "#ffffff",
        line: p.tintStrong,
        button: { fill: p.button, color: p.onButton },
        secondary: { fill: p.tint, color: p.brandText },
        badge: { fill: "#ffffff", color: p.brandText },
      };
    case "brand": {
      // Highlighted words: a pale wash of the band, kept above large-text
      // contrast (3:1) on it.
      let soft = mix(p.brandBand, "#ffffff", 0.8);
      if (contrast(soft, p.brandBand) < 3) soft = "#ffffff";
      return {
        bg: p.brandBand,
        text: "#ffffff",
        muted: "#ffffff",
        accent: soft,
        card: mix(p.brandBand, "#000000", 0.18),
        line: mix(p.brandBand, "#ffffff", 0.3),
        button: { fill: "#ffffff", color: p.brandBand },
        secondary: { fill: p.brandBand, color: "#ffffff" },
        badge: { fill: "#ffffff", color: p.brandBand },
      };
    }
    case "ink": {
      let accent = mix(p.brand, "#ffffff", 0.55);
      if (contrast(accent, p.ink) < 4.5) accent = "#ffffff";
      return {
        bg: p.ink,
        text: "#ffffff",
        muted: mix("#ffffff", p.ink, 0.28),
        accent,
        card: mix(p.ink, "#ffffff", 0.08),
        line: mix(p.ink, "#ffffff", 0.2),
        // On near-black a brand fill can sink (crimson on ink is under 3:1),
        // so the button is white.
        button: { fill: "#ffffff", color: p.ink },
        secondary: { fill: p.ink, color: "#ffffff" },
        badge: { fill: "#ffffff", color: p.ink },
      };
    }
  }
}

/** One section on a tone, laid out as the look says (card or band). */
function section(
  k: Kit,
  preset: string,
  name: string,
  tone: Tone | "page",
  blocks: EmailBlock[],
  opts: {
    pad?: [number, number];
    mobilePad?: [number, number];
    headingScale?: HeadingScale;
  } = {},
): EmailSection {
  const [top, bottom] = opts.pad ?? [SPACE.md, SPACE.lg];
  const padding: Sides = { top, right: 0, bottom, left: 0 };
  const onPage = tone === "page";
  const colors = onPage ? undefined : toneColors(k, tone);
  return {
    id: createId(),
    name,
    layout: onPage ? "full" : k.look.layout,
    ...(colors ? { backgroundColor: colors.bg, textColor: colors.text } : {}),
    padding,
    radius: k.look.radius,
    shadow: false,
    mobile: {
      visibility: "all",
      ...(opts.mobilePad
        ? { padding: { top: opts.mobilePad[0], right: 0, bottom: opts.mobilePad[1], left: 0 } }
        : {}),
      ...(opts.headingScale ? { headingScale: opts.headingScale } : {}),
    },
    blocks,
    source: { kind: "prebuilt", id: preset },
  };
}

/**
 * A headline with its last words stressed: italic in the serif look, the
 * accent colour in the sans looks.
 */
function headline(k: Kit, text: string, highlight: string | undefined, accent: string): string {
  if (!highlight || !text.endsWith(highlight)) return esc(text);
  const head = esc(text.slice(0, text.length - highlight.length));
  if (!k.look.twoTone) return `${head}<em>${esc(highlight)}</em>`;
  return `${head}${span(highlight, { color: accent })}`;
}

/** A small label above a headline. Typed in capitals so it is plain, editable text. */
function labelHtml(text: string, color: string): string {
  return `<p>${span(text.toUpperCase(), { size: 13, weight: 700, color })}</p>`;
}

function linkHtml(link: { label: string; href: string }): string {
  // Written the way the sanitizer writes HTML back (& escaped, the arrow as a
  // character), so a template is already in its stored form.
  return `<p><a href="${esc(link.href)}"><strong>${esc(link.label)} →</strong></a></p>`;
}

/**
 * Label, headline, body and a link as one rich-text field. One field keeps
 * the spacing tight (a separate heading block brings its own padding) and
 * is still ordinary text to edit: the headline is an H2 or H3 in the
 * theme's heading font.
 */
function textModule(
  t: ToneColors,
  c: { label?: string; title?: string; level?: 2 | 3; body?: string; link?: { label: string; href: string } },
): string {
  const tag = `h${c.level ?? 2}`;
  return [
    c.label ? labelHtml(c.label, t.accent) : "",
    c.title ? `<${tag}>${esc(c.title)}</${tag}>` : "",
    c.body ? paras(c.body) : "",
    c.link ? linkHtml(c.link) : "",
  ].join("");
}

type Link = { label: string; href: string };

/** The look's button on a tone. The hero's is large; every later one is medium. */
function cta(k: Kit, t: ToneColors, link: Link, opts: { size?: "md" | "lg"; secondary?: Link; align?: TextAlign } = {}) {
  return button({
    label: link.label,
    href: link.href,
    align: opts.align ?? "left",
    fill: t.button.fill,
    color: t.button.color,
    shape: k.look.button.shape,
    size: opts.size ?? "md",
    ...(opts.secondary ? { secondary: { ...opts.secondary, fill: t.secondary.fill, color: t.secondary.color } } : {}),
  });
}

// ─── Presets ──────────────────────────────────────────────────────────────────

export type Masthead = { org: string; line: string };

/** The organisation's name as a wordmark, with an issue or date line. */
export function masthead(k: Kit, c: Masthead): EmailSection {
  if (k.look.id === "classic") {
    const t = toneColors(k, "surface");
    const rule = { ...spacer(6), backgroundColor: k.p.brand };
    return section(k, "masthead", "Masthead", "surface", [
      rule,
      heading(esc(c.org), 2, { align: "center", color: t.text }),
      paragraph(`<p>${span(c.line.toUpperCase(), { size: 12, weight: 700, color: t.muted })}</p>`, {
        align: "center",
        pt: 0,
      }),
      divider(t.text),
    ], { pad: [0, 0] });
  }
  if (k.look.id === "modern") {
    return section(k, "masthead", "Masthead", "page", [
      paragraph(
        `<p>${span(c.org, { weight: 700, size: 20, color: k.p.ink })}</p><p>${span(c.line, { size: 14, color: k.p.muted })}</p>`,
        { align: "center", pt: 0, pb: 0 },
      ),
    ], { pad: [0, SPACE.sm] });
  }
  const t = toneColors(k, "ink");
  return section(k, "masthead", "Masthead", "ink", [
    paragraph(
      `<p>${span(c.org, { weight: 700, size: 20, color: "#ffffff" })}<br>${span(c.line, { size: 14, color: t.muted })}</p>`,
      { pt: 0, pb: 0 },
    ),
  ], { pad: [0, SPACE.sm] });
}

export type Hero = {
  badge?: string;
  title: string;
  /** The last words of the title, stressed. */
  highlight?: string;
  body: string;
  button?: Link;
  secondary?: Link;
  image?: { src: string; alt: string };
};

/** Badge, display headline, one or two lines, one button. */
export function hero(k: Kit, c: Hero): EmailSection {
  const bold = k.look.id === "bold";
  const tone: Tone = bold ? "brand" : "surface";
  const t = toneColors(k, tone);
  const align: TextAlign = k.look.id === "classic" ? "center" : "left";
  const blocks: EmailBlock[] = [];
  if (c.image) blocks.push(image(c.image.src, c.image.alt), spacer(8));
  if (c.badge) {
    blocks.push(badge(c.badge, { align, fill: t.badge.fill, color: t.badge.color, radius: k.look.badgeRadius }));
  }
  blocks.push(
    heading(headline(k, c.title, c.highlight, t.accent), 0, { align, color: t.text }),
    paragraph(paras(c.body), { align, color: t.text }),
  );
  if (c.button) blocks.push(cta(k, t, c.button, { size: "lg", secondary: c.secondary, align }));
  const pad: [number, number] = bold ? [SPACE.lg, SPACE.xl] : [SPACE.xs, SPACE.md];
  return section(k, "hero", "Hero", tone, blocks, {
    pad,
    mobilePad: bold ? [SPACE.md, SPACE.lg] : undefined,
    headingScale: 0.75,
  });
}

export type Feature = {
  label?: string;
  title: string;
  body: string;
  link?: Link & { style?: "button" | "link" };
  image?: { src: string; alt: string };
  tone?: Tone;
};

/** Label, headline, a short paragraph and one button or link. */
export function feature(k: Kit, c: Feature): EmailSection {
  const tone = c.tone ?? "surface";
  const t = toneColors(k, tone);
  const blocks: EmailBlock[] = [];
  if (c.image) blocks.push(spacer(SPACE.md), image(c.image.src, c.image.alt));
  const asLink = c.link?.style === "link" ? c.link : undefined;
  blocks.push(paragraph(textModule(t, { label: c.label, title: c.title, body: c.body, link: asLink }), { color: t.text, pt: 16 }));
  if (c.link && !asLink) blocks.push(cta(k, t, c.link));
  return section(k, "feature", "Feature", tone, blocks, { pad: tone === "surface" ? [0, SPACE.sm] : [SPACE.sm, SPACE.md] });
}

export type NewsItem = { label?: string; title: string; body: string; link?: Link };

/**
 * A list of short stories in one section, split by hairlines: the
 * newsletter's repeated module.
 */
export function newsList(k: Kit, c: { title?: string; items: NewsItem[]; tone?: Tone }): EmailSection {
  const tone = c.tone ?? "surface";
  const t = toneColors(k, tone);
  const blocks: EmailBlock[] = [];
  c.items.forEach((item, i) => {
    if (i > 0) blocks.push(divider(t.text));
    blocks.push(
      paragraph(
        textModule(t, { label: i === 0 ? c.title : item.label, title: item.title, level: 3, body: item.body, link: item.link }),
        { color: t.text, pt: i === 0 ? 8 : 0 },
      ),
    );
  });
  return section(k, "news-list", "Stories", tone, blocks, { pad: tone === "surface" ? [0, SPACE.sm] : [SPACE.md, SPACE.sm] });
}

export type Stat = { value: string; label: string };

/** Three big numbers with a line each, on a tint. */
export function stats(k: Kit, c: { title?: string; items: Stat[]; tone?: Tone }): EmailSection {
  const tone = c.tone ?? "tint";
  const t = toneColors(k, tone);
  const blocks: EmailBlock[] = [];
  if (c.title) blocks.push(paragraph(labelHtml(c.title, t.accent), { pb: 0 }));
  blocks.push(
    columns(
      c.items.map((s) => ({ heading: span(s.value, { size: 44, color: t.accent }), body: s.label })),
      { gap: 16, color: t.text },
    ),
  );
  return section(k, "stats", "Numbers", tone, blocks, { pad: [SPACE.md, SPACE.xs] });
}

export type Benefit = { title: string; body: string };

/** Three short points side by side (stacked on phones). */
export function benefits(k: Kit, c: { title?: string; items: Benefit[]; tone?: Tone }): EmailSection {
  const tone = c.tone ?? "surface";
  const t = toneColors(k, tone);
  const blocks: EmailBlock[] = [];
  if (c.title) blocks.push(heading(esc(c.title), 2, { color: t.text }));
  blocks.push(
    columns(
      c.items.map((b, i) => ({
        heading: `${span(String(i + 1).padStart(2, "0"), { color: t.accent, size: 14, weight: 700 })}<br>${esc(b.title)}`,
        body: b.body,
      })),
      { gap: 16, color: t.text },
    ),
  );
  return section(k, "benefits", "Three points", tone, blocks, { pad: [SPACE.xs, SPACE.xs] });
}

export type EventDetails = {
  title?: string;
  when: { day: string; time: string };
  where: { place: string; address: string };
  /** A line under the tiles: price, what to bring, who can come. */
  extra?: string;
  rsvp: Link;
  calendar?: Link;
  tone?: Tone;
};

/** When and where as two tiles, one more line, then RSVP and add to calendar. */
export function eventDetails(k: Kit, c: EventDetails): EmailSection {
  const tone = c.tone ?? "tint";
  const t = toneColors(k, tone);
  const cells: Cell[] = [
    { eyebrow: "When", heading: esc(c.when.day), body: c.when.time },
    { eyebrow: "Where", heading: esc(c.where.place), body: c.where.address },
  ];
  const blocks: EmailBlock[] = [];
  if (c.title) blocks.push(heading(esc(c.title), 2, { color: t.text }));
  blocks.push(
    columns(cells, {
      gap: 12,
      fill: t.card,
      radius: k.look.innerRadius,
      padding: 20,
      color: t.text,
      border: k.look.id === "classic" ? t.line : undefined,
      eyebrowSize: "label",
    }),
  );
  if (c.extra) blocks.push(paragraph(paras(c.extra), { color: t.text, pt: 0 }));
  blocks.push(cta(k, t, c.rsvp, { secondary: c.calendar }));
  return section(k, "event-details", "Event details", tone, blocks, { pad: [SPACE.sm, SPACE.md] });
}

export type Donation = {
  label?: string;
  title: string;
  body: string;
  raised: string;
  goal: string;
  percent: number;
  note: string;
  donate: Link;
  secondary?: Link;
  tone?: Tone;
};

/** The appeal: a goal, a bar showing how far there is to go, and Donate. */
export function donation(k: Kit, c: Donation): EmailSection {
  const tone = c.tone ?? "tint";
  const t = toneColors(k, tone);
  return section(k, "donation", "Donation appeal", tone, [
    paragraph(textModule(t, { label: c.label, title: c.title, body: c.body }), { color: t.text, pt: 16 }),
    progress(k, t, c),
    cta(k, t, c.donate, { secondary: c.secondary }),
  ], { pad: [SPACE.sm, SPACE.md] });
}

function progress(k: Kit, t: ToneColors, c: Pick<Donation, "raised" | "goal" | "percent" | "note">): ProgressBlock {
  return {
    id: createId(),
    type: "progress",
    raised: c.raised,
    goal: c.goal,
    percent: c.percent,
    note: c.note,
    barColor: t.button.fill === "#ffffff" ? k.p.brand : t.button.fill,
    trackColor: tone(t) === "tint" ? "#ffffff" : k.p.tintStrong,
    rounded: k.look.id !== "bold",
    textColor: t.text,
  };
}

/** Which tone a set of colours came from, for the few presets that care. */
function tone(t: ToneColors): "tint" | "other" {
  return t.card === "#ffffff" ? "tint" : "other";
}

export type GiftLevel = { amount: string; does: string; href: string };

/** What a gift does: three amounts side by side, each a link to give it. */
export function giftLevels(k: Kit, c: { title?: string; items: GiftLevel[]; tone?: Tone }): EmailSection {
  const tone = c.tone ?? "surface";
  const t = toneColors(k, tone);
  const blocks: EmailBlock[] = [];
  if (c.title) blocks.push(paragraph(labelHtml(c.title, t.accent), { pb: 0, pt: 8 }));
  blocks.push(
    columns(
      c.items.map((g) => ({
        heading: span(g.amount, { size: 32, color: t.accent }),
        body: g.does,
        link: { label: `Give ${g.amount}`, url: g.href },
      })),
      { gap: 12, border: t.line, radius: k.look.innerRadius, padding: 20, color: t.text },
    ),
  );
  return section(k, "gift-levels", "Gift amounts", tone, blocks, { pad: [SPACE.sm, SPACE.xs] });
}

export type AgendaRow = { label: string; title: string; detail?: string };

/** A numbered or timed list: an agenda, a programme, a rota. */
export function agenda(
  k: Kit,
  c: { label?: string; title: string; intro?: string; items: AgendaRow[]; tone?: Tone },
): EmailSection {
  const tone = c.tone ?? "surface";
  const t = toneColors(k, tone);
  const list: AgendaBlock = {
    id: createId(),
    type: "agenda",
    items: c.items.map((item) => createAgendaItem(item.label, item.title, item.detail ?? "")),
    labelColor: t.accent,
    lineColor: t.line,
    textColor: t.text,
  };
  return section(k, "agenda", "Agenda", tone, [
    paragraph(textModule(t, { label: c.label, title: c.title, body: c.intro }), { color: t.text, pt: 16 }),
    list,
  ], { pad: [SPACE.sm, SPACE.sm] });
}

export type Quote = { quote: string; name: string; role: string; tone?: Tone };

/** One short quote and who said it. */
export function quote(k: Kit, c: Quote): EmailSection {
  const tone = c.tone ?? (k.look.id === "bold" ? "brand" : "tint");
  const t = toneColors(k, tone);
  const align: TextAlign = k.look.id === "classic" ? "center" : "left";
  const q = k.look.id === "classic" ? `<em>${esc(c.quote)}</em>` : esc(c.quote);
  return section(k, "quote", "Quote", tone, [
    paragraph(
      `<h2>${span("“", { color: t.accent })}${q}${span("”", { color: t.accent })}</h2><p><strong>${esc(c.name)}</strong><br>${span(c.role, { color: t.muted })}</p>`,
      { align, color: t.text, pt: 24 },
    ),
  ], { pad: [SPACE.sm, SPACE.md] });
}

export type Photo = { src: string; alt: string; caption?: string };

/** Up to four photos in a 2×2 grid, a caption under each. */
export function gallery(k: Kit, c: { title?: string; photos: Photo[]; tone?: Tone }): EmailSection {
  const tone = c.tone ?? "surface";
  const t = toneColors(k, tone);
  const blocks: EmailBlock[] = [];
  if (c.title) blocks.push(heading(esc(c.title), 2, { color: t.text }));
  for (let i = 0; i < c.photos.length; i += 2) {
    blocks.push(
      columns(
        c.photos.slice(i, i + 2).map((photo) => ({
          heading: "",
          body: photo.caption ?? "",
          image: { src: photo.src, alt: photo.alt },
        })),
        { gap: 12, radius: k.look.innerRadius, color: t.text, mobile: "row" },
      ),
    );
  }
  return section(k, "gallery", "Photo grid", tone, blocks, { pad: [SPACE.xs, SPACE.xs] });
}

export type Zigzag = { title: string; body: string; image: { src: string; alt: string }; link?: Link };

/** Image and text rows that alternate sides; the image stacks first on phones. */
export function zigzag(k: Kit, c: { title?: string; items: Zigzag[]; tone?: Tone }): EmailSection {
  const tone = c.tone ?? "surface";
  const t = toneColors(k, tone);
  const blocks: EmailBlock[] = [];
  if (c.title) blocks.push(heading(esc(c.title), 2, { color: t.text }));
  c.items.forEach((item, i) => {
    blocks.push(
      articleCard({
        headline: item.title,
        body: item.body,
        image: item.image,
        side: i % 2 ? "right" : "left",
        link: item.link ? { label: item.link.label, url: item.link.href } : undefined,
        imageRadius: k.look.innerRadius,
      }),
    );
  });
  return section(k, "zigzag", "Image and text rows", tone, blocks, { pad: [SPACE.xs, SPACE.sm] });
}

export type SignOff = { body: string; signoff: string; name: string; role: string };

/** A short personal close, signed. */
export function signOff(k: Kit, c: SignOff): EmailSection {
  const t = toneColors(k, "surface");
  return section(k, "sign-off", "Sign-off", "surface", [
    paragraph(
      `${paras(c.body, c.signoff)}<h3><em>${esc(c.name)}</em></h3><p>${span(c.role, { color: t.muted, size: 15 })}</p>`,
      { color: t.text, pt: k.look.id === "classic" ? 16 : 0 },
    ),
  ], { pad: [k.look.id === "classic" ? SPACE.xs : 0, SPACE.md] });
}

export type Footer = {
  org: string;
  address: string;
  note?: string;
  social?: Omit<SocialLink, "id">[];
};

/** The designed footer: a note, social links, name and address. */
export function siteFooter(k: Kit, c: Footer): EmailSection {
  const { p } = k;
  const dark = k.look.id === "bold";
  const text = dark ? mix("#ffffff", p.ink, 0.3) : p.muted;
  const blocks: EmailBlock[] = [];
  if (c.note) {
    blocks.push(paragraph(`<p>${span(c.note, { size: 15, color: dark ? "#ffffff" : p.ink })}</p>`, { align: "center", pb: 0 }));
  }
  if (c.social?.length) blocks.push({ ...social(c.social, "center"), iconStyle: dark ? "light" : "dark" });
  blocks.push(
    footer({
      name: c.org,
      address: c.address,
      color: text,
      linkColor: dark ? "#ffffff" : p.brandText,
      ...(dark ? { fill: p.ink } : {}),
    }),
  );
  return section(k, "footer", "Footer", dark ? "ink" : "page", blocks, { pad: [SPACE.sm, 0] });
}
