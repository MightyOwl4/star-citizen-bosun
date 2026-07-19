-- 008 follow-up: per-patch trade balance needs each trade stamped with
-- the game build it happened under (patch economies differ wildly —
-- a 4.8 fortune says nothing about 4.9 prices). Existing rows backfill
-- to the latest complete build; the app stamps every new trade.

alter table trades add column recorded_build text not null default '';

update trades set recorded_build = coalesce(
  (select build from game_versions where status = 'complete'
   order by id desc limit 1),
  ''
);
