-- 001 Crafting Data Foundation — versioned-snapshot schema.
-- Every synced record is keyed to a game version (FR-012): syncs write
-- complete immutable snapshots per (channel, build); prior versions are
-- never modified. Plain relational, no JSONB (project discipline).

create table game_versions (
  id bigint generated always as identity primary key,
  channel text not null check (channel in ('LIVE', 'PTU', 'EPTU', 'TECH-PREVIEW')),
  build text not null,
  status text not null default 'syncing' check (status in ('syncing', 'complete')),
  first_synced_at timestamptz not null default now(),
  unique (channel, build)
);

create table materials (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  uuid uuid not null,
  name text not null,
  kind text not null check (kind in ('raw_resource', 'refined', 'gem', 'component', 'unknown')),
  unit text not null check (unit in ('scu', 'count')),
  tier text,
  image_url text,
  source text not null,
  fetched_at timestamptz not null,
  primary key (game_version_id, uuid)
);

create index materials_name_idx on materials (game_version_id, name);

create table items (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  uuid uuid not null,
  name text not null,
  class text,
  type text,
  sub_type text,
  grade text,
  rarity text,
  image_url text,
  source text not null,
  fetched_at timestamptz not null,
  primary key (game_version_id, uuid)
);

create index items_name_idx on items (game_version_id, name);

create table blueprints (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  uuid uuid not null,
  key text,
  output_item_uuid uuid not null,
  craft_time_seconds integer not null check (craft_time_seconds >= 0),
  is_available_by_default boolean not null,
  unlocking_missions_count integer not null default 0,
  source text not null,
  fetched_at timestamptz not null,
  primary key (game_version_id, uuid),
  foreign key (game_version_id, output_item_uuid) references items (game_version_id, uuid) on delete cascade
);

create index blueprints_output_idx on blueprints (game_version_id, output_item_uuid);

-- Shared shape for ingredient-like edges. Exactly one of material_uuid /
-- item_uuid is set, matching `kind` (source semantics: resources are
-- measured in SCU, item-kind ingredients — e.g. gems — in counts).
create table blueprint_ingredients (
  game_version_id bigint not null,
  blueprint_uuid uuid not null,
  ordinal smallint not null,
  kind text not null check (kind in ('resource', 'item')),
  material_uuid uuid,
  item_uuid uuid,
  quantity numeric not null check (quantity > 0),
  unit text not null check (unit in ('scu', 'count')),
  primary key (game_version_id, blueprint_uuid, ordinal),
  foreign key (game_version_id, blueprint_uuid) references blueprints (game_version_id, uuid) on delete cascade,
  foreign key (game_version_id, material_uuid) references materials (game_version_id, uuid) on delete cascade,
  foreign key (game_version_id, item_uuid) references items (game_version_id, uuid) on delete cascade,
  check (
    (kind = 'resource' and material_uuid is not null and item_uuid is null)
    or (kind = 'item' and item_uuid is not null and material_uuid is null)
  )
);

create index ingredients_material_idx on blueprint_ingredients (game_version_id, material_uuid);
create index ingredients_item_idx on blueprint_ingredients (game_version_id, item_uuid);

create table blueprint_dismantle_returns (
  game_version_id bigint not null,
  blueprint_uuid uuid not null,
  ordinal smallint not null,
  kind text not null check (kind in ('resource', 'item')),
  material_uuid uuid,
  item_uuid uuid,
  quantity numeric not null check (quantity > 0),
  unit text not null check (unit in ('scu', 'count')),
  primary key (game_version_id, blueprint_uuid, ordinal),
  foreign key (game_version_id, blueprint_uuid) references blueprints (game_version_id, uuid) on delete cascade,
  foreign key (game_version_id, material_uuid) references materials (game_version_id, uuid) on delete cascade,
  foreign key (game_version_id, item_uuid) references items (game_version_id, uuid) on delete cascade,
  check (
    (kind = 'resource' and material_uuid is not null and item_uuid is null)
    or (kind = 'item' and item_uuid is not null and material_uuid is null)
  )
);

create table sync_runs (
  id bigint generated always as identity primary key,
  game_version_id bigint references game_versions (id) on delete set null,
  trigger text not null check (trigger in ('manual', 'schedule')),
  status text not null default 'running'
    check (status in ('running', 'completed', 'failed', 'noop')),
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table sync_changes (
  run_id bigint not null references sync_runs (id) on delete cascade,
  record_type text not null check (record_type in ('material', 'item', 'blueprint')),
  record_uuid uuid not null,
  change text not null check (change in ('added', 'changed', 'removed')),
  primary key (run_id, record_type, record_uuid)
);

-- RLS: the dataset is public-read; all writes happen via the service
-- role (which bypasses RLS). No anon/authenticated write policies exist.
alter table game_versions enable row level security;
alter table materials enable row level security;
alter table items enable row level security;
alter table blueprints enable row level security;
alter table blueprint_ingredients enable row level security;
alter table blueprint_dismantle_returns enable row level security;
alter table sync_runs enable row level security;
alter table sync_changes enable row level security;

create policy "public read" on game_versions for select using (true);
create policy "public read" on materials for select using (true);
create policy "public read" on items for select using (true);
create policy "public read" on blueprints for select using (true);
create policy "public read" on blueprint_ingredients for select using (true);
create policy "public read" on blueprint_dismantle_returns for select using (true);
create policy "public read" on sync_runs for select using (true);
create policy "public read" on sync_changes for select using (true);
