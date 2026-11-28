// The starter templates, written once and dressed in a look. Each
// organisation is fictional; the copy is short, plain and believable so a
// club secretary can see their own email in it and type over it.
//
// Every template reads well with no photos at all. The newsletter's lead
// story has an optional photo slot with neutral placeholder art from
// public/templates/community/, to replace or delete.

import { createDocument, type EmailDocument, type EmailSection } from "../document";
import { KIT_ASSETS } from "./assets";
import { LOOK, type LookId } from "./looks";
import {
  agenda,
  benefits,
  donation,
  eventDetails,
  feature,
  giftLevels,
  hero,
  makeKit,
  masthead,
  newsList,
  quote,
  signOff,
  siteFooter,
  stats,
  type Kit,
} from "./sections";

export type StarterCategory = "newsletter" | "event" | "fundraising" | "announce" | "welcome";

export type Starter = {
  id: string;
  title: string;
  description: string;
  category: StarterCategory;
  /** The fictional organisation's colour. */
  brand: string;
  look: LookId;
  subject: string;
  previewText: string;
  sections: (k: Kit) => EmailSection[];
};

/** Where links point until the sender changes them. */
const LINK = "https://example.org";


/** A Google Calendar "add event" link, so the button works as sent. */
function calendarLink(title: string, start: string, end: string, location: string) {
  const q = new URLSearchParams({ action: "TEMPLATE", text: title, dates: `${start}/${end}`, location });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

const SOCIAL = [
  { platform: "facebook" as const, url: LINK },
  { platform: "instagram" as const, url: LINK },
];

const MILLBROOK = { org: "Millbrook Residents' Association", address: "The Scout Hut, 2 Orchard Way, Millbrook MB4 2LT" };
const RIVERSIDE = { org: "Riverside Runners", address: "Riverside Boathouse, Quay Road, Kingsford KF1 3RW" };

export const STARTERS: Starter[] = [
  {
    id: "monthly-update",
    title: "Monthly newsletter",
    description: "A lead story, short updates, your numbers and a signed note from the chair.",
    category: "newsletter",
    brand: "#2f6b4f",
    look: "classic",
    subject: "March news: the Mill Lane crossing is happening",
    previewText: "Work starts 14 April. Plus the spring clean-up, new bins and a planning application.",
    sections: (k) => [
      masthead(k, { org: MILLBROOK.org, line: "March newsletter" }),
      hero(k, {
        // An optional photo: delete the image block and the story still leads.
        image: { src: `${KIT_ASSETS}/photo-5.png`, alt: "Mill Lane, where the new crossing will go" },
        badge: "Lead story",
        title: "The Mill Lane crossing is finally happening",
        highlight: "finally happening",
        body: "After two years of letters, surveys and one very long council meeting, work starts on 14 April. Here is what it means for your street.",
        button: { label: "Read the plan", href: LINK },
      }),
      newsList(k, {
        title: "Also this month",
        items: [
          {
            title: "Spring clean-up on Saturday 22nd",
            body: "Meet on the green at 10am. We bring gloves, bags and tea. You bring a friend.",
            link: { label: "Sign up", href: LINK },
          },
          {
            title: "New recycling bins for Elm Road and Park Close",
            body: "The council has confirmed the new bins arrive in the week of 7 April. The old ones are collected the same day.",
          },
          {
            title: "Planning: 41 Station Road",
            body: "An application for six flats is open for comments until 2 April. Our one-page summary sets out both sides.",
            link: { label: "Read the summary", href: LINK },
          },
        ],
      }),
      stats(k, {
        title: "Our year so far",
        items: [
          { value: "412", label: "households in membership" },
          { value: "£2,140", label: "raised for the green" },
          { value: "9", label: "streets with a rep" },
        ],
      }),
      feature(k, {
        label: "Next meeting",
        title: "Tuesday 8 April, 7pm at the Scout Hut",
        body: "Everyone is welcome, members or not. Bring your questions about the crossing and we will put them to the council.",
        link: {
          label: "Add it to your calendar",
          href: calendarLink("Millbrook Residents' meeting", "20270408T190000", "20270408T203000", "Scout Hut, 2 Orchard Way, Millbrook"),
          style: "link",
        },
      }),
      signOff(k, {
        body: "As always, reply to this email if something on your street needs our attention. We read every message.",
        signoff: "See you on the green,",
        name: "Ruth Okafor",
        role: "Chair, Millbrook Residents' Association",
      }),
      siteFooter(k, { ...MILLBROOK, social: SOCIAL }),
    ],
  },
  {
    id: "event-invitation",
    title: "Event invite",
    description: "Date, time and place up front, the plan for the day, and one button to book.",
    category: "event",
    brand: "#e8590c",
    look: "bold",
    subject: "You're invited: the Summer River 10K, Sunday 15 June",
    previewText: "One flat loop of the river, then cake at the boathouse. All paces welcome.",
    sections: (k) => [
      masthead(k, { org: RIVERSIDE.org, line: "Club events" }),
      hero(k, {
        badge: "Sunday 15 June",
        title: "The Summer River 10K is back",
        highlight: "is back",
        body: "One flat, fast loop of the river path, then cake at the boathouse. All paces welcome, from first-timers to the club's fastest.",
        button: { label: "Book your place", href: LINK },
      }),
      eventDetails(k, {
        title: "The details",
        when: { day: "Sunday 15 June", time: "Start 9am. Please arrive by 8:30." },
        where: { place: "Riverside Boathouse", address: "Quay Road, Kingsford KF1 3RW" },
        extra: "**Entry:** £12, or £8 for members. A medal and chip timing are included.",
        rsvp: { label: "Book your place", href: LINK },
        calendar: {
          label: "Add to calendar",
          href: calendarLink("Summer River 10K", "20270615T080000Z", "20270615T110000Z", "Riverside Boathouse, Quay Road, Kingsford"),
        },
      }),
      agenda(k, {
        label: "On the day",
        title: "How the morning runs",
        items: [
          { label: "8:00", title: "Bag drop and race numbers", detail: "In the boathouse, by the main doors" },
          { label: "8:45", title: "Warm-up on the lawn", detail: "Led by coach Sam" },
          { label: "9:00", title: "Race start" },
          { label: "9:20", title: "Kids' 1K", detail: "Ages 5 to 12, free to enter" },
          { label: "10:30", title: "Awards and cake" },
        ],
      }),
      benefits(k, {
        title: "Why run it with us",
        items: [
          { title: "Marshals all the way", body: "Friendly faces every 500m, and water at 3K and 7K." },
          { title: "A route for everyone", body: "Flat, traffic-free and wide enough to pass." },
          { title: "Proper post-race cake", body: "Baked by club members. There is always too much." },
        ],
      }),
      quote(k, {
        quote: "My first ever 10K. I was last over the line and got the loudest cheer of the day.",
        name: "Priya Shah",
        role: "Ran it in 2026",
      }),
      siteFooter(k, { ...RIVERSIDE, note: "Questions about the race? Just reply to this email.", social: SOCIAL }),
    ],
  },
  {
    id: "fundraising-appeal",
    title: "Fundraising appeal",
    description: "Your goal, how far you have come, what a gift does, and a clear Donate button.",
    category: "fundraising",
    brand: "#b0264f",
    look: "classic",
    subject: "Help us fill 2,000 winter boxes",
    previewText: "We are 68% of the way there. £25 pays for one full box for a family.",
    sections: (k) => [
      masthead(k, { org: "Hartley Food Bank", line: "Winter appeal" }),
      hero(k, {
        badge: "Winter appeal",
        title: "No one in Hartley should go hungry this winter",
        highlight: "this winter",
        body: "Last December we handed out 1,860 food boxes. This year we expect more. Your gift fills the shelves before the cold sets in.",
        button: { label: "Donate now", href: LINK },
      }),
      donation(k, {
        label: "Our goal",
        title: "2,000 boxes by 20 December",
        body: "Every box holds three days of meals for a family: tins, pasta, fresh fruit and something nice for the children.",
        raised: "£6,820",
        goal: "£10,000",
        percent: 68,
        note: "214 neighbours have given. 18 days to go.",
        donate: { label: "Donate now", href: LINK },
        secondary: { label: "Give monthly", href: LINK },
      }),
      giftLevels(k, {
        title: "What your gift does",
        items: [
          { amount: "£10", does: "Fills a breakfast bag for a child for a week.", href: LINK },
          { amount: "£25", does: "Pays for one full winter box for a family.", href: LINK },
          { amount: "£60", does: "Keeps our van on the road for a day of deliveries.", href: LINK },
        ],
      }),
      quote(k, {
        quote: "When I lost my job, the food bank kept us going. Now I volunteer on Tuesdays.",
        name: "Mark",
        role: "Hartley resident and volunteer",
      }),
      signOff(k, {
        body: "Thank you for standing with your neighbours. Every pound you give stays in Hartley.",
        signoff: "With thanks,",
        name: "Grace Adeyemi",
        role: "Coordinator, Hartley Food Bank",
      }),
      siteFooter(k, { org: "Hartley Food Bank", address: "St Mark's Church Hall, 9 Bridge Street, Hartley HT2 6QS", social: SOCIAL }),
    ],
  },
  {
    id: "announcement",
    title: "News announcement",
    description: "One piece of news told well, what it means for people, and a way to have their say.",
    category: "announce",
    brand: "#1f3a5f",
    look: "classic",
    subject: "The new Brook Street playground opens on 6 June",
    previewText: "Gates open at 10am. Plus: help us choose its name, and a road closure on Mill Hill.",
    sections: (k) => [
      masthead(k, { org: "Ashford Parish Council", line: "Village news" }),
      hero(k, {
        badge: "Announcement",
        title: "The new Brook Street playground opens on 6 June",
        highlight: "on 6 June",
        body: "After a year of fundraising and four months of building, the gates open at 10am on Saturday 6 June. Everyone is welcome at the opening.",
        button: { label: "See the plans", href: LINK },
      }),
      benefits(k, {
        title: "What's new",
        items: [
          { title: "Swings for every age", body: "Including a basket swing and a seat for wheelchair users." },
          { title: "Shade and seating", body: "Six new benches under the old oak trees." },
          { title: "Open dawn to dusk", body: "Every day, with lighting on the path in winter." },
        ],
      }),
      feature(k, {
        tone: "tint",
        label: "Have your say",
        title: "Help us name the playground",
        body: "Pupils at Ashford Primary have shortlisted three names. Vote for your favourite by 20 May and we will announce the winner at the opening.",
        link: { label: "Vote now", href: LINK },
      }),
      newsList(k, {
        title: "Also from the council",
        items: [
          { title: "Road closure: Mill Hill, 12 to 14 May", body: "Resurfacing works. Buses and cars will be sent via Church Lane." },
          { title: "Next council meeting", body: "Monday 19 May, 7:30pm at the Village Hall. Members of the public are welcome." },
        ],
      }),
      siteFooter(k, {
        org: "Ashford Parish Council",
        address: "Village Hall, 1 Church Lane, Ashford AS7 9PL",
        note: "Questions for the council? Reply to this email and the clerk will answer.",
        social: SOCIAL,
      }),
    ],
  },
];

/** A starter as an editor document, in its own look or any other, in any brand colour. */
export function buildStarter(
  starter: Starter,
  opts: { look?: LookId; brand?: string } = {},
): EmailDocument {
  const k = makeKit(opts.look ?? starter.look, opts.brand ?? starter.brand);
  const base = createDocument({ name: starter.title, subject: starter.subject });
  return {
    ...base,
    settings: { ...base.settings, ...LOOK[k.look.id].settings(k.p), previewText: starter.previewText },
    sections: starter.sections(k),
  };
}
