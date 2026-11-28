-- shared-sender-1: a workspace's own address on the shared sending domain.
--
-- Purpose: workspaces without a domain of their own can claim a local part on
-- letterstack.site ("kripsy" -> kripsy@letterstack.site) instead of all
-- sending as newsletter@letterstack.site. Adds three nullable columns to
-- organizations and one unique index.
--
--   shared_local_part            the claimed local part, lowercase. NULL = not
--                                claimed (the workspace keeps sending as the
--                                shared default).
--   shared_local_part_changed_at when it was last changed, for the 7-day
--                                cooldown. NULL on the first claim.
--   shared_sender_paused_at      set automatically when a campaign from the
--                                shared domain crosses the complaint threshold.
--                                While set, the workspace cannot send from the
--                                shared domain. Cleared by hand (see below).
--
-- Safe on live data: yes. Every column is nullable with no default, so
-- ADD COLUMN is a catalog-only change. The index is built over a column that
-- is NULL in every row, on a table with one row per workspace.
--
-- Locks and time: ACCESS EXCLUSIVE on organizations for the ALTERs and SHARE
-- for CREATE INDEX, each well under a second. lock_timeout makes it fail fast
-- instead of queueing behind a long transaction; if it fails, run it again.
--
-- Idempotent: IF NOT EXISTS everywhere. Running it twice is harmless.
--
-- Apply order: after every file already in pending/. It depends on none of
-- them. Apply BEFORE deploying the code that reads these columns: that code
-- selects them, and a missing column fails every campaign send.
--
-- Rollback (only after reverting the code):
--   drop index if exists organizations_shared_local_part_key;
--   alter table organizations drop column if exists shared_sender_paused_at;
--   alter table organizations drop column if exists shared_local_part_changed_at;
--   alter table organizations drop column if exists shared_local_part;
--
-- Unpause a workspace after reviewing it:
--   update organizations set shared_sender_paused_at = null where id = '<id>';
--
-- Checks after applying:
--   select column_name from information_schema.columns
--    where table_name = 'organizations' and column_name like 'shared_%';
--   -- expect 3 rows
--   select indexname from pg_indexes
--    where indexname = 'organizations_shared_local_part_key';
--   -- expect 1 row

set lock_timeout = '5s';

alter table organizations add column if not exists shared_local_part text;
alter table organizations add column if not exists shared_local_part_changed_at timestamptz;
alter table organizations add column if not exists shared_sender_paused_at timestamptz;

-- One workspace per address. NULLs do not conflict, so every workspace that
-- has not claimed one is fine.
create unique index if not exists organizations_shared_local_part_key
  on organizations (shared_local_part);
