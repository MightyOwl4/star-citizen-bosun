-- 00105 (057): captures take their location from the logbook.
--
-- Two tables, kept apart on purpose (owner, 2026-12-13):
--   game_place_codes         curated, migration-only, one location per
--                            code — the confirmed truth.
--   logbook_place_sightings  per player, statistical: "while the game
--                            said <code>, I confirmed a capture at
--                            <location>", with a hit count. A player's
--                            own sightings suggest a location for a
--                            code the curated list does not tie yet
--                            (most hits first). The owner reviews the
--                            table from time to time, moves what is
--                            clear into the curated list by migration
--                            and wipes the rows it settled.
--
-- Writes come only through logbook_place_seen.

-- The curated list grows: the Lagrange and orbital stations of
-- Stanton, the cities, Levski, Hurston's mining stations. Names are
-- the catalog's; the code pattern RR_<body>_L<n> was confirmed in game
-- on CRU-L1, HUR orbit (Everus Harbor) and Pyro VI orbit (Ruin).
insert into game_place_codes (code, name, location_slug) values
  ('RR_CRU_L1', 'CRU-L1 Ambitious Dream Station', 'cru-l1-ambitious-dream-station'),
  ('RR_CRU_L4', 'CRU-L4 Shallow Fields Station', 'cru-l4-shallow-fields-station'),
  ('RR_CRU_L5', 'CRU-L5 Beautiful Glen Station', 'cru-l5-beautiful-glen-station'),
  ('RR_CRU_LEO', 'Seraphim Station', 'seraphim-station'),
  ('RR_HUR_L1', 'HUR-L1 Green Glade Station', 'hur-l1-green-glade-station'),
  ('RR_HUR_L2', 'HUR-L2 Faithful Dream Station', 'hur-l2-faithful-dream-station'),
  ('RR_HUR_L3', 'HUR-L3 Thundering Express Station', 'hur-l3-thundering-express-station'),
  ('RR_HUR_L4', 'HUR-L4 Melodic Fields Station', 'hur-l4-melodic-fields-station'),
  ('RR_HUR_L5', 'HUR-L5 High Course Station', 'hur-l5-high-course-station'),
  ('RR_ARC_L1', 'ARC-L1 Wide Forest Station', 'arc-l1-wide-forest-station'),
  ('RR_ARC_L2', 'ARC-L2 Lively Pathway Station', 'arc-l2-lively-pathway-station'),
  ('RR_ARC_L3', 'ARC-L3 Modern Express Station', 'arc-l3-modern-express-station'),
  ('RR_ARC_L4', 'ARC-L4 Faint Glen Station', 'arc-l4-faint-glen-station'),
  ('RR_ARC_L5', 'ARC-L5 Yellow Core Station', 'arc-l5-yellow-core-station'),
  ('RR_ARC_LEO', 'Baijini Point', 'baijini-point'),
  ('RR_MIC_L1', 'MIC-L1 Shallow Frontier Station', 'mic-l1-shallow-frontier-station'),
  ('RR_MIC_L2', 'MIC-L2 Long Forest Station', 'mic-l2-long-forest-station'),
  ('RR_MIC_L3', 'MIC-L3 Endless Odyssey Station', 'mic-l3-endless-odyssey-station'),
  ('RR_MIC_L4', 'MIC-L4 Red Crossroads Station', 'mic-l4-red-crossroads-station'),
  ('RR_MIC_L5', 'MIC-L5 Modern Icarus Station', 'mic-l5-modern-icarus-station'),
  ('RR_MIC_LEO', 'Port Tressler', 'port-tressler'),
  ('Stanton2_Orison', 'Orison', 'orison'),
  ('Stanton3_Area18', 'Area18', 'area18'),
  ('Stanton4_NewBabbage', 'New Babbage', 'new-babbage'),
  ('Nyx_Levski', 'Levski', 'levski'),
  ('Stanton1_HurdynMining_HDMSEdmond', 'HDMS-Edmond', 'hdms-edmond'),
  ('Stanton1_HurdynMining_HDMSHadley', 'HDMS-Hadley', 'hdms-hadley'),
  ('Stanton1_HurdynMining_HDMSOparei', 'HDMS-Oparei', 'hdms-oparei'),
  ('Stanton1_HurdynMining_HDMSPinewood', 'HDMS-Pinewood', 'hdms-pinewood'),
  ('Stanton1_HurdynMining_HDMSStanhope', 'HDMS-Stanhope', 'hdms-stanhope'),
  ('Stanton1_HurdynMining_HDMSThedus', 'HDMS-Thedus', 'hdms-thedus'),
  ('Stanton1a_HurdynMining_HDMSBezdek', 'HDMS-Bezdek', 'hdms-bezdek'),
  ('Stanton1a_HurdynMining_HDMSLathan', 'HDMS-Lathan', 'hdms-lathan'),
  ('Stanton1b_HurdynMining_HDMSAnderson', 'HDMS-Anderson', 'hdms-anderson'),
  ('Stanton1b_HurdynMining_HDMSNorgaard', 'HDMS-Norgaard', 'hdms-norgaard'),
  ('Stanton1c_HurdynMining_HDMSHahn', 'HDMS-Hahn', 'hdms-hahn'),
  ('Stanton1c_HurdynMining_HDMSPerlman', 'HDMS-Perlman', 'hdms-perlman'),
  ('Stanton1d_HurdynMining_HDMSRyder', 'HDMS-Ryder', 'hdms-ryder'),
  ('Stanton1d_HurdynMining_HDMSWoodruff', 'HDMS-Woodruff', 'hdms-woodruff')
on conflict (code) do update
  set name = excluded.name, location_slug = excluded.location_slug;

create table logbook_place_sightings (
  user_id uuid not null references users (id) on delete cascade,
  -- the game's code; never the '#<number>' stand-in for an unknown one
  code text not null check (char_length(code) between 3 and 120 and code !~ '^#'),
  location_uuid uuid not null,
  hits integer not null default 1 check (hits > 0),
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (user_id, code, location_uuid)
);
create index logbook_place_sightings_by_code on logbook_place_sightings (code, location_uuid);

alter table logbook_place_sightings enable row level security;
create policy "own rows read" on logbook_place_sightings
  for select to authenticated
  using (user_id = (select auth.uid()));
grant select on logbook_place_sightings to authenticated;

-- One confirmed capture at p_location while the game's log said
-- p_code. Returns the pair's hit count; 0 when nothing was kept
-- because the curated list already ties the code.
create function logbook_place_seen(p_code text, p_location uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_hits integer;
  c_ceiling constant integer := 2000;
begin
  if v_user is null then
    raise exception 'sign in first';
  end if;
  if p_code is null or char_length(p_code) not between 3 and 120 or p_code ~ '^#' then
    raise exception 'logbook: not a place code';
  end if;
  if p_location is null or not exists (select 1 from locations where uuid = p_location) then
    raise exception 'logbook: unknown location';
  end if;
  if exists (select 1 from game_place_codes
             where code = p_code and location_slug is not null) then
    return 0;
  end if;
  if not exists (select 1 from logbook_place_sightings
                 where user_id = v_user and code = p_code and location_uuid = p_location)
     and (select count(*) from logbook_place_sightings where user_id = v_user) >= c_ceiling then
    raise exception 'logbook: too many place sightings';
  end if;
  insert into logbook_place_sightings (user_id, code, location_uuid)
  values (v_user, p_code, p_location)
  on conflict (user_id, code, location_uuid) do update
    set hits = logbook_place_sightings.hits + 1, last_at = now()
  returning hits into v_hits;
  return v_hits;
end;
$$;

-- Deleting the logbook forgets the sightings too.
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
end;
$$;

revoke all on function logbook_place_seen (text, uuid) from public, anon, authenticated;
revoke all on function logbook_clear () from public, anon, authenticated;
grant execute on function logbook_place_seen (text, uuid) to authenticated;
grant execute on function logbook_clear () to authenticated;
