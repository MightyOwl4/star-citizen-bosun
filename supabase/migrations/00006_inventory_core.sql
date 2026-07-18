-- 002 Material Inventory Core: users (minimal, pre-OAuth), holdings
-- keyed by (user, material-or-item, location, quality), and an
-- append-only change log written by trigger (the future desktop-sync
-- event stream).
--
-- Holdings deliberately carry NO hard FK into the versioned catalog:
-- a --force catalog re-sync rewrites version rows and must never touch
-- user data. Strict catalog-only (FR-005) is enforced at the app write
-- path; recorded_build preserves what the entry was recorded against.

create table users (
  id uuid primary key default gen_random_uuid(),
  handle text not null,
  created_at timestamptz not null default now()
);

-- Seeded dev user (mock session until the OAuth feature). Fixed uuid,
-- referenced by the web app's VITE_DEV_USER_ID default.
insert into users (id, handle)
values ('00000000-0000-4000-8000-000000000001', 'dev')
on conflict (id) do nothing;

create table holdings (
  id bigint generated always as identity primary key,
  user_id uuid not null references users (id) on delete cascade,
  material_uuid uuid,
  item_uuid uuid,
  location_uuid uuid not null,
  -- materials: quality tier index 0–7 (see material_quality_tiers);
  -- items: grade 1–4; null = unspecified quality
  quality smallint check (quality between 0 and 7),
  quantity numeric not null check (quantity > 0),
  unit text not null check (unit in ('scu', 'count')),
  recorded_build text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (material_uuid is not null and item_uuid is null and unit = 'scu')
    or (item_uuid is not null and material_uuid is null and unit = 'count')
  )
);

-- Merge semantics (FR-008): one row per exact
-- (user, subject, location, quality) — including null quality.
create unique index holdings_merge_key
  on holdings (user_id, material_uuid, item_uuid, location_uuid, quality)
  nulls not distinct;

create index holdings_by_location on holdings (user_id, location_uuid);

create table holding_changes (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  material_uuid uuid,
  item_uuid uuid,
  location_uuid uuid not null,
  quality smallint,
  change text not null check (change in ('created', 'updated', 'deleted')),
  quantity_before numeric,
  quantity_after numeric,
  changed_at timestamptz not null default now()
);

create index holding_changes_by_user on holding_changes (user_id, changed_at);

-- Audit trigger: the log cannot be bypassed by any client. SECURITY
-- DEFINER so writers of holdings need no direct grant on the log —
-- and cannot forge log rows directly either.
create function log_holding_change() returns trigger
language plpgsql security definer as $$
begin
  if tg_op = 'INSERT' then
    insert into holding_changes
      (user_id, material_uuid, item_uuid, location_uuid, quality, change, quantity_before, quantity_after)
    values
      (new.user_id, new.material_uuid, new.item_uuid, new.location_uuid, new.quality, 'created', null, new.quantity);
    return new;
  elsif tg_op = 'UPDATE' then
    new.updated_at := now();
    insert into holding_changes
      (user_id, material_uuid, item_uuid, location_uuid, quality, change, quantity_before, quantity_after)
    values
      (new.user_id, new.material_uuid, new.item_uuid, new.location_uuid, new.quality, 'updated', old.quantity, new.quantity);
    return new;
  else
    insert into holding_changes
      (user_id, material_uuid, item_uuid, location_uuid, quality, change, quantity_before, quantity_after)
    values
      (old.user_id, old.material_uuid, old.item_uuid, old.location_uuid, old.quality, 'deleted', old.quantity, null);
    return old;
  end if;
end;
$$;

create trigger holdings_audit
  before insert or update or delete on holdings
  for each row execute function log_holding_change();

-- ============================================================ RLS ===
-- DEV-MODE POLICIES — permissive on purpose, pre-launch only. The
-- OAuth feature MUST replace every dev policy below with
-- auth.uid()-based ownership before any public exposure. Tracked in
-- specs/shared/002-material-inventory (FR-007).
alter table users enable row level security;
alter table holdings enable row level security;
alter table holding_changes enable row level security;

create policy "public read" on users for select using (true);

create policy "dev select" on holdings for select
  using (user_id = '00000000-0000-4000-8000-000000000001');
create policy "dev insert" on holdings for insert
  with check (user_id = '00000000-0000-4000-8000-000000000001');
create policy "dev update" on holdings for update
  using (user_id = '00000000-0000-4000-8000-000000000001')
  with check (user_id = '00000000-0000-4000-8000-000000000001');
create policy "dev delete" on holdings for delete
  using (user_id = '00000000-0000-4000-8000-000000000001');

create policy "dev select" on holding_changes for select
  using (user_id = '00000000-0000-4000-8000-000000000001');

-- anon can read (via 00002 default privileges) but needs write grants
-- on holdings only; the change log stays trigger-written (definer).
grant insert, update, delete on holdings to anon;
