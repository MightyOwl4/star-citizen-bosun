-- Crafting presets, first-class (feature 011): presets gain a mode —
-- 'precise' keeps today's one-value-per-slot shape, 'range' stores
-- min/max bounds per slot (min stays in the existing quality column,
-- max in quality_max; null max = precise value). The app guarantees
-- quality_max >= quality.

alter table craft_presets
  add column mode text not null default 'precise'
    check (mode in ('precise', 'range'));

alter table craft_preset_values
  add column quality_max smallint
    check (quality_max between 0 and 1000);
