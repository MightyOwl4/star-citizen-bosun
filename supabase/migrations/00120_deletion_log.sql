-- 066 T42 — the deletion log (COMMITMENT.md, "Your data", point 6).
--
-- Backups are kept for 45 days. A backup that has to be restored
-- brings back what was deleted after it was taken: an account, a
-- logbook, a share link somebody took down. So every such deletion
-- is written here IN THE SAME TRANSACTION as the deletion itself,
-- this table is copied out of the database every hour (the sync
-- box; docs/backup-runbook.md), and a restore replays the copy
-- before the service comes back (deletion_log_replay, below).
--
-- What a row holds: when, which kind, the account's number, and for
-- a share its slug. No handle, no address, nothing of what was
-- deleted. The account's number is a uuid that names nothing once
-- the account is gone — except inside a backup, which is the point.
--
-- Written by triggers, not by the functions that delete: a trigger
-- sees every path — delete_account(), the admin console, a statement
-- typed by the owner, a cascade.

create table deletion_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null check (kind in ('account', 'logbook', 'lens_share', 'ship_share')),
  -- the account's number. No foreign key: the account may be gone
  user_id uuid not null,
  -- a share's slug, for the two share kinds
  subject text check (char_length(subject) <= 64)
);
create index deletion_log_at on deletion_log (at);

-- No policy and no grant: no API role reads or writes it.
alter table deletion_log enable row level security;
revoke all on deletion_log from public, anon, authenticated;

-- A row older than this is of no use: every backup it could be
-- replayed on is destroyed by then (45 days), with two weeks to spare.
create function deletion_log_note(p_kind text, p_user uuid, p_subject text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user is null then
    return;
  end if;
  insert into deletion_log (kind, user_id, subject) values (p_kind, p_user, p_subject);
  delete from deletion_log where at < now() - interval '60 days';
end;
$$;
revoke all on function deletion_log_note (text, uuid, text) from public, anon, authenticated;

-- ---- an account ---------------------------------------------------
create function deletion_log_account()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform deletion_log_note('account', old.id);
  return null;
end;
$$;
revoke all on function deletion_log_account () from public, anon, authenticated;
create trigger deletion_log_account
  after delete on users
  for each row execute function deletion_log_account();

-- ---- a share link, taken down or gone with its lens or ship --------
create function deletion_log_share()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform deletion_log_note(tg_argv[0], old.user_id, old.slug);
  return null;
end;
$$;
revoke all on function deletion_log_share () from public, anon, authenticated;
create trigger deletion_log_lens_share
  after delete on lens_shares
  for each row execute function deletion_log_share('lens_share');
create trigger deletion_log_ship_share_gone
  after delete on fleet_share
  for each row execute function deletion_log_share('ship_share');
-- a ship's link is revoked in place (the row stays, emptied)
create trigger deletion_log_ship_share_revoked
  after update of revoked_at on fleet_share
  for each row
  when (old.revoked_at is null and new.revoked_at is not null)
  execute function deletion_log_share('ship_share');

-- ---- a logbook ----------------------------------------------------
-- The rows go by plain deletes (the 90-day prune uses the same), so
-- it is the door itself that writes the note.
create or replace function logbook_clear()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'sign in first';
  end if;
  delete from logbook_events where user_id = v_user;
  delete from logbook_state where user_id = v_user;
  delete from logbook_place_sightings where user_id = v_user;
  perform deletion_log_note('logbook', v_user);
end;
$$;
revoke all on function logbook_clear () from public, anon, authenticated;
grant execute on function logbook_clear () to authenticated;

-- ---- after a restore ----------------------------------------------
-- `p_rows` is the exported log (a JSON array of its rows); `p_since`
-- the moment the restored backup was taken. Rows older than that are
-- already in the backup's state and are skipped — replaying an older
-- "logbook" row would delete what the player logged afterwards.
-- Returns how many rows of each kind were carried out. The owner's to
-- call, with the owner's connection: no API role may.
create function deletion_log_replay(p_rows jsonb, p_since timestamptz)
returns table (kind text, replayed integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  n_account integer := 0;
  n_logbook integer := 0;
  n_lens integer := 0;
  n_ship integer := 0;
begin
  if p_since is null then
    raise exception 'say when the restored backup was taken';
  end if;
  for r in
    select x.kind, x.user_id, x.subject
      from jsonb_to_recordset(p_rows) as x (at timestamptz, kind text, user_id uuid, subject text)
     where x.at >= p_since
     order by x.at
  loop
    if r.kind = 'account' then
      -- the order of delete_account() (00117)
      delete from wishlist_entries where user_id = r.user_id;
      delete from users where id = r.user_id;
      delete from holding_changes where user_id = r.user_id;
      if to_regclass('auth.users') is not null then
        execute 'delete from auth.users where id = $1' using r.user_id;
      end if;
      n_account := n_account + 1;
    elsif r.kind = 'logbook' then
      delete from logbook_events where user_id = r.user_id;
      delete from logbook_state where user_id = r.user_id;
      delete from logbook_place_sightings where user_id = r.user_id;
      n_logbook := n_logbook + 1;
    elsif r.kind = 'lens_share' then
      delete from lens_shares where slug = r.subject and user_id = r.user_id;
      n_lens := n_lens + 1;
    elsif r.kind = 'ship_share' then
      update fleet_share set payload = null, revoked_at = now()
       where slug = r.subject and user_id = r.user_id and revoked_at is null;
      n_ship := n_ship + 1;
    else
      raise exception 'unknown kind in the deletion log: %', r.kind;
    end if;
  end loop;
  return query
    select * from (values ('account', n_account), ('logbook', n_logbook),
                          ('lens_share', n_lens), ('ship_share', n_ship)) as t (kind, replayed);
end;
$$;
revoke all on function deletion_log_replay (jsonb, timestamptz) from public, anon, authenticated;

-- ---- the hourly copy ----------------------------------------------
-- The sync box reads the log and nothing more of it (mirrors
-- supabase/roles/bosun_sync.sql).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'bosun_sync') then
    grant select on table deletion_log to bosun_sync;
  end if;
end $$;
