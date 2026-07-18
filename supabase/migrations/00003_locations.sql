-- Locations catalog (FR-014): the location vocabulary the material
-- inventory keys on. Versioned snapshots like everything else.
-- Hierarchy via parent_uuid without an FK: the source contains dangling
-- and "<= UNINITIALIZED =>" parents that we scrub to null but cannot
-- guarantee resolvable within a snapshot.

create table locations (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  uuid uuid not null,
  name text not null,
  slug text,
  classification text,
  designation text,
  system text,
  parent_uuid uuid,
  parent_name text,
  has_resources boolean not null default false,
  image_url text,
  source text not null,
  fetched_at timestamptz not null,
  primary key (game_version_id, uuid)
);

create index locations_name_idx on locations (game_version_id, name);
create index locations_parent_idx on locations (game_version_id, parent_uuid);
create index locations_class_idx on locations (game_version_id, classification);

alter table locations enable row level security;
create policy "public read" on locations for select using (true);
grant select on locations to anon;

alter table sync_changes drop constraint sync_changes_record_type_check;
alter table sync_changes add constraint sync_changes_record_type_check
  check (record_type in ('material', 'item', 'blueprint', 'location'));
