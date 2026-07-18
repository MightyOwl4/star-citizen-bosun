-- Refinery order capture (feature 005): work orders captured from the
-- in-game refinement terminal live as their own state, tied to the
-- refinery's location — NOT holdings. An explicit user "transfer to
-- <storage location>" later converts yields into holdings. Status is
-- deliberately extensible ("logistics"/in-transit states planned:
-- cargo can be lost to bad landings, bugs, or pirates).

create table refinery_orders (
  id bigint generated always as identity primary key,
  user_id uuid not null references users (id) on delete cascade,
  location_uuid uuid not null,
  order_number integer not null,
  status text not null default 'processing'
    check (status in ('processing', 'transferred')),
  captured_at timestamptz not null default now(),
  -- captured_at + the screen's TIME REMAINING; "ready" is derived
  -- (eta in the past), never stored
  eta timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, location_uuid, order_number)
);

-- Yields stay in cSCU exactly as the terminal shows them (÷100 → SCU
-- happens at transfer/display). One row per (material, quality tier)
-- bucket; re-captures MERGE by this key, which is how vertical scroll
-- across multiple captures accumulates.
create table refinery_order_yields (
  order_id bigint not null references refinery_orders (id) on delete cascade,
  material_uuid uuid not null,
  quality smallint not null check (quality between 0 and 1000),
  yield_cscu integer not null,
  done_cscu integer,
  primary key (order_id, material_uuid, quality)
);

-- DEV MODE RLS (like 00006/00014): pinned to the seeded dev user, anon
-- write grants. MUST move to auth.uid() when OAuth lands (T12 list).

alter table refinery_orders enable row level security;
create policy "dev all" on refinery_orders
  for all
  using (user_id = '00000000-0000-4000-8000-000000000001')
  with check (user_id = '00000000-0000-4000-8000-000000000001');
grant select, insert, update, delete on refinery_orders to anon;

alter table refinery_order_yields enable row level security;
create policy "dev all" on refinery_order_yields
  for all
  using (exists (
    select 1 from refinery_orders o
    where o.id = order_id
      and o.user_id = '00000000-0000-4000-8000-000000000001'
  ))
  with check (exists (
    select 1 from refinery_orders o
    where o.id = order_id
      and o.user_id = '00000000-0000-4000-8000-000000000001'
  ));
grant select, insert, update, delete on refinery_order_yields to anon;
