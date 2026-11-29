// The starter templates, written once and dressed in a look. Each
// organisation is fictional; the copy is short, plain and believable so a
// club secretary can see their own email in it and type over it.
//
// Every template reads well with no photos at all. The optional photo slots
// (the newsletter's lead story, the recap's grid) hold neutral placeholder
// art from public/templates/community/, to replace or delete.

import { createDocument, type EmailDocument, type EmailSection } from "../document";
import { KIT_ASSETS } from "./assets";
import { LOOK, type LookId } from "./looks";
import {
  agenda,
  benefits,
  donation,
  eventDetails,
  feature,
  gallery,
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
  {
    id: "new-member-welcome",
    title: "Welcome a new member",
    description: "A warm hello, three first steps, a word from a member and who to ask.",
    category: "welcome",
    brand: "#e8590c",
    look: "bold",
    subject: "Welcome to Riverside Runners",
    previewText: "Everything you need for your first few weeks, from where we meet to who to ask.",
    sections: (k) => [
      masthead(k, { org: RIVERSIDE.org, line: "Welcome" }),
      hero(k, {
        badge: "New member",
        title: "Welcome to the club. You're one of us now.",
        highlight: "You're one of us now.",
        body: "We're so glad you joined. Here is everything you need for your first few weeks, from where we meet to who to ask.",
        button: { label: "See this week's runs", href: LINK },
      }),
      agenda(k, {
        label: "Your first steps",
        title: "Three things to do this week",
        items: [
          { label: "1", title: "Join the club WhatsApp group", detail: "Run times, lifts and lost property" },
          { label: "2", title: "Come to a Tuesday run", detail: "7pm from the boathouse. Three pace groups, and no one gets left behind." },
          { label: "3", title: "Pick up your club vest", detail: "Free with membership. Ask Jo at the desk." },
        ],
      }),
      stats(k, {
        title: "The club in numbers",
        items: [
          { value: "340", label: "members, every pace" },
          { value: "3", label: "group runs a week" },
          { value: "1987", label: "the year we started" },
        ],
      }),
      quote(k, {
        quote: "I joined not knowing anyone. Six months later I ran my first half marathon with a group of friends.",
        name: "Hannah Lewis",
        role: "Member since 2025",
      }),
      signOff(k, {
        body: "If you have a question, just reply to this email. It comes straight to me.",
        signoff: "See you on Tuesday,",
        name: "Jo Mensah",
        role: "Membership secretary, Riverside Runners",
      }),
      siteFooter(k, { ...RIVERSIDE, social: SOCIAL }),
    ],
  },
  {
    id: "agm-notice",
    title: "Meeting or AGM notice",
    description: "When and where, the agenda as a numbered list, and a call to join the committee.",
    category: "event",
    brand: "#6d28d9",
    look: "classic",
    subject: "Notice of our AGM: Thursday 12 March, 7pm",
    previewText: "Hear what we raised this year, help decide how we spend it, and meet the committee.",
    sections: (k) => [
      masthead(k, { org: "Oakfield Primary PTA", line: "Notice of meeting" }),
      hero(k, {
        badge: "AGM",
        title: "You're invited to our Annual General Meeting",
        highlight: "Annual General Meeting",
        body: "Every parent and carer at Oakfield is a member of the PTA. Come and hear what we raised this year, and help decide how we spend it.",
        button: { label: "Tell us you're coming", href: LINK },
      }),
      eventDetails(k, {
        when: { day: "Thursday 12 March", time: "7pm to 8:30pm" },
        where: { place: "School hall", address: "Oakfield Primary, Bell Road" },
        extra: "**Who can come:** every parent and carer. Children are welcome, and there will be squash and biscuits.",
        rsvp: { label: "Tell us you're coming", href: LINK },
        calendar: {
          label: "Add to calendar",
          href: calendarLink("Oakfield PTA AGM", "20270312T190000", "20270312T203000", "Oakfield Primary School, Bell Road"),
        },
      }),
      agenda(k, {
        label: "Agenda",
        title: "What we will cover",
        items: [
          { label: "1", title: "Welcome and apologies" },
          { label: "2", title: "Minutes of last year's AGM" },
          { label: "3", title: "Chair's report", detail: "A look back at the year" },
          { label: "4", title: "Treasurer's report", detail: "This year's accounts" },
          { label: "5", title: "Election of officers", detail: "Chair, treasurer and secretary" },
          { label: "6", title: "Any other business" },
        ],
      }),
      feature(k, {
        tone: "tint",
        label: "Join the committee",
        title: "Could you help run the PTA?",
        body: "We need a new treasurer and two class reps. It is about two hours a month, and you don't need any experience.",
        link: { label: "Put yourself forward", href: LINK },
      }),
      signOff(k, {
        body: "Can't make it? Reply to this email to send your apologies or a question for the committee.",
        signoff: "Thank you,",
        name: "Amara Shah",
        role: "Chair, Oakfield Primary PTA",
      }),
      siteFooter(k, { org: "Oakfield Primary PTA", address: "Oakfield Primary School, Bell Road, Oakfield OK3 8DN", social: SOCIAL }),
    ],
  },
  {
    id: "volunteer-call",
    title: "Call for volunteers",
    description: "What you need help with, the roles on offer, when and where, and one sign-up button.",
    category: "announce",
    brand: "#3d7a2a",
    look: "bold",
    subject: "We need 20 pairs of hands this spring",
    previewText: "Give us a morning a month and help grow food for the whole street.",
    sections: (k) => [
      masthead(k, { org: "Greenway Community Garden", line: "Volunteers wanted" }),
      hero(k, {
        badge: "Spring volunteering",
        title: "We need 20 pairs of hands this spring",
        highlight: "this spring",
        body: "The beds are dug, the seedlings are in and the season is about to start. Give us a morning a month and help grow food for the whole street.",
        button: { label: "Sign up to volunteer", href: LINK },
      }),
      benefits(k, {
        title: "Pick a role that suits you",
        items: [
          { title: "Growing team", body: "Weeding, watering and planting on Saturday mornings." },
          { title: "Kids' club helper", body: "Garden games with the after-school group, Wednesdays at 4pm." },
          { title: "Harvest driver", body: "Take spare vegetables to the food bank, once a month." },
        ],
      }),
      eventDetails(k, {
        title: "Volunteer days",
        when: { day: "Every Saturday", time: "10am to 1pm, from 7 March" },
        where: { place: "Greenway Garden", address: "Behind 40 Greenway Road, Lowfield LF5 1AA" },
        extra: "**What to bring:** clothes you don't mind getting muddy. We have gloves, tools and plenty of tea.",
        rsvp: { label: "Sign up to volunteer", href: LINK },
      }),
      stats(k, {
        tone: "surface",
        title: "What volunteers grew last year",
        items: [
          { value: "1.2t", label: "of vegetables" },
          { value: "64", label: "volunteers" },
          { value: "18", label: "families fed each week" },
        ],
      }),
      quote(k, {
        quote: "I came for the vegetables and stayed for the people. It's the best morning of my week.",
        name: "Dev Patel",
        role: "Volunteer since 2024",
      }),
      siteFooter(k, {
        org: "Greenway Community Garden",
        address: "Behind 40 Greenway Road, Lowfield LF5 1AA",
        note: "Questions? Reply to this email and Maya will get back to you.",
        social: SOCIAL,
      }),
    ],
  },
  {
    id: "thank-you-recap",
    title: "Thank you and recap",
    description: "Thank people, show what they made happen in numbers and photos, and say what comes next.",
    category: "fundraising",
    brand: "#2f6b4f",
    look: "bold",
    subject: "Thank you: the summer fair raised £4,210",
    previewText: "900 of you came to the green. Here is what you made happen, and what the money buys.",
    sections: (k) => [
      masthead(k, { org: MILLBROOK.org, line: "Summer fair" }),
      hero(k, {
        badge: "Thank you",
        title: "Together you raised £4,210",
        highlight: "£4,210",
        body: "Last Saturday 900 of you came to the green for the summer fair. Here is what you made happen.",
        button: { label: "See all the photos", href: LINK },
      }),
      stats(k, {
        items: [
          { value: "900", label: "people on the green" },
          { value: "46", label: "volunteers on the day" },
          { value: "31", label: "dogs in the dog show" },
        ],
      }),
      gallery(k, {
        title: "A few favourite moments",
        photos: [
          { src: `${KIT_ASSETS}/photo-1.png`, alt: "Bunting over the stalls on the green", caption: "The cake stall sold out by 2pm." },
          { src: `${KIT_ASSETS}/photo-2.png`, alt: "The sun over the green", caption: "Sunshine all day, for once." },
          { src: `${KIT_ASSETS}/photo-3.png`, alt: "The music tent", caption: "Live music until sunset." },
          { src: `${KIT_ASSETS}/photo-4.png`, alt: "Trees around the green", caption: "Tug of war: Elm Road won again." },
        ],
      }),
      quote(k, {
        quote: "Best fair in years. My kids haven't stopped talking about the dog show.",
        name: "Lucy Byrne",
        role: "Park Close",
      }),
      feature(k, {
        label: "What happens next",
        title: "Six new benches by September",
        body: "Every penny goes to six new benches around the green. We will share the designs next month, and you can vote on where they go.",
        link: { label: "Read the plan", href: LINK, style: "link" },
      }),
      signOff(k, {
        body: "A huge thank you to every volunteer, stallholder and baker. We couldn't do it without you.",
        signoff: "See you next year,",
        name: "Ruth Okafor",
        role: "Chair, Millbrook Residents' Association",
      }),
      siteFooter(k, { ...MILLBROOK, social: SOCIAL }),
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
