-- Special quality tiers (018): q500 — the quality of materials
-- returned by dismantling SHOP/LOOT items (crafted items return their
-- input qualities; field-verified 2026-08-16) — and q0 — shop/hauling/
-- quest commodity stock. Stored beside the T0–T7 gradation under
-- sentinel tier indices so the PK (game_version_id, material_uuid,
-- tier_index) is untouched: -1 = dismantle (q500), -2 = shop (q0).
-- The `kind` default backfills every pre-018 row as gradation, which
-- doubles as the client's legacy-snapshot detector (a version with no
-- non-gradation rows predates this feature).

alter table material_quality_tiers
  drop constraint material_quality_tiers_tier_index_check;

alter table material_quality_tiers
  add column kind text not null default 'gradation'
    check (kind in ('gradation', 'dismantle', 'shop'));

alter table material_quality_tiers
  add constraint material_quality_tiers_tier_index_check
    check (tier_index between -2 and 7),
  add constraint material_quality_tiers_kind_pairing_check
    check (
      (kind = 'gradation' and tier_index between 0 and 7)
      or (kind = 'dismantle' and tier_index = -1
          and quality_value = 500 and bracket_min = 500 and bracket_max = 500)
      or (kind = 'shop' and tier_index = -2
          and quality_value = 0 and bracket_min = 0 and bracket_max = 0)
    );
