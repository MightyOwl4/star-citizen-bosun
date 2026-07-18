-- Per-ore quality quantization (002 clarification, source-verified):
-- in-game quality is 0–1000 quantized into 8 brackets; each ore has one
-- constant value per bracket (e.g. Agricium 346/588/667/796/852/943/
-- 971/1000). Extracted from the SC Wiki API's quality_quantized_values
-- across deposit compositions. Inventory holdings reference tier_index.

create table material_quality_tiers (
  game_version_id bigint not null,
  material_uuid uuid not null,
  tier_index smallint not null check (tier_index between 0 and 7),
  quality_value smallint not null check (quality_value between 0 and 1000),
  bracket_min smallint not null,
  bracket_max smallint not null,
  primary key (game_version_id, material_uuid, tier_index),
  foreign key (game_version_id, material_uuid)
    references materials (game_version_id, uuid) on delete cascade
);

alter table material_quality_tiers enable row level security;
create policy "public read" on material_quality_tiers for select using (true);
grant select on material_quality_tiers to anon;
