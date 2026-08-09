-- 00035: per-slot ingredient qualities for stashed items (Stash).
-- A crafted item's slots may sit at different qualities (an FR-76 with
-- q972 Stileron shields over q907 iron plating); the item's stored
-- quality is only their average. These rows remember the actual mix so
-- the Stash can show each ingredient's property at its true quality.
-- Absence = uniform: no rows means every slot is assumed at the
-- holding's overall quality (manual adds write none; the craft flow
-- will write them).
--
-- Known limitation: the holdings merge key (user, material, item,
-- location, quality) can merge two crafts whose different slot mixes
-- average to the same quality — the craft flow will decide the merge
-- policy; until then slot rows describe the holding as last written.
--
-- No FK into the versioned catalog (invariant since 00006):
-- slot_ordinal references blueprint_slots only by convention.

create table holding_slot_qualities (
  holding_id bigint not null references holdings (id) on delete cascade,
  slot_ordinal smallint not null,
  quality smallint not null check (quality between 0 and 1000),
  primary key (holding_id, slot_ordinal)
);

alter table holding_slot_qualities enable row level security;

create policy "own rows" on holding_slot_qualities
  for all to authenticated
  using (exists (
    select 1 from holdings h
    where h.id = holding_id and h.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from holdings h
    where h.id = holding_id and h.user_id = (select auth.uid())
  ));

grant select, insert, update, delete on holding_slot_qualities to authenticated;
