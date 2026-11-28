# Contributing

Thanks for taking a look. Bug reports, fixes and features are all welcome.
This page explains how a change gets from your fork into `main`.

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Who merges

LetterStack has one maintainer, [@krishpinto](https://github.com/krishpinto),
and only the maintainer merges. `main` is protected: every pull request
needs the maintainer's review and a passing `verify` check. Workflows on
pull requests from forks start after the maintainer approves them, so your
first run can wait a little.

## Before you start

- **Small fixes** (a typo, an obvious bug, a missing null check): open a
  pull request directly.
- **Anything larger** (a new feature, a change to the send pipeline, a
  schema change, a new dependency): open an issue first and describe what
  you want to do. That saves you from building something that cannot be
  merged.
- Issues labelled
  [`good first issue`](https://github.com/krishpinto/Letterstack/labels/good%20first%20issue)
  are a good place to start.
- If you want to work on an issue, say so in a comment so two people do not
  build the same thing.

## Workflow

1. Fork the repository and clone your fork.
2. Set up the app: [Getting started](README.md#getting-started). You need
   a free Neon database and nothing else for most work.
3. Create a branch from `main` with a short name that says what it is:
   `fix/unsubscribe-wrong-org`, `feat/csv-export`, `docs/self-hosting`.
4. Make one change. One pull request should do one thing: fix one bug or
   add one feature. Do not mix refactors, formatting or dependency bumps
   into a feature.
5. Run the checks (below).
6. Push the branch to your fork and open a pull request against `main`.

## Checks

Run these before you open the pull request:

```bash
npm run typecheck
npm run lint
npm test
```

CI runs the same three as the `verify` check, and it must pass before a
merge. Lint fails on errors; warnings are fine. Tests never reach a
database or the network, so they run without any keys.

If the typecheck runs out of memory, give Node more heap:
`NODE_OPTIONS=--max-old-space-size=6144 npm run typecheck`.

If you change behaviour, add or update a test next to the code
(`*.test.ts`). For UI changes, try the page in the browser in light and
dark mode.

## Writing the pull request

The pull request template asks for four things. Fill them in:

- **What changed.** A short summary of the change.
- **Why.** The problem it fixes, or a link to the issue (`Fixes #12`).
- **How you tested it.** The commands you ran and what you clicked
  through. "Typecheck and tests pass" alone is not enough for a behaviour
  change.
- **Screenshots** for any visible change: before and after.

Keep the pull request small enough to review in one sitting. If it needs a
database migration, say so at the top and list the SQL files (see
[docs/database.md](docs/database.md)).

## Commit messages

Look at `git log` for the style. In short:

- The subject line is an imperative sentence that says what the commit
  does, in plain words: `Show failed sign-ins on the login page instead of
  the 500 error page`, `Stop the onboarding form from creating a workspace
  twice`.
- Start with a capital letter. No trailing period. No `feat:` / `fix:`
  prefixes.
- When the reason is not obvious, add a body after a blank line that
  explains why, wrapped at about 72 characters.
- Prefer several small commits that each make sense on their own over one
  large one.

## Conventions

- **The compiler is the only path to HTML.** `compileEmailDocument()`
  produces every byte of preview and send markup. A pull request that adds
  a second HTML path will not be merged.
- **Email-safe output only.** Tables and inline styles. No flexbox, grid,
  absolute positioning or CSS variables in compiled output. See
  [docs/architecture.md](docs/architecture.md).
- **Module boundaries.** `lib/*` does not import from `app/` or
  `components/`.
- **Idempotency is not optional.** Any code that sends must skip recipients
  already marked sent for that campaign. QStash retries, and a retry must be
  safe.
- **Workspace isolation.** Every query on workspace data filters by
  `organization_id`. A missing filter is a security bug.
- **Do not edit `components/ui/*`.** Extend those components with
  `className` instead.
- **Schema changes are hand-written SQL.** Edit `db/schema.ts` and add a
  file to `db/migrations/pending/`. Never use `drizzle-kit push` on a shared
  database. See [docs/database.md](docs/database.md).
- **No secrets and no real personal data.** Use `example.com` addresses in
  code, tests and screenshots.

## Adding a block type

1. Add the type to `lib/email/document.ts` and the `EmailBlock` union.
2. Add a `createBlock` case.
3. Add a `renderBlock` case in `lib/email/compiler.ts`.
4. Add a `blockToText` case in the same file.
5. Render it on the canvas in the block preview component.
6. Add its inspector fields.

## Reporting bugs and asking for features

Use the [issue forms](https://github.com/krishpinto/Letterstack/issues/new/choose).
Do not put real subscriber addresses in an issue. For a delivery bug,
include the sender type (shared domain, own domain or Gmail) and roughly
how many recipients: delivery bugs are usually specific to one path.

Security problems do not go in issues. See [SECURITY.md](SECURITY.md).

## License

By contributing, you agree that your contributions are licensed under the
same license as the project. See [LICENSE](LICENSE).
