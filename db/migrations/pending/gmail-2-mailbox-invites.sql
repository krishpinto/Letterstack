-- gmail-2: "Connect your Gmail" invite links.
--
-- Purpose: an owner or admin can send a client a link. The client opens it,
-- approves Google's consent screen, and their Gmail account is attached to
-- the workspace. Only the mailbox's owner can approve that consent screen,
-- which is why this cannot be done for them. Adds one table and one column.
--
--   mailbox_invites                 one link. Only a SHA-256 hash of the
--                                   token is stored, never the token. A link
--                                   works once (used_at), until expires_at,
--                                   and not after revoked_at.
--     created_by                    the member who made the link. The
--                                   mailbox it connects belongs to them: only
--                                   they can send through it.
--     mailbox_id                    the mailbox it connected, once used.
--   connected_mailboxes.connected_via
--                                   'member' (connected by a signed-in
--                                   member) or 'invite' (by a client through
--                                   a link). Existing rows read 'member'.
--
-- Safe on live data: yes. CREATE TABLE touches nothing existing. The ADD
-- COLUMN has a constant default, which Postgres 11+ stores in the catalog
-- without rewriting the table.
--
-- Locks and time: ACCESS EXCLUSIVE on connected_mailboxes for the ALTER,
-- well under a second. lock_timeout makes it fail fast; if it fails, run it
-- again.
--
-- Idempotent: IF NOT EXISTS everywhere. Running it twice is harmless.
--
-- Apply order: after gmail-1-send-holds.sql. Apply BEFORE deploying the
-- code that reads these: that code selects connected_via on every mailbox
-- read, and a missing column fails every Gmail send.
--
-- Roll back (only after reverting the code):
--   drop table if exists mailbox_invites;
--   alter table connected_mailboxes drop column if exists connected_via;

set lock_timeout = '5s';

alter table connected_mailboxes
  add column if not exists connected_via text not null default 'member';

create table if not exists mailbox_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  created_by uuid not null references users(id) on delete cascade,
  token_hash text not null,
  label text,
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz,
  mailbox_id uuid references connected_mailboxes(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint mailbox_invites_token_hash_unq unique (token_hash)
);

create index if not exists mailbox_invites_organization_id_idx
  on mailbox_invites (organization_id);

-- Check: one row each.
-- select column_name from information_schema.columns
--  where table_name = 'connected_mailboxes' and column_name = 'connected_via';
-- select to_regclass('public.mailbox_invites');
