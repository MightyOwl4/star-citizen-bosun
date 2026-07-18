-- 002b: item quality composition + mineable classification.
--
-- Items are crafted from several commodities, each governing different
-- properties: a 700-500-500 item differs from a 500-700-500 one despite
-- equal averages. holding_compositions links an item holding to its
-- constituent materials, each with an independent 0–1000 quality
-- (unrestricted by the per-ore tier constants — crafted values are
-- weighted averages and may be arbitrary).
--
-- Mineable flags on materials drive the Crafting Materials view's
-- ship-vs-hand grouping; items.commodity_uuid links gem items (what
-- recipes consume) to their commodity record (what the catalog knows).

alter table materials add column has_ship_mineables boolean not null default false;
alter table materials add column has_fps_mineables boolean not null default false;
alter table items add column commodity_uuid uuid;

create table holding_compositions (
  holding_id bigint not null references holdings (id) on delete cascade,
  material_uuid uuid not null,
  quality smallint not null check (quality between 0 and 1000),
  primary key (holding_id, material_uuid)
);

-- DEV-MODE RLS — same loud caveat as 00006: replaced with
-- auth.uid()-based ownership by the OAuth feature before public launch.
alter table holding_compositions enable row level security;

create policy "dev select" on holding_compositions for select using (
  exists (
    select 1 from holdings h
    where h.id = holding_id
      and h.user_id = '00000000-0000-4000-8000-000000000001'
  )
);
create policy "dev insert" on holding_compositions for insert with check (
  exists (
    select 1 from holdings h
    where h.id = holding_id
      and h.user_id = '00000000-0000-4000-8000-000000000001'
  )
);
create policy "dev update" on holding_compositions for update using (
  exists (
    select 1 from holdings h
    where h.id = holding_id
      and h.user_id = '00000000-0000-4000-8000-000000000001'
  )
);
create policy "dev delete" on holding_compositions for delete using (
  exists (
    select 1 from holdings h
    where h.id = holding_id
      and h.user_id = '00000000-0000-4000-8000-000000000001'
  )
);

grant insert, update, delete on holding_compositions to anon;
