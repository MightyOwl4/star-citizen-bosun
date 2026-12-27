-- 073 — Crafting follows SCMDB.
--
-- Crafting inside a snapshot is written from one source (SCMDB first,
-- the wiki as the emergency fallback) and may describe a newer build
-- than the snapshot's own. Each blueprint says whether anything in the
-- game still gives it:
--   now     a mission (or the game by default) gives it today
--   earlier it sits in a reward pool no current mission points at
--   none    no known source
-- and the pools themselves are kept, so the page can say what kind of
-- source it was (an event, Wikelo).

alter table blueprints
  add column source_state text not null default 'none'
    check (source_state in ('now', 'earlier', 'none')),
  add column incomplete boolean not null default false;

comment on column blueprints.source_state is
  '073: now = given by a current mission or by default; earlier = in a reward pool no current mission uses; none = no known source';
comment on column blueprints.incomplete is
  '073: an ingredient of this blueprint is not in the Catalog yet, so the recipe shown is short of it';

-- Snapshots written before this migration only have the wiki's word.
update blueprints
   set source_state = 'now'
 where is_available_by_default or unlocking_missions_count > 0;

create table blueprint_reward_pools (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  blueprint_uuid uuid not null,
  pool_name text not null,
  -- the source's own grouping of pools: mission pools, an event, Wikelo
  pool_source text,
  -- true when a current mission points at this pool
  current boolean not null,
  primary key (game_version_id, blueprint_uuid, pool_name),
  foreign key (game_version_id, blueprint_uuid)
    references blueprints (game_version_id, uuid) on delete cascade
);

alter table blueprint_reward_pools enable row level security;
create policy "public read" on blueprint_reward_pools for select using (true);
revoke all on table blueprint_reward_pools from anon, authenticated;
grant select on table blueprint_reward_pools to anon, authenticated;

alter table crafting_meta
  add column crafting_build text,
  add column crafting_source text,
  add column refreshed_at timestamptz;

comment on column crafting_meta.crafting_build is
  '073: the game build the crafting data of this snapshot describes (may be newer than the snapshot''s own build)';

update crafting_meta
   set crafting_build = scmdb_version, crafting_source = 'scmdb'
 where scmdb_version is not null;

-- ---- the sync role's write set (mirrors supabase/roles/bosun_sync.sql)
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'bosun_sync') then
    grant select, insert, update, delete on table blueprint_reward_pools to bosun_sync;
  end if;
end $$;
