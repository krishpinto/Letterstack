-- 0011 (was pending/sections-1): saved sections. Applied to production 2026-11-29.
--
-- Purpose: a workspace can save a section of an email (a hero, a footer, a
-- notice) and insert a copy of it into any other email from the editor's
-- "Add section" picker. Adds one table; nothing existing changes.
--
--   saved_sections            one saved section, per workspace.
--     organization_id         the workspace. Deleting the workspace deletes
--                             its saved sections (on delete cascade). No
--                             user column, the same as email_templates, so
--                             deleting a member's account needs no handover.
--     name                    shown in the picker. 1-80 characters (checked
--                             by the app).
--     content                 { "version": 2, "section": EmailSection },
--                             sanitized by the app before it is written.
--                             Versioned so the shape can change later.
--
-- Safe on live data: yes. CREATE TABLE and CREATE INDEX on a new, empty
-- table. No ALTER, DROP or UPDATE on any existing table.
--
-- Locks and time: the foreign key takes a SHARE ROW EXCLUSIVE lock on
-- organizations while the table is created, which blocks writes to
-- organizations for well under a second. lock_timeout makes it fail fast;
-- if it fails, run it again.
--
-- Idempotent: IF NOT EXISTS everywhere. Running it twice is harmless.
--
-- Apply order: any time before deploying the code that reads it (the
-- /api/sections routes and the picker's Saved tab). It does not depend on
-- any other pending file.
--
-- Check after applying:
--   select count(*) from saved_sections;               -- 0
--   \d saved_sections                                   -- the columns above
--
-- Roll back (only after reverting the code):
--   drop table if exists saved_sections;

set lock_timeout = '5s';

create table if not exists saved_sections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  name text not null,
  content jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint saved_sections_organization_id_fkey
    foreign key (organization_id) references organizations(id) on delete cascade
);

create index if not exists saved_sections_organization_id_idx
  on saved_sections (organization_id);
