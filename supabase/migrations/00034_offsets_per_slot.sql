-- 00034: priority offsets become per-SLOT. An entry can consume the
-- same material in two slots driving different properties (FR-76:
-- Stileron feeds both Integrity and Max. Shield Strength) — one shared
-- per-material slider cannot rank them. The key tightens to
-- (entry_id, slot_ordinal); subject_uuid stays as a readable mirror of
-- the slot's subject. Legacy per-material rows expand to EVERY slot
-- consuming that subject first — exactly the old behavior.

alter table wishlist_material_offsets
  drop constraint wishlist_material_offsets_pkey;

alter table wishlist_material_offsets add column slot_ordinal smallint;

insert into wishlist_material_offsets
  (entry_id, subject_uuid, priority_offset, slot_ordinal)
select o.entry_id, o.subject_uuid, o.priority_offset, s.slot_ordinal
from wishlist_material_offsets o
join wishlist_entries e on e.id = o.entry_id
join lateral (
  select distinct bso.slot_ordinal
  from blueprint_slot_options bso
  where bso.blueprint_uuid = e.blueprint_uuid
    and coalesce(bso.material_uuid, bso.item_uuid) = o.subject_uuid
) s on true
where o.slot_ordinal is null;

-- legacy rows (and offsets whose subject matches no slot) retire
delete from wishlist_material_offsets where slot_ordinal is null;

alter table wishlist_material_offsets
  alter column slot_ordinal set not null;

alter table wishlist_material_offsets
  add primary key (entry_id, slot_ordinal);
