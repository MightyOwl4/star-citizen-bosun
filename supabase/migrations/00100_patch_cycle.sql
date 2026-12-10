-- 00100: patch watch (052) — the patch cycle feed, and pu_versions
-- learns who declared a release.
--
-- patch_cycle is CIG's public calendar as their Patch Notes forum
-- shows it: one row per version in flight (PTU waves, release
-- candidates) or just released, written by the patch watch on the
-- box. The web reads it for one quiet line ("5.0 is in PTU for all
-- waves · RC1 since Tuesday") and for CIG's own persistence statement
-- on release day. Nothing here is user data.
--
-- pu_versions stays the one source of "what is live" and stays
-- append-only. It now has two writers that may spell a patch
-- differently — the forum says "5.0", the launcher and UEX "5.0.0" —
-- so the table itself refuses a second spelling of a patch it holds:
-- two rows for one patch would read as a version bump and fire the
-- patch prompt twice.

alter table pu_versions
  add column source text not null default 'uex'
    check (source in ('uex', 'spectrum', 'seed'));

comment on column pu_versions.source is
  'who first saw it live: uex (the version poll), spectrum (the patch watch, 052), seed';

-- trailing ".0" parts are not a different patch: 5.0.0 = 5.0 = 5
create function pu_versions_one_spelling() returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if exists (
    select 1 from pu_versions
     where regexp_replace(version, '(\.0+)+$', '') = regexp_replace(new.version, '(\.0+)+$', '')
  ) then
    return null; -- already known: keep the first spelling and its seen_at
  end if;
  return new;
end;
$$;

revoke all on function pu_versions_one_spelling() from public, anon, authenticated;

create trigger pu_versions_one_spelling
  before insert on pu_versions
  for each row execute function pu_versions_one_spelling();

create table patch_cycle (
  -- the patch, trailing zeros dropped ("5", "4.10.3") — one row per patch
  version_key text primary key check (version_key ~ '^\d{1,3}(\.\d{1,3}){0,3}$'),
  -- as CIG's titles spell it ("5.0")
  version text not null check (version ~ '^\d{1,3}(\.\d{1,3}){0,3}$'),
  -- PTU while in flight; LIVE once a release is confirmed
  channel text not null check (channel in ('PTU', 'LIVE')),
  -- who the newest PTU build is open to
  audience text check (audience in
    ('evocati', 'wave-1', 'wave-2', 'wave-3', 'all-waves', 'all-backers')),
  -- highest release candidate posted
  rc smallint check (rc between 1 and 99),
  -- newest PTU build, and how many build threads so far
  build text check (build ~ '^\d{6,10}$'),
  builds integer not null default 0 check (builds >= 0),
  ptu_since timestamptz,
  rc_since timestamptz,
  -- CIG's threads: the newest PTU build, and the LIVE release notes
  thread_url text check (thread_url like 'https://robertsspaceindustries.com/%'),
  live_thread_url text check (live_thread_url like 'https://robertsspaceindustries.com/%'),
  -- a LIVE title whose thread has not (yet) confirmed the release
  candidate_since timestamptz,
  released_at timestamptz,
  -- CIG's "Long Term Persistence: …" line from the release notes,
  -- verbatim: what CIG states, not what Bosun concludes
  ltp text check (char_length(ltp) between 1 and 80),
  updated_at timestamptz not null default now()
);

alter table patch_cycle enable row level security;
create policy "public read" on patch_cycle for select using (true);

-- Data API: read-only for everyone; the writer is the sync role
-- (supabase/roles/bosun_sync.sql), which is granted out of the chain.
grant select on patch_cycle to anon, authenticated;
