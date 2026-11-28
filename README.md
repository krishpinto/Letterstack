<div align="center">

# LetterStack

**Email campaign platform for organisations that send recurring newsletters.**
Block-based editor, email-safe HTML, delivery through Amazon SES from your own domain.

[Website](https://letterstack.site) · [Architecture](docs/architecture.md) · [Contributing](CONTRIBUTING.md) · [Report a bug](https://github.com/krishpinto/Letterstack/issues/new?template=bug_report.yml) · [Request a feature](https://github.com/krishpinto/Letterstack/issues/new?template=feature_request.yml)

[![License](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![Checks](https://github.com/krishpinto/Letterstack/actions/workflows/checks.yml/badge.svg)](https://github.com/krishpinto/Letterstack/actions/workflows/checks.yml)
[![Next.js](https://img.shields.io/badge/Next.js-16-black.svg)](https://nextjs.org)

</div>

![LetterStack dashboard](public/product/app-dashboard.webp)

## About

Most newsletter tools either lock your content into their editor or charge per
subscriber for delivery you could buy at cost. LetterStack does neither. You
design a campaign on a block canvas, it compiles to responsive table-based HTML
that survives Outlook and stays under Gmail's clipping threshold, and it sends
through your own Amazon SES account from your own verified domain.

Campaigns are stored as JSON, exported as HTML, and sent from infrastructure you
control. There is nothing to migrate off.

## Features

- **Block canvas editor** — 14 block types, live preview, undo/redo, autosave
- **Email-safe output** — tables and inline styles, no clipping at Gmail's 102KB limit
- **Send from your own domain** — SES domain identities with DKIM, or a shared subdomain
- **Gmail as a sender** — connect a mailbox via OAuth for small sends
- **Batched delivery** — QStash fan-out with idempotent workers, retry-safe
- **Deliverability built in** — automatic suppression on bounce and complaint
- **Analytics** — delivery, bounce, complaint, open and click via SES event notifications
- **Contact import** — CSV and XLSX with fuzzy header mapping, validation and dedupe
- **Signup forms** — embeddable inline, popup and slide-in forms
- **Automations** — triggered sequences on a flow canvas
- **Multi-workspace** — organisations, members, invites and per-plan limits

## Built with

- [Next.js 16](https://nextjs.org) (App Router) with React 19 and TypeScript
- [NextAuth v5 (Auth.js)](https://authjs.dev): email and password, and Google OAuth
- [Drizzle ORM](https://orm.drizzle.team) on [Neon](https://neon.tech) Postgres
- [Amazon SES v2](https://aws.amazon.com/ses/): delivery and event notifications
- [Upstash QStash](https://upstash.com/docs/qstash): queueing and scheduled sends
- [UploadThing](https://uploadthing.com): image uploads
- [Tailwind CSS](https://tailwindcss.com) and [shadcn/ui](https://ui.shadcn.com): interface
- [Vitest](https://vitest.dev): unit tests

## Architecture

![Send pipeline](docs/architecture.png)

A send goes: editor → `EmailDocument` (JSON) → compiler → frozen HTML snapshot →
QStash fan-out in batches of 50 → workers → one SES call per recipient. Delivery
events return through an SES configuration set to SNS, and from there to a
webhook that writes them to Postgres and suppresses bad addresses.

See [docs/architecture.md](docs/architecture.md) for why it works this way —
idempotency, snapshot freezing, quota reservation, suppression and DMARC
alignment.

## Getting started

### Prerequisites

- Node.js 22 (the version CI uses) and npm
- A [Neon](https://neon.tech) Postgres database. The free tier is enough.
  Make a new project, or a branch of an existing one, for development only.

The app talks to Postgres through Neon's HTTP driver (`db/client.ts`), so a
plain local Postgres does not work without a Neon HTTP proxy in front of it.
A free Neon project is the quickest way to start.

You do not need AWS, Google, QStash or UploadThing accounts to run the app.
See [What works without keys](#what-works-without-keys).

### 1. Install

```bash
git clone https://github.com/krishpinto/Letterstack.git
cd Letterstack
npm ci
cp .env.example .env.local
```

### 2. Configure

Open `.env.local` and set the two required values:

- `DATABASE_URL`: your Neon connection string (Neon console → your
  project → **Connect**).
- `AUTH_SECRET`: a random string. Generate one with
  `openssl rand -base64 32`, or with Node:

  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
  ```

  Do not leave it empty. With `AUTH_SECRET=` and no value, every
  signed-in page fails with `MissingSecret`.

Each variable in [`.env.example`](.env.example) has a comment that says
what it does and whether it is required.

The other values are empty or harmless `example.com` placeholders. Add the
keys for a feature when you work on it. To open `/admin`, put the address
you sign up with in `ADMIN_EMAILS`.

### 3. Create the database schema

On a new, empty database, create the tables from `db/schema.ts`:

```bash
ALLOW_DB_PUSH=1 PRODUCTION_DATABASE_HOST=none.invalid npm run db:push
```

`db:push` is guarded so it cannot touch a production database by accident.
It needs `ALLOW_DB_PUSH=1`, and it refuses when `DATABASE_URL` points at
`PRODUCTION_DATABASE_HOST`. You have no production database, so any host
that is not yours works. Read the plan it prints before you confirm.

On Windows PowerShell, set the variables first:

```powershell
$env:ALLOW_DB_PUSH="1"; $env:PRODUCTION_DATABASE_HOST="none.invalid"; npm run db:push
```

Schema changes to an existing database are hand-written SQL, not
`db:push`. See [docs/database.md](docs/database.md).

### 4. Run

```bash
npm run dev
```

Open `http://localhost:3000` and sign up with an email and password.

Optional: fill the database with a fictional demo workspace (contacts,
sent campaigns with analytics, templates and forms). The first command
prints the host it would write to and stops. Run it again with that host
to confirm. It prints the demo login when it finishes.

```bash
npx tsx scripts/seed-demo-workspace.ts
npx tsx scripts/seed-demo-workspace.ts --confirm-host=<host it printed>
```

### What works without keys

With only `DATABASE_URL` and `AUTH_SECRET` set, you can sign up, create workspaces, use the
editor and templates, import contacts, manage folders, build signup forms
and automations, and open every dashboard page.

| Feature | Needs |
| --- | --- |
| Sending campaigns, test sends | SES keys (`AWS_*`, `MAIL_FROM`) and QStash (`npm run qstash:dev`, then `QSTASH_*`) |
| Verification, password-reset and invite emails | SES keys and `MAIL_FROM` |
| Delivery, bounce, open and click analytics | An SES configuration set that publishes to SNS, subscribed to `/api/webhooks/ses` |
| "Sign in with Google" | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Sending through a connected Gmail account | `GOOGLE_GMAIL_CLIENT_ID`, `GOOGLE_GMAIL_CLIENT_SECRET`, `MAILBOX_ENCRYPTION_KEY` |
| Image uploads in the editor | `UPLOADTHING_TOKEN` (pasting an image URL works without it) |
| Paid plans | `RAZORPAY_*` |
| Admin console (`/admin`) | Your address in `ADMIN_EMAILS` |
| Public contact form | `CONTACT_INBOX` and SES |

When a key is missing, the action that needs it fails with an error, and
the rest of the app keeps working. A new account stays unverified until it
clicks the emailed link, and unverified accounts cannot send. Without SES
no verification email goes out, which only matters once you work on
sending.

The Google button shows on the login and signup pages even without Google
keys, and clicking it fails. To hide it locally, set `GOOGLE_AUTH_ENABLED`
to `false` in `lib/auth.ts`, `app/(auth)/login/page.tsx` and
`app/(auth)/signup/page.tsx`. Do not commit that change.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm run typecheck` | `tsc --noEmit` over the whole project |
| `npm run lint` | ESLint. Fails on errors; warnings are fine |
| `npm test` | Vitest unit tests. They never reach a database or the network |
| `npm run qstash:dev` | Local QStash server for sending, in a second terminal |
| `npm run db:generate` | Draft SQL for a `db/schema.ts` change (never applied as is) |
| `npm run db:push` | Create the schema on a new, empty database. Refuses production; see [docs/database.md](docs/database.md) |
| `npm run db:studio` | Open Drizzle Studio |

CI runs `typecheck`, `lint` and `test` on every pull request, as the
`verify` check.

### Project structure

```text
app/            Next.js routes: pages, layouts and API route handlers
  (auth)/       Login, signup, onboarding, password reset
  (hero)/       Public marketing pages
  dashboard/    The signed-in app
  editor/       The email editor
  api/          Route handlers, including send workers and webhooks
components/     React components (components/ui is shadcn/ui: do not edit)
lib/            Logic with no UI: email compiler, send pipeline, auth, plans
db/             Drizzle schema, queries and hand-written SQL migrations
hooks/          React hooks
public/         Static files, product screenshots, template assets
scripts/        One-off maintenance scripts and the demo seed
docs/           Architecture, database and infrastructure notes
context/        Longer design notes on individual subsystems
```

Start with [docs/architecture.md](docs/architecture.md) for how a send
works from end to end.

## Deployment

LetterStack is deployed on [Vercel](https://vercel.com) with Neon and Upstash.
Any host that runs Next.js with Node serverless functions works. Point
`APP_URL` at your deployment so QStash can reach the worker routes, and add your
webhook endpoint as an HTTPS subscriber to the SNS topic behind your SES
configuration set. Set `SES_EVENTS_TOPIC_ARN` to that topic's ARN before you
subscribe: the webhook verifies every SNS signature, and only confirms
subscriptions to allow-listed topics. Leave raw message delivery off on the
subscription, because raw messages carry no signature and are rejected.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md)
before you open one, and the [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

Please do not open public issues for security problems. See
[SECURITY.md](SECURITY.md) for how to report them.

## License

[AGPL-3.0](LICENSE). You can use, modify and self-host LetterStack. If you
run a modified version as a service that other people use over a network,
you must offer them the source code of your version under the same license.

Versions published before the switch to AGPL-3.0 stay available under
Apache 2.0. "LetterStack" and its logo are trademarks and are not granted
by the license. See [NOTICE](NOTICE).

If you would rather not run SES, DKIM and a queue yourself,
[letterstack.site](https://letterstack.site) is the hosted version.
