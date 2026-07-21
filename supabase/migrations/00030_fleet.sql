-- 013 Fleet stage 1: the player's ships. A ship's id doubles as a
-- storage key — item entries aboard use holdings.location_uuid =
-- fleet.id (holdings is deliberately FK-free toward any catalog, 002).
-- vehicle_uuid references the versioned catalog WITHOUT an FK for the
-- same reason: a --force re-sync must never touch user data;
-- recorded_build preserves what the entry was recorded against.

create table fleet (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  vehicle_uuid uuid not null,
  -- custom name; '' falls back to the vehicle's model name in the UI
  name text not null default '',
  recorded_build text not null,
  created_at timestamptz not null default now()
);

create index fleet_by_user on fleet (user_id, created_at);

-- ============================================================ RLS ===
-- Post-00016 style: own rows via auth.uid(), authenticated-only.

alter table fleet enable row level security;
create policy "own rows" on fleet
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on fleet to authenticated;
