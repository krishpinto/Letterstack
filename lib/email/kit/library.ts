// The ready-made sections in the "Add section" picker: every kit preset with
// short placeholder copy, built to fit the email it goes into. The look is
// read from the email's theme (a serif heading font is Classic, a dark page
// is Bold, anything else is Modern, with the theme's own corner radius), and
// the colours from its button colour, card colour and text colour.

import type { EmailDocumentSettings, EmailSection } from "../document";
import type { SectionPreset } from "../section-presets";
import { brandPalette, luminance } from "./palette";
import { LOOK, type Look, type LookId } from "./looks";
import {
  agenda,
  benefits,
  donation,
  eventDetails,
  feature,
  gallery,
  hero,
  masthead,
  newsList,
  quote,
  signOff,
  siteFooter,
  stats,
  zigzag,
  type Kit,
} from "./sections";
import { KIT_ASSETS } from "./assets";

const HEX = /^#[0-9a-f]{6}$/i;
const LINK = "https://example.org";

function isSerif(stack: string | undefined): boolean {
  if (!stack) return false;
  const first = stack.split(",")[0].toLowerCase();
  return /serif|playfair|lora|georgia|times|garamond/.test(first) && !first.includes("sans");
}

/** The look an email's theme is closest to. */
export function lookForSettings(s: EmailDocumentSettings): LookId {
  if (isSerif(s.headingFontFamily ?? s.fontFamily)) return "classic";
  if (HEX.test(s.backgroundColor) && luminance(s.backgroundColor) < 0.05) return "bold";
  return "modern";
}

/** A kit that matches an existing email's theme. */
export function kitForSettings(s: EmailDocumentSettings): Kit {
  const id = lookForSettings(s);
  const brand = HEX.test(s.buttonBackgroundColor) ? s.buttonBackgroundColor : s.accentColor;
  const p = brandPalette(brand);
  if (HEX.test(s.textColor)) {
    p.ink = s.textColor;
  }
  const surface = HEX.test(s.contentColor) ? s.contentColor : "#ffffff";
  const look: Look = {
    ...LOOK[id],
    radius: id === "bold" ? 0 : s.radius,
    surface: () => surface,
    page: () => s.backgroundColor,
  };
  return { look, p };
}

type Builder = (k: Kit) => EmailSection;

const LIBRARY: { id: string; name: string; description: string; build: Builder }[] = [
  {
    id: "hero",
    name: "Hero with badge",
    description: "A badge, a big headline, one line and a button.",
    build: (k) =>
      hero(k, {
        badge: "This month",
        title: "Our spring clean-up is this Saturday",
        highlight: "this Saturday",
        body: "Meet on the green at 10am. We bring gloves, bags and tea. You bring a friend.",
        button: { label: "Count me in", href: LINK },
      }),
  },
  {
    id: "feature",
    name: "Feature",
    description: "Label, headline, a short paragraph and one button.",
    build: (k) =>
      feature(k, {
        label: "Have your say",
        title: "Help us choose the new benches",
        body: "Three designs, one vote each. The winner is installed on the green in September.",
        link: { label: "Vote now", href: LINK },
      }),
  },
  {
    id: "news-list",
    name: "Short stories",
    description: "Two or three updates, each a title, a line and a link.",
    build: (k) =>
      newsList(k, {
        title: "In brief",
        items: [
          { title: "New bins arrive on 7 April", body: "The old ones are collected the same day.", link: { label: "Find your day", href: LINK } },
          { title: "Planning: 41 Station Road", body: "Comments are open until 2 April. Our summary sets out both sides." },
        ],
      }),
  },
  {
    id: "stats",
    name: "Three numbers",
    description: "Three big numbers with a line each, on a soft band.",
    build: (k) =>
      stats(k, {
        title: "Our year so far",
        items: [
          { value: "412", label: "members" },
          { value: "£2,140", label: "raised" },
          { value: "36", label: "events" },
        ],
      }),
  },
  {
    id: "benefits",
    name: "Three points",
    description: "Three short, numbered points side by side.",
    build: (k) =>
      benefits(k, {
        title: "Why join us",
        items: [
          { title: "Meet your neighbours", body: "Events every month, all free for members." },
          { title: "Be heard", body: "We take your questions to the council." },
          { title: "Make a difference", body: "From litter picks to new benches." },
        ],
      }),
  },
  {
    id: "event-details",
    name: "Event details",
    description: "When and where as two tiles, then RSVP and add to calendar.",
    build: (k) =>
      eventDetails(k, {
        title: "The details",
        when: { day: "Saturday 14 June", time: "10am to 4pm" },
        where: { place: "Village Hall", address: "1 Church Lane" },
        extra: "**Entry:** free. Everyone welcome.",
        rsvp: { label: "Tell us you're coming", href: LINK },
        calendar: { label: "Add to calendar", href: LINK },
      }),
  },
  {
    id: "donation",
    name: "Donation progress",
    description: "Your goal, a progress bar and a Donate button.",
    build: (k) =>
      donation(k, {
        label: "Our goal",
        title: "Help us raise £5,000 for the new minibus",
        body: "Every pound gets our members to matches, trips and hospital visits.",
        raised: "£3,250",
        goal: "£5,000",
        percent: 65,
        note: "88 people have given so far.",
        donate: { label: "Donate now", href: LINK },
      }),
  },
  {
    id: "agenda",
    name: "Agenda",
    description: "A numbered or timed list: an agenda, a programme, a rota.",
    build: (k) =>
      agenda(k, {
        label: "Agenda",
        title: "What we will cover",
        items: [
          { label: "1", title: "Welcome and apologies" },
          { label: "2", title: "Reports from the committee", detail: "Chair and treasurer" },
          { label: "3", title: "Questions from members" },
        ],
      }),
  },
  {
    id: "quote",
    name: "Quote",
    description: "One short quote and who said it.",
    build: (k) =>
      quote(k, {
        quote: "I joined not knowing anyone. Now this is the best part of my week.",
        name: "Hannah Lewis",
        role: "Member since 2025",
      }),
  },
  {
    id: "zigzag",
    name: "Image and text rows",
    description: "Two rows of a picture beside a short story, alternating sides.",
    build: (k) =>
      zigzag(k, {
        items: [
          {
            title: "Summer fair: the photos",
            body: "900 of you came to the green. Here are our favourite moments.",
            image: { src: `${KIT_ASSETS}/photo-1.png`, alt: "Bunting over the stalls on the green" },
            link: { label: "See them all", href: LINK },
          },
          {
            title: "New trees on Park Close",
            body: "Twelve oaks went in last week, paid for by your raffle tickets.",
            image: { src: `${KIT_ASSETS}/photo-4.png`, alt: "A row of young trees" },
            link: { label: "Read more", href: LINK },
          },
        ],
      }),
  },
  {
    id: "gallery",
    name: "Photo grid",
    description: "Four photos in a 2 by 2 grid, with a caption under each.",
    build: (k) =>
      gallery(k, {
        title: "A few favourite moments",
        photos: [
          { src: `${KIT_ASSETS}/photo-1.png`, alt: "Bunting over the stalls", caption: "The cake stall sold out by 2pm." },
          { src: `${KIT_ASSETS}/photo-2.png`, alt: "The sun over the green", caption: "Sunshine all day, for once." },
          { src: `${KIT_ASSETS}/photo-3.png`, alt: "The music tent", caption: "Live music until sunset." },
          { src: `${KIT_ASSETS}/photo-4.png`, alt: "Trees around the green", caption: "Tug of war: Elm Road won again." },
        ],
      }),
  },
  {
    id: "sign-off",
    name: "Sign-off",
    description: "A short personal close, signed with a name and role.",
    build: (k) =>
      signOff(k, {
        body: "Reply to this email any time. It comes straight to me.",
        signoff: "See you soon,",
        name: "Ruth Okafor",
        role: "Chair",
      }),
  },
  {
    id: "masthead",
    name: "Masthead",
    description: "Your organisation's name with an issue or date line.",
    build: (k) => masthead(k, { org: "Your organisation", line: "Monthly newsletter" }),
  },
  {
    id: "footer",
    name: "Footer",
    description: "Social links, your name and address. The unsubscribe line is always added.",
    build: (k) =>
      siteFooter(k, {
        org: "Your organisation",
        address: "1 High Street, Your Town",
        social: [
          { platform: "facebook", url: "" },
          { platform: "instagram", url: "" },
        ],
      }),
  },
];

/** The library in the picker's shape. */
export const SECTION_LIBRARY: SectionPreset[] = LIBRARY.map((item) => ({
  id: item.id,
  name: item.name,
  description: item.description,
  build: (settings) => item.build(kitForSettings(settings)),
}));
