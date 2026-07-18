-- Storage-tagged locations: the in-game QT feature list (amenities,
-- from location detail payloads) tells whether player inventory can
-- live somewhere — hangars, landing pads, garages, freight elevators.
-- has_storage is the derived flag inventory management filters on;
-- the raw amenity vocabulary is kept for future features (shops, …).

alter table locations
  add column has_storage boolean not null default false;

create table location_amenities (
  game_version_id bigint not null references game_versions (id) on delete cascade,
  location_uuid uuid not null,
  name text not null,
  primary key (game_version_id, location_uuid, name),
  foreign key (game_version_id, location_uuid)
    references locations (game_version_id, uuid) on delete cascade
);

alter table location_amenities enable row level security;
create policy "public read" on location_amenities for select using (true);
grant select on location_amenities to anon;
