-- gmail-1: pause a Gmail campaign instead of failing it silently.
--
-- Purpose: when Gmail stops a send partway through a campaign, the campaign
-- now pauses with a reason its owner can see, instead of sitting in
-- "sending" forever with nothing explained. Adds three nullable columns.
--
--   campaigns.hold_reason            why a "sending" campaign is paused.
--                                    'reconnect': the Gmail account lost
--                                    access and must be reconnected, then
--                                    Resume pressed. 'quota': Gmail's own
--                                    sending limit was hit; the campaign
--                                    continues by itself at hold_until.
--                                    NULL = not paused.
--   campaigns.hold_until             for 'quota': when sending continues.
--   connected_mailboxes.paused_until Gmail refused a send for its sending
--                                    limit; no campaign sends through this
--                                    account before this time.
--
-- Safe on live data: yes. Every column is nullable with no default, so
-- ADD COLUMN is a catalog-only change. No rows are read or rewritten.
--
-- Locks and time: ACCESS EXCLUSIVE on each table for the ALTER, well under
-- a second. lock_timeout makes it fail fast instead of queueing behind a
-- long transaction; if it fails, run it again.
--
-- Idempotent: IF NOT EXISTS everywhere. Running it twice is harmless.
--
-- Apply order: after every file already in pending/. It depends on none of
-- them. Apply BEFORE deploying the code that reads these columns: that code
-- selects them, and a missing column fails every campaign read.
--
-- Roll back (only after reverting the code):
--   alter table campaigns drop column if exists hold_reason;
--   alter table campaigns drop column if exists hold_until;
--   alter table connected_mailboxes drop column if exists paused_until;

set lock_timeout = '5s';

alter table campaigns add column if not exists hold_reason text;
alter table campaigns add column if not exists hold_until timestamptz;
alter table connected_mailboxes add column if not exists paused_until timestamptz;

-- Check: three rows.
-- select table_name, column_name from information_schema.columns
--  where (table_name = 'campaigns' and column_name in ('hold_reason', 'hold_until'))
--     or (table_name = 'connected_mailboxes' and column_name = 'paused_until');
