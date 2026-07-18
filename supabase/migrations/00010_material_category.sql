-- Source category taxonomy, extracted from commodity display names
-- ("Aphorite (Mineral)", "Agricium (Ore) (UnrefinedOres)" → Ore,
-- "Bluemoon Fungus (Organic)", …). This is the authoritative
-- classifier for the Crafting Materials view: Ore = ship-mineable,
-- Mineral = hand/ROC harvestable (matches UEX/strata taxonomies);
-- Organic/Vice/Waste/etc. are not crafting materials.

alter table materials add column category text;
