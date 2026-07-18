# 004 — plan (as executed)

Stage A — data plane:
1. Migration 00013: items + size/classifier/type_label/sub_type_label;
   enrich() lets detail values win (letter grade fix).
2. Migration 00014: crafting_properties, blueprint_slots,
   blueprint_slot_options, blueprint_slot_modifiers, crafting_meta,
   dismantle_blacklist, item_stats (flattened key-value, relational);
   blueprints + fab_type/fab_subtype; craft_presets +
   craft_preset_values (dev RLS, on the OAuth T12 lockdown list).
3. src/scmdb.ts: fetchScmdbCrafting (version discovery + two dumps,
   graceful skip) and extractCrafting (guid joins; option names resolve
   via base-name matching preferring refined forms; pools resolved and
   flattened generically with last-wins dedupe).
4. Hosted migrate out-of-band, --force re-sync, REST spot-checks.

Stage B — web:
5. lib/craftQuality.ts (modifierAt lerp, snapToStops, formatCraftTime).
6. Bulk hooks (slots/options/modifiers/properties/blacklist) +
   per-item item_stats hook; presets hooks in lib/api/presets.ts.
7. CraftingPage → Library table + filters; CraftingDetailPage with
   slider slots, presets bar, product stats; route
   /crafting/:blueprintUuid.
