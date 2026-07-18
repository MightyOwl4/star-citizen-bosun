-- Complete the gathering-method flags (user feedback: "hand mineables"
-- is really UEX's harvestables category, and the wiki's flags are
-- incomplete — e.g. Sadaryx has none set). Classification uses flags
-- when present and falls back to refinability: ores refine, gems and
-- harvestables don't.

alter table materials add column has_ground_vehicle_mineables boolean not null default false;
alter table materials add column has_harvestables boolean not null default false;
