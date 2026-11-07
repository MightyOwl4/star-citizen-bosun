-- 039: lens rule grammar — all-but exposes, each-scope quantities,
-- category subjects, multi-subject rules. Strictly additive at the
-- semantic level: every new column defaults to pre-039 behavior, so
-- existing lenses evaluate byte-identically.
--
-- subject shape: subject_uuids (set; null/empty = everything) XOR
-- subject_category ('mineral' = refined ship-mining shelf, 'hand' =
-- harvestables — the crafting-family keys of craftingFamilyFor, the
-- same split behind every shelf view, resolved per game version at
-- evaluation time; raw materials.category tokens are unusable here:
-- 'Ore' is unrefined ore and 'Mineral' straddles both shelves). The
-- old single subject_uuid migrates into the
-- array and the column drops — one representation, one code path.
-- NOTE: web deploy and this migration must land together (old
-- clients cannot read rules without subject_uuid).

alter table lens_rules add column subject_uuids uuid[];
update lens_rules set subject_uuids = array[subject_uuid] where subject_uuid is not null;
alter table lens_rules drop column subject_uuid;

alter table lens_rules add column subject_category text
  check (subject_category in ('mineral', 'hand'));
alter table lens_rules add constraint lens_rules_subject_shape_check
  check (subject_uuids is null or subject_category is null);

-- include only: expose everything matched EXCEPT max_quantity
alter table lens_rules add column all_but boolean not null default false;
alter table lens_rules add constraint lens_rules_all_but_check
  check (kind = 'include' or all_but = false);

-- quantity per canonical subject ('each') or pooled ('total')
alter table lens_rules add column quantity_scope text not null default 'total'
  check (quantity_scope in ('total', 'each'));
