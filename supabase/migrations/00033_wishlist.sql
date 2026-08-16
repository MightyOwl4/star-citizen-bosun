-- 015 Wishlist: crafting plans. An entry is blueprint × count × a LIVE
-- preset link (editing the preset moves the wishlist math; a deleted
-- preset falls back to the default preset / T3 baseline — SET NULL,
-- never cascade into the plan). blueprint_uuid is FK-free toward the
-- versioned catalog as always. Tiers: 0 must-have · 1 desired ·
-- 2 nice-to-have; entries order by position within a tier.

create table wishlist_entries (
  id bigint generated always as identity primary key,
  user_id uuid not null references users (id) on delete cascade,
  blueprint_uuid uuid not null,
  preset_id bigint references craft_presets (id) on delete set null,
  count integer not null default 1 check (count >= 1),
  tier smallint not null default 1 check (tier between 0 and 2),
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index wishlist_by_user on wishlist_entries (user_id, tier, position);

-- Per-entry, per-material priority override (default 0 = absent row).
-- Allocation per material orders claims by (offset DESC, tier,
-- position) — a positive offset jumps that one material's claim ahead
-- of every default claim regardless of tier. subject_uuid is the
-- material-or-item uuid (they never collide; one column keeps the PK
-- sane).
create table wishlist_material_offsets (
  entry_id bigint not null references wishlist_entries (id) on delete cascade,
  subject_uuid uuid not null,
  priority_offset integer not null default 0,
  primary key (entry_id, subject_uuid)
);

-- ============================================================ RLS ===
-- Post-00016 style; offsets check ownership through their entry
-- (trade_lines pattern).

alter table wishlist_entries enable row level security;
create policy "own rows" on wishlist_entries
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update, delete on wishlist_entries to authenticated;

alter table wishlist_material_offsets enable row level security;
create policy "own rows" on wishlist_material_offsets
  for all to authenticated
  using (exists (
    select 1 from wishlist_entries e
    where e.id = entry_id and e.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from wishlist_entries e
    where e.id = entry_id and e.user_id = (select auth.uid())
  ));
grant select, insert, update, delete on wishlist_material_offsets to authenticated;
