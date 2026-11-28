// Every table, column, index and constraint here matches the live database
// as introspected on a Neon branch of production (2026-11-11), including
// constraint names. Many tables were created by hand-written SQL with inline
// REFERENCES / UNIQUE clauses, so Postgres named those constraints itself
// (<table>_<column>_fkey, <table>_<column>_key). Where that happened the name
// is spelled out below (foreignKey({ name }) / .unique(name)) instead of
// letting drizzle derive its own: a name that differs from the database is a
// drop-and-recreate in every drizzle-kit diff. docs/database.md has the
// process for changing any of this.
import {
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { SavedSectionContent, StoredEmailDocument } from "@/lib/email/document";

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name"),
  // Null for OAuth-only accounts (Google sign-in, no password set).
  passwordHash: text("password_hash"),
  sendingSlug: text("sending_slug"),
  // Dead columns from the early-access waitlist, which is gone — signing up
  // now grants access outright and nothing reads any of these. Left in place
  // rather than dropped so the change needed no migration against the live
  // database; drop them in a dedicated one whenever that's convenient.
  accessStatus: text("access_status").notNull().default("pending"),
  // timestamptz and a real FK (to users, see below): that is what migration
  // 0006 created.
  accessDecidedAt: timestamp("access_decided_at", { withTimezone: true }),
  accessDecidedByUserId: uuid("access_decided_by_user_id"),
  waitlistAppliedEmailSentAt: timestamp("waitlist_applied_email_sent_at", {
    withTimezone: true,
  }),
  // Set when this person dismisses the "you've got Pro free for 2 months"
  // announcement. Per-user rather than per-org so a second teammate still
  // gets told, and so dismissing it never hides it from someone else.
  planNoticeSeenAt: timestamp("plan_notice_seen_at"),
  // When this person proved they own `email`: by the emailed verification
  // link, a password reset, or a Google sign-in. Null means unproven, which
  // blocks sending and admin access (see lib/auth-rules.ts). Accounts that
  // existed before verification shipped were backfilled to created_at.
  emailVerifiedAt: timestamp("email_verified_at"),
  // Compared against the copy inside every session JWT on each request.
  // Bumping it signs out every existing session for this account, which is
  // the only revocation stateless JWTs allow. Bumped on password reset,
  // password change, and a Google sign-in that claims an unverified account.
  sessionVersion: integer("session_version").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  foreignKey({
    name: "users_access_decided_by_user_id_fkey",
    columns: [table.accessDecidedByUserId],
    foreignColumns: [table.id],
  }).onDelete("set null"),
]);

export const passwordResets = pgTable("password_resets", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull(),
  // sha256 of the raw token — the raw value only ever exists in the email link.
  tokenHash: text("token_hash").notNull().unique("password_resets_token_hash_key"),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  foreignKey({
    name: "password_resets_user_id_fkey",
    columns: [table.userId],
    foreignColumns: [users.id],
  }).onDelete("cascade"),
]);

// Email verification tokens: the same shape as passwordResets, for the same
// reasons. Only the sha256 is stored; the raw token lives in the email link.
export const emailVerifications = pgTable(
  "email_verifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at").notNull(),
    usedAt: timestamp("used_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("email_verifications_user_id_idx").on(table.userId)],
);

// Fixed-window request counters shared by every serverless instance (see
// lib/rate-limit.ts). One row per limited key, e.g. "login:email:a@b.com".
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").notNull(),
});

export const organizations = pgTable("organizations", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull().default("business"),
  // Beta send cap tracking: total marketing emails (campaigns + automations)
  // ever sent from this org. Incremented atomically at the point of send —
  // see tryReserveSendQuota in db/organizations.ts. Transactional emails
  // (password resets, invites) don't count against this.
  emailsSentCount: integer("emails_sent_count").notNull().default(0),
  // Start of the window emailsSentCount counts within. Plans are monthly, so
  // the counter rolls over when the calendar month does — see
  // tryReserveSendQuota, which resets it in the same atomic statement that
  // reserves, so a rollover can't race a concurrent send.
  emailsSentPeriodStart: timestamp("emails_sent_period_start"),
  // Paid tier. Defaults to "free" for every existing org, so nothing about
  // current behaviour changes until a payment settles. Nothing is gated on
  // this yet — it drives the Pro badge, and it's the hook real entitlements
  // (higher caps, etc.) attach to once pricing is decided.
  plan: text("plan").notNull().default("free"), // free | pro
  // When the paid period runs out. Null = no paid period. Renewal is manual
  // today: each purchase pushes this forward.
  planExpiresAt: timestamp("plan_expires_at"),
  // How this org came to be on `plan`: 'trial' (granted free, never paid) or
  // 'paid' (a payment settled). Both read as "pro" for entitlements — the
  // distinction is what the UI says and whether running out is a lapsed
  // trial ("your trial ended") or a lapsed subscription ("renew"). A paid
  // purchase during a trial overwrites this, so paying converts cleanly.
  planSource: text("plan_source").notNull().default("none"), // none | trial | paid
  // Workspace sender defaults, applied when a new campaign is created and
  // the request didn't specify its own. Null means "no preference", which
  // falls back to the organization's own name — never to ours. Before these
  // existed the fallback was the literal string "LetterStack", so every
  // customer's first draft went out branded as us.
  defaultFromName: text("default_from_name"),
  // Where replies land by default. Optional, and deliberately not validated
  // against the sending domains: a reply-to is just an address people write
  // back to, so routing replies to a Gmail inbox while sending from a
  // verified domain is a normal thing to want.
  defaultReplyTo: text("default_reply_to"),
  // The workspace's own local part on the shared sending domain, lowercase:
  // "kripsy" sends as kripsy@letterstack.site. Null = not claimed, and the
  // workspace sends as the shared default (MAIL_FROM). Rules and reserved
  // names live in lib/send/shared-sender.ts.
  sharedLocalPart: text("shared_local_part"),
  // When the local part was last changed (null on the first claim), for the
  // cooldown between changes.
  sharedLocalPartChangedAt: timestamp("shared_local_part_changed_at", { withTimezone: true }),
  // Set when a campaign sent from the shared domain crosses the complaint
  // threshold (lib/notifications/campaign-notifications.ts). While set, the
  // workspace may not send from the shared domain at all, because its
  // complaints count against every workspace on it. Cleared by hand.
  sharedSenderPausedAt: timestamp("shared_sender_paused_at", { withTimezone: true }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("organizations_shared_local_part_key").on(table.sharedLocalPart),
]);

// Custom sending domains (e.g. "acme.org") registered as SES identities.
// verifiedAt is set once SES confirms DKIM + MAIL FROM; only verified domains
// may appear in a campaign's From address. Unique globally: one org owns a
// domain at a time.
// Who has already had a free Pro period.
//
// Without this, the free period is just "make another account" away: sign up,
// send for two months, abandon the workspace, repeat. One row per identity
// that can claim one — the owning user, their organisation's email domain,
// and any sending domain they verify — so a second claim under any of those
// is recognised as the same people coming back.
//
// A row is never deleted by the app. Clearing one by hand is the deliberate
// way to re-grant a free period to someone who deserves a second look.
export const trialGrants = pgTable(
  "trial_grants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** 'user' | 'email_domain' | 'sending_domain' */
    kind: text("kind").notNull(),
    /** The user id, or the lowercased domain. */
    value: text("value").notNull(),
    /** The organization that first claimed it. Kept for support questions. */
    organizationId: uuid("organization_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    // A unique INDEX rather than a constraint: that is what the script that
    // created this table made (CREATE UNIQUE INDEX). ON CONFLICT (kind, value)
    // works the same against either.
    uniqueIndex("trial_grants_kind_value_unq").on(t.kind, t.value),
    foreignKey({
      name: "trial_grants_organization_id_fkey",
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete("set null"),
  ],
);

export const sendingDomains = pgTable("sending_domains", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  domain: text("domain").notNull().unique("sending_domains_domain_key"),
  verifiedAt: timestamp("verified_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  foreignKey({
    name: "sending_domains_organization_id_fkey",
    columns: [table.organizationId],
    foreignColumns: [organizations.id],
  }).onDelete("cascade"),
]);

// A personal Gmail account connected via OAuth, used as an alternative
// sending channel for anyone without a verified domain — see
// context/gmail-sending-plan.md and the Gmail Sending plan for the full
// design. Owned by the connecting user, not the org: unlike a verified
// domain (org-wide), only that one person may send through their own
// mailbox — see the connector-only ownership rule enforced in
// lib/send/sender-identity.ts and the campaign create/edit routes.
export const connectedMailboxes = pgTable(
  "connected_mailboxes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    userId: uuid("user_id").notNull(),
    provider: text("provider").notNull().default("gmail"),
    email: text("email").notNull(),
    displayName: text("display_name"),
    // AES-256-GCM (lib/crypto/secret-box.ts). Only the refresh token is
    // encrypted at rest — it's the credential that matters; the cached
    // access token below is short-lived enough (~1hr) not to need it.
    refreshTokenCiphertext: text("refresh_token_ciphertext").notNull(),
    refreshTokenIv: text("refresh_token_iv").notNull(),
    refreshTokenTag: text("refresh_token_tag").notNull(),
    accessToken: text("access_token"),
    // timestamptz throughout this table: that is what migration 0007 created.
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    scope: text("scope").notNull(),
    // Flat v1 limit — see the Gmail Sending plan's "Deferred to v2" for the
    // gradual warm-up ramp this intentionally does not implement yet.
    dailyLimit: integer("daily_limit").notNull().default(450),
    sentToday: integer("sent_today").notNull().default(0),
    quotaResetAt: timestamp("quota_reset_at", { withTimezone: true }).notNull().defaultNow(),
    status: text("status").notNull().default("active"), // active | error | revoked
    lastError: text("last_error"),
    // Gmail refused a send for its own sending limit: nothing sends through
    // this account before this time. See lib/send/gmail-errors.ts.
    pausedUntil: timestamp("paused_until", { withTimezone: true }),
    // 'member': connected by a signed-in member. 'invite': by a client who
    // opened a mailbox_invites link. Either way userId is who may send.
    connectedVia: text("connected_via").notNull().default("member"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("connected_mailboxes_org_email_unq").on(t.organizationId, t.email),
    foreignKey({
      name: "connected_mailboxes_organization_id_fkey",
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "connected_mailboxes_user_id_fkey",
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
  ],
);

// A "Connect your Gmail" link for a client. Only the mailbox's owner can
// approve Google's consent screen, so a workspace member sends them this.
// Works once, until expiresAt, unless revoked. Only a hash of the token is
// kept. See lib/send/gmail-invite.ts and migration gmail-2.
export const mailboxInvites = pgTable(
  "mailbox_invites",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    // The member who made the link. The mailbox it connects is theirs to
    // send through, the same rule as a mailbox they connected themselves.
    createdBy: uuid("created_by").notNull(),
    tokenHash: text("token_hash").notNull(),
    label: text("label"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    mailboxId: uuid("mailbox_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("mailbox_invites_token_hash_unq").on(t.tokenHash),
    index("mailbox_invites_organization_id_idx").on(t.organizationId),
    foreignKey({
      name: "mailbox_invites_organization_id_fkey",
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "mailbox_invites_created_by_fkey",
      columns: [t.createdBy],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "mailbox_invites_mailbox_id_fkey",
      columns: [t.mailboxId],
      foreignColumns: [connectedMailboxes.id],
    }).onDelete("set null"),
  ],
);

// Razorpay order/payment lifecycle. One row per checkout attempt — created
// at "pay now" time (status "created"), updated to "paid"/"failed" only
// after the signature verifies server-side. No plan/pricing model exists
// yet, so this doesn't gate anything; it's purely a durable record that a
// payment happened, for the founder to reconcile manually until a real
// plan structure lands.
export const payments = pgTable("payments", {
  id: uuid("id").defaultRandom().primaryKey(),
  // Null once the workspace is deleted: payments are financial records and
  // are kept when the workspace goes (SET NULL, not CASCADE).
  organizationId: uuid("organization_id"),
  // Who paid. A payment is a financial record and outlives the account that
  // made it: deleting the user nulls this rather than deleting the row.
  userId: uuid("user_id"),
  razorpayOrderId: text("razorpay_order_id")
    .notNull()
    .unique("payments_razorpay_order_id_key"),
  razorpayPaymentId: text("razorpay_payment_id"),
  // Catalog key this order was for. Recorded at creation so settlement knows
  // what was bought without trusting anything the client says at that point.
  item: text("item").notNull().default("internal_test"),
  amount: integer("amount").notNull(), // paise
  currency: text("currency").notNull().default("INR"),
  receipt: text("receipt").notNull(),
  status: text("status").notNull().default("created"), // created | paid | failed | refunded
  createdAt: timestamp("created_at").defaultNow().notNull(),
  paidAt: timestamp("paid_at"),
  // Settlement steps, each recorded on its own so a retry finishes whatever a
  // failed pass left undone, and never repeats what it finished. See
  // lib/payments/settle.ts.
  //
  // Set once the plan grant for this payment has been applied (or ruled out,
  // for items that grant nothing). Written in the same statement that moves
  // the workspace's expiry, so the extension happens exactly once.
  planGrantedAt: timestamp("plan_granted_at"),
  // The tier this payment's days landed on, and how many. Usually the tier
  // bought; differs when a downgrade that slipped past checkout was converted
  // into time on the higher tier. A full refund takes back exactly these days.
  planGrantedPlan: text("plan_granted_plan"),
  planGrantedDays: integer("plan_granted_days"),
  // Running total refunded, in paise. A full refund also sets status
  // 'refunded'; a partial one is recorded here and changes nothing else.
  amountRefunded: integer("amount_refunded").notNull().default(0),
  refundedAt: timestamp("refunded_at"),
  // Set once a full refund has taken this payment's days back.
  planRevokedAt: timestamp("plan_revoked_at"),
}, (table) => [
  foreignKey({
    name: "payments_organization_id_fkey",
    columns: [table.organizationId],
    foreignColumns: [organizations.id],
  }).onDelete("set null"),
  foreignKey({
    name: "payments_user_id_fkey",
    columns: [table.userId],
    foreignColumns: [users.id],
  }).onDelete("set null"),
]);

// One row per invoice actually issued. The serial is stored in parts as well
// as formatted, so "next number this financial year" is a MAX() over an
// integer rather than parsing LS/2026-27/0001 back apart. See db/invoices.ts.
export const invoices = pgTable("invoices", {
  id: uuid("id").defaultRandom().primaryKey(),
  // Null once the workspace is deleted. Issued invoices are kept for the
  // books (SET NULL, not CASCADE).
  organizationId: uuid("organization_id"),
  // Unique in the database: settlement can run twice (browser callback racing
  // the webhook, plus webhook retries) and the second pass must find this row,
  // not mint a second invoice with a fresh serial.
  paymentId: uuid("payment_id").notNull(),
  financialYear: text("financial_year").notNull(),
  sequence: integer("sequence").notNull(),
  number: text("number").notNull(),
  amount: integer("amount").notNull(), // paise
  currency: text("currency").notNull().default("INR"),
  issuedAt: timestamp("issued_at").defaultNow().notNull(),
  // Null until the email actually goes out, so a failed send is visible rather
  // than indistinguishable from a delivered one.
  sentTo: text("sent_to"),
  sentAt: timestamp("sent_at"),
  sesMessageId: text("ses_message_id"),
  // Claimed by the settlement call that is sending the email right now, so
  // the browser callback and the webhook settling the same payment at once
  // don't both mail it. Released on failure; a stale claim (a crashed send)
  // expires and can be taken again. See claimInvoiceEmail.
  emailClaimedAt: timestamp("email_claimed_at"),
}, (table) => [
  uniqueIndex("invoices_payment_unq").on(table.paymentId),
  // Backstop for the allocate-then-insert race in db/invoices.ts.
  uniqueIndex("invoices_serial_unq").on(table.financialYear, table.sequence),
  index("invoices_organization_idx").on(table.organizationId),
  foreignKey({
    name: "invoices_organization_id_fkey",
    columns: [table.organizationId],
    foreignColumns: [organizations.id],
  }).onDelete("set null"),
  // Restrict: nothing deletes payments, and nothing should be able to take
  // an issued invoice with it.
  foreignKey({
    name: "invoices_payment_id_fkey",
    columns: [table.paymentId],
    foreignColumns: [payments.id],
  }).onDelete("restrict"),
]);

export const organizationMembers = pgTable(
  "organization_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("owner"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    unique("organization_members_org_user_unq").on(
      table.organizationId,
      table.userId,
    ),
    index("organization_members_user_id_idx").on(table.userId),
  ],
);

// Pending invites to join an organization. tokenHash is the sha256 of the
// raw token mailed to the invitee — same pattern as passwordResets, so a
// leaked table can't be replayed into a membership.
export const organizationInvites = pgTable("organization_invites", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  email: text("email").notNull(),
  role: text("role").notNull().default("member"),
  invitedByUserId: uuid("invited_by_user_id").notNull(),
  tokenHash: text("token_hash").notNull().unique("organization_invites_token_hash_key"),
  expiresAt: timestamp("expires_at").notNull(),
  acceptedAt: timestamp("accepted_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  index("organization_invites_org_email_idx").on(table.organizationId, table.email),
  foreignKey({
    name: "organization_invites_organization_id_fkey",
    columns: [table.organizationId],
    foreignColumns: [organizations.id],
  }).onDelete("cascade"),
  foreignKey({
    name: "organization_invites_invited_by_user_id_fkey",
    columns: [table.invitedByUserId],
    foreignColumns: [users.id],
  }).onDelete("cascade"),
]);

export const recipients = pgTable(
  "recipients",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    // Who added the contact. Restrict, not cascade: the contact belongs to
    // the workspace, and deleteUserAccount hands it to the owner first.
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    email: text("email").notNull(),
    name: text("name"),
    sentAt: timestamp("sent_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    unique("recipients_org_email_unq").on(table.organizationId, table.email),
    index("recipients_organization_id_idx").on(table.organizationId),
  ],
);

export const suppressedEmails = pgTable(
  "suppressed_emails",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    // Null once the workspace is deleted. The row is kept (SET NULL, not
    // CASCADE): the Terms promise suppression records survive termination.
    // Sends do not consult these orphaned rows; see docs/database.md.
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "set null",
    }),
    // Who added it. Nulled, never cascaded, when that account is deleted:
    // losing the row would make a bounced or complained address mailable.
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    email: text("email").notNull(),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    unique("suppressed_org_email_unq").on(table.organizationId, table.email),
    index("suppressed_emails_organization_id_idx").on(table.organizationId),
  ],
);

export const emailEvents = pgTable("email_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull(),
  type: text("type").notNull(),
  campaignId: uuid("campaign_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  // Every analytics read joins this table to campaigns on campaign_id and
  // groups by type (db/events.ts, db/dashboard.ts).
  index("email_events_campaign_id_type_idx").on(table.campaignId, table.type),
]);

export const campaigns = pgTable("campaigns", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  // Restrict: deleteUserAccount hands the campaign to the workspace owner.
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  name: text("name").notNull(),
  subject: text("subject").notNull(),
  fromName: text("from_name").notNull(),
  fromEmail: text("from_email").notNull(),
  document: jsonb("document").$type<StoredEmailDocument>(),
  htmlSnapshot: text("html_snapshot").notNull(),
  textSnapshot: text("text_snapshot").notNull(),
  // draft | scheduled | sending | sent | failed
  status: text("status").notNull().default("draft"),
  // Where replies land. Optional — most sends use the recipient's normal
  // reply-to-sender behavior; set this to route replies to a real inbox
  // (e.g. a Gmail address) even when the send itself goes out from a
  // verified domain.
  replyTo: text("reply_to"),
  // Which channel this campaign sends through, frozen at send time.
  // 'mailbox' points at connectedMailboxes — see that table for why Gmail
  // sends need their own channel (fixed From address, a daily cap, no
  // delivery telemetry) rather than reusing the SES path.
  senderType: text("sender_type").notNull().default("shared"), // shared | domain | mailbox
  mailboxId: uuid("mailbox_id"),
  // Set the first (and only) time a deliverability alert goes out for this
  // campaign. The alert fires from the SES webhook, which sees one bounce at
  // a time — without a stamp it would mail on every bounce past the
  // threshold instead of once. See lib/notifications/deliverability.ts.
  // timestamptz: that is what migration 0009 created.
  deliverabilityAlertSentAt: timestamp("deliverability_alert_sent_at", {
    withTimezone: true,
  }),
  // When the current dispatch round started: the first send, or the latest
  // Resume. Its value keys the round's QStash deduplication ids, and its age
  // is what stops Resume from queueing the same rows twice in a minute. See
  // claimDispatchRound in db/campaigns.ts.
  lastDispatchedAt: timestamp("last_dispatched_at"),
  // Why the campaign ended in status "failed", in words for its owner: over
  // quota or no recipients when the schedule fired, an unusable sender,
  // every recipient failed. Cleared when it is claimed for sending again.
  failureReason: text("failure_reason"),
  // Why a "sending" campaign is paused, or null. 'reconnect': its Gmail
  // account lost access; the owner reconnects it, then presses Resume.
  // 'quota': Gmail's sending limit was hit; it continues by itself at
  // holdUntil. See lib/send/gmail-campaign.ts.
  holdReason: text("hold_reason"),
  holdUntil: timestamp("hold_until", { withTimezone: true }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  scheduledAt: timestamp("scheduled_at"),
  sentAt: timestamp("sent_at"),
}, (table) => [
  index("campaigns_organization_id_idx").on(table.organizationId),
  foreignKey({
    name: "campaigns_mailbox_id_fkey",
    columns: [table.mailboxId],
    foreignColumns: [connectedMailboxes.id],
  }).onDelete("set null"),
]);

export const campaignRecipients = pgTable("campaign_recipients", {
  id: uuid("id").defaultRandom().primaryKey(),
  campaignId: uuid("campaign_id")
    .notNull()
    .references(() => campaigns.id, { onDelete: "cascade" }),
  recipientId: uuid("recipient_id")
    .references(() => recipients.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  name: text("name"),
  // pending → sending → sent | failed. "sending" means a worker has claimed
  // the row and may be talking to the provider right now; see
  // claimCampaignRecipient in db/campaign-recipients.ts.
  status: text("status").notNull().default("pending"),
  sentAt: timestamp("sent_at"),
  error: text("error"),
  // When a worker claimed the row (status "sending"). A claim older than
  // CLAIM_TIMEOUT_MS belongs to a worker that died mid-send.
  claimedAt: timestamp("claimed_at"),
}, (table) => [
  unique("campaign_recipients_campaign_email_unq").on(table.campaignId, table.email),
  index("campaign_recipients_campaign_id_idx").on(table.campaignId),
  // Bounce, complaint and unsubscribe handling look rows up by email alone
  // (db/campaign-recipients.ts); the unique above has email second.
  index("campaign_recipients_email_idx").on(table.email),
  // Deleting a contact cascades here.
  index("campaign_recipients_recipient_id_idx").on(table.recipientId),
]);

export const categories = pgTable("categories", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const recipientCategories = pgTable(
  "recipient_categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    recipientId: uuid("recipient_id")
      .notNull()
      .references(() => recipients.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    unique("recipient_categories_unq").on(table.recipientId, table.categoryId),
  ],
);

export const automations = pgTable("automations", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  userId: uuid("user_id").notNull(),
  name: text("name").notNull(),
  // "enabled" automations run on trigger events; "disabled" ones are drafts.
  status: text("status").notNull().default("disabled"),
  // AutomationFlow (lib/automations/flow.ts): a node tree, not raw ReactFlow
  // state — the canvas derives its layout from this.
  flow: jsonb("flow").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  foreignKey({
    name: "automations_organization_id_fkey",
    columns: [table.organizationId],
    foreignColumns: [organizations.id],
  }).onDelete("cascade"),
  // Restrict: deleteUserAccount hands the automation to the workspace owner.
  foreignKey({
    name: "automations_user_id_fkey",
    columns: [table.userId],
    foreignColumns: [users.id],
  }).onDelete("restrict"),
]);

// One row per (automation run, step) that has a side effect we must not
// repeat: a send_email, or the QStash publish behind a delay. QStash delivers
// at least once and replays a whole message from its first node when the
// worker fails, so without this a throw after a send step re-sent the email
// (and spent quota again). The worker claims the step with an
// insert-if-absent before acting; a replay finds the row and skips. runId is
// minted when the trigger fires and carried through every delay, so one
// contact's pass through one flow is one run. nodeId holds a step key from
// lib/automations/steps.ts, not always a bare node id.
export const automationStepRuns = pgTable(
  "automation_step_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    automationId: uuid("automation_id")
      .notNull()
      .references(() => automations.id, { onDelete: "cascade" }),
    runId: text("run_id").notNull(),
    nodeId: text("node_id").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    unique("automation_step_runs_run_node_unq").on(table.runId, table.nodeId),
    // For the ON DELETE CASCADE when an automation is deleted.
    index("automation_step_runs_automation_id_idx").on(table.automationId),
  ],
);

export const emailTemplates = pgTable("email_templates", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  subject: text("subject").default(""),
  fromName: text("from_name").default(""),
  fromEmail: text("from_email").default(""),
  document: jsonb("document").$type<StoredEmailDocument>(),
  // Unguessable token backing the public share link (/templates/shared/<token>).
  // Null = not shared.
  shareToken: text("share_token").unique("email_templates_share_token_key"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Sections saved for reuse, per workspace (db/migrations/pending/
// sections-1-saved-sections.sql). Inserting one into an email copies it with
// fresh ids; editing the saved one later never changes emails already made.
// No user column, the same as email_templates.
export const savedSections = pgTable(
  "saved_sections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    name: text("name").notNull(),
    content: jsonb("content").$type<SavedSectionContent>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("saved_sections_organization_id_idx").on(t.organizationId),
    foreignKey({
      name: "saved_sections_organization_id_fkey",
      columns: [t.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete("cascade"),
  ],
);

// Embeddable newsletter signup forms. Each form is a public subscribe widget an
// org drops onto their own site (hosted page at /s/<publicKey>, or the injected
// script at /embed/<publicKey>). publicKey is the unguessable, revocable id that
// appears in those URLs — regenerating it kills every old embed at once.
//
// Signups are single opt-in: a valid submission is added to `recipients`
// immediately (no confirmation email). subscriberCount is a running tally of new
// subscribers, for the dashboard — attribution beyond that isn't tracked.
export const signupForms = pgTable("signup_forms", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  userId: uuid("user_id").notNull(),
  // Unguessable id in the embed/hosted URLs. Unique globally.
  publicKey: text("public_key").notNull().unique("signup_forms_public_key_key"),
  // Internal label shown only in the dashboard ("Website footer form").
  name: text("name").notNull(),
  headline: text("headline").notNull().default("Subscribe to our newsletter"),
  description: text("description")
    .notNull()
    .default("Get our latest updates straight to your inbox."),
  buttonLabel: text("button_label").notNull().default("Subscribe"),
  // The database default is still the double-opt-in wording the creating
  // script used. Nothing relies on it: db/signup-forms.ts always writes this
  // column. Declared as it is so drizzle-kit sees no difference.
  successMessage: text("success_message")
    .notNull()
    .default("Almost there — check your inbox to confirm your subscription."),
  // Hex accent for the button/link on the rendered widget.
  accentColor: text("accent_color").notNull().default("#4f46e5"),
  // Whether the widget asks for a name alongside the email.
  collectName: boolean("collect_name").notNull().default(false),
  // How the form appears on the host site. static: inline in the page.
  // popup: modal overlay. animated: slides in with motion.
  formType: text("form_type").notNull().default("static"),
  // Widget presentation. layout: card | minimal | inline. theme: light | dark.
  // cornerStyle: sharp | rounded | pill. Resolved to concrete styles at render.
  layout: text("layout").notNull().default("card"),
  theme: text("theme").notNull().default("light"),
  cornerStyle: text("corner_style").notNull().default("rounded"),
  // Running count of confirmed subscribers who came through this form.
  subscriberCount: integer("subscriber_count").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  foreignKey({
    name: "signup_forms_organization_id_fkey",
    columns: [table.organizationId],
    foreignColumns: [organizations.id],
  }).onDelete("cascade"),
  // Restrict: deleteUserAccount hands the form to the workspace owner, so a
  // live embed on a customer's site keeps working.
  foreignKey({
    name: "signup_forms_user_id_fkey",
    columns: [table.userId],
    foreignColumns: [users.id],
  }).onDelete("restrict"),
]);

// Append-only ledger of every model call the agent makes. This is both the
// billing record and the rate limiter: the daily, per-user and per-minute
// quota gates are all COUNT queries over this table. That's deliberate — at
// ~20 requests/minute Postgres is comfortably fast enough, and it avoids a
// second piece of infrastructure that can be down independently of the app.
// Failed calls are recorded too, because a failed call still consumed a
// request against the provider's daily ceiling.
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    userId: uuid("user_id").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    totalTokens: integer("total_tokens").notNull().default(0),
    // No FK: campaigns can be deleted while their usage history stays valid.
    campaignId: uuid("campaign_id"),
    ok: boolean("ok").notNull().default(true),
    error: text("error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("ai_usage_created_at_idx").on(table.createdAt),
    index("ai_usage_user_created_at_idx").on(table.userId, table.createdAt),
    foreignKey({
      name: "ai_usage_organization_id_fkey",
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "ai_usage_user_id_fkey",
      columns: [table.userId],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
  ],
);

export const aiBudgets = pgTable("ai_budgets", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().unique("ai_budgets_user_id_key"),
  monthlyTokenLimit: integer("monthly_token_limit").notNull().default(200_000),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  foreignKey({
    name: "ai_budgets_user_id_fkey",
    columns: [table.userId],
    foreignColumns: [users.id],
  }).onDelete("cascade"),
]);

// API keys let a customer's own server talk to LetterStack: sync contacts
// from their CRM, read campaign results. Deliberately NOT the same auth as
// the dashboard — see lib/api/with-api-key.ts for why the public tree is
// kept separate from the session-authed internal routes.
//
// The key belongs to the ORGANIZATION, not to the person who made it.
// Scoping it to a user would leave a working key behind when that user is
// removed from the workspace, which is a backdoor nothing in the UI shows.
// createdByUserId is the audit trail, and the author of any row the key
// writes — it is not the thing being authenticated.
export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    createdByUserId: uuid("created_by_user_id").notNull(),
    /** What it's for ("Zapier", "billing cron"), so it can be revoked knowingly. */
    name: text("name").notNull(),
    /**
     * Unsalted sha256 of the raw key. Unsalted is correct here and wrong for
     * a password: the key is 32 bytes of CSPRNG output, so there is no
     * dictionary to slow down, and a deterministic digest is what makes
     * authentication a single indexed lookup instead of a bcrypt compare
     * against every row in the table.
     */
    keyHash: text("key_hash").notNull().unique("api_keys_key_hash_key"),
    /** Display only — enough to recognise a key, useless for calling the API. */
    prefix: text("prefix").notNull(),
    lastFour: text("last_four").notNull(),
    /** See API_SCOPES in lib/api/scopes.ts. jsonb because it's read, never queried. */
    scopes: jsonb("scopes").$type<string[]>().notNull(),
    /**
     * Written best-effort on each authenticated call. The point is answering
     * "is anything still using this key" six months later, which is the
     * question people actually ask before revoking one.
     */
    // timestamptz throughout this table: that is what migration 0008 created.
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    /** Revocation is a tombstone, not a delete, so the audit trail survives. */
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("api_keys_organization_idx").on(table.organizationId),
    foreignKey({
      name: "api_keys_organization_id_fkey",
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete("cascade"),
    // Restrict: deleteUserAccount hands the key to the workspace owner, so a
    // member deleting their account can't break the workspace's
    // integrations (the key belongs to the org, as above).
    foreignKey({
      name: "api_keys_created_by_user_id_fkey",
      columns: [table.createdByUserId],
      foreignColumns: [users.id],
    }).onDelete("restrict"),
  ],
);

// The monthly API allowance, counted per workspace rather than per key, so
// minting a second key buys no extra headroom. One row per org per calendar
// month; `period` is "YYYY-MM" in UTC.
export const apiKeyUsage = pgTable(
  "api_key_usage",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    period: text("period").notNull(),
    requests: integer("requests").notNull().default(0),
  },
  (table) => [
    unique("api_key_usage_org_period_unq").on(table.organizationId, table.period),
    foreignKey({
      name: "api_key_usage_organization_id_fkey",
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete("cascade"),
  ],
);

/**
 * Which notification emails a member wants, per workspace.
 *
 * Per (organization, user) rather than per user: the same person can want a
 * report for every send out of the workspace they run and total silence from
 * one they were invited into as a reviewer.
 *
 * A missing row means "the defaults" (NOTIFICATION_DEFAULTS in
 * lib/notifications/preferences.ts), not "everything off". That is what keeps
 * this table free of a backfill — every existing member and every future
 * invite already behaves correctly with no row at all, and a row only appears
 * the first time someone changes something.
 */
export const notificationPreferences = pgTable(
  "notification_preferences",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    userId: uuid("user_id").notNull(),
    /** A summary email when one of this workspace's campaigns finishes sending. */
    campaignFinished: boolean("campaign_finished").notNull().default(true),
    /**
     * A warning when a campaign's bounce or complaint rate crosses the level
     * that puts the shared SES account at risk. Defaults on, and the UI says
     * plainly why turning it off is a bad idea: SES suspends sending above
     * 10% bounces or 0.5% complaints, and a suspension is account-wide.
     */
    deliverabilityAlerts: boolean("deliverability_alerts").notNull().default(true),
    // timestamptz: that is what migration 0009 created.
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    // 0009 created this constraint without a name; this is the one Postgres
    // gave it.
    unique("notification_preferences_organization_id_user_id_key").on(
      table.organizationId,
      table.userId,
    ),
    index("notification_preferences_user_idx").on(table.userId),
    foreignKey({
      name: "notification_preferences_organization_id_fkey",
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "notification_preferences_user_id_fkey",
      columns: [table.userId],
      foreignColumns: [users.id],
    }).onDelete("cascade"),
  ],
);

// Left over from the early-access waitlist. Nothing in the app reads or
// writes it and it is empty (0 rows on 2026-11-11); it was created outside
// this repository. Declared only so drizzle-kit does not offer to drop it.
// Drop it with a dedicated migration, then delete this.
export const waitlistSignups = pgTable("waitlist_signups", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique("waitlist_signups_email_key"),
  name: text("name"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
