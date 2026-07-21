/**
 * Crafting-dataset hooks. All reads are version-scoped (FR-012/013):
 * callers pass the selected game version id (see GameVersionProvider).
 * Snapshots are small (~1.6k blueprints), so list hooks pull the whole
 * version and pages join/filter client-side.
 */
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/api/paging';
import { queryKeys } from '@/lib/query';
import type {
  BlueprintRow,
  CraftingPropertyRow,
  EdgeRow,
  GameVersion,
  ItemRow,
  ItemStatRow,
  LocationRow,
  VehicleRow,
  MaterialRow,
  SlotModifierRow,
  SlotOptionRow,
  SlotRow,
} from '@/types/crafting';

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

export function useGameVersions() {
  return useQuery({
    queryKey: queryKeys.gameVersions,
    queryFn: async (): Promise<GameVersion[]> =>
      unwrap(
        await supabase
          .from('game_versions')
          .select('id, channel, build, status')
          .eq('status', 'complete')
          .order('id', { ascending: false }),
      ),
  });
}

export function useItems(versionId: number | null) {
  return useQuery({
    queryKey: queryKeys.crafting.items(versionId ?? -1),
    enabled: versionId !== null,
    queryFn: (): Promise<ItemRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('items')
          .select(
            'uuid, name, class, type, sub_type, grade, rarity, commodity_uuid, size, classifier, type_label, sub_type_label, image_url, image_width, image_height',
          )
          .eq('game_version_id', versionId)
          .order('uuid')
          .range(from, to),
      ),
  });
}

export function useMaterials(versionId: number | null) {
  return useQuery({
    queryKey: queryKeys.crafting.materials(versionId ?? -1),
    enabled: versionId !== null,
    queryFn: (): Promise<MaterialRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('materials')
          .select(
            'uuid, name, kind, unit, tier, category, refines_to_uuid, has_ship_mineables, has_ground_vehicle_mineables, has_harvestables, has_fps_mineables, density_g_per_cc, instability, resistance, volatility, volatility_health_decay, signature, image_url',
          )
          .eq('game_version_id', versionId)
          .order('name')
          .order('uuid')
          .range(from, to),
      ),
  });
}

export function useBlueprints(versionId: number | null) {
  return useQuery({
    queryKey: queryKeys.crafting.blueprints(versionId ?? -1),
    enabled: versionId !== null,
    queryFn: (): Promise<BlueprintRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('blueprints')
          .select(
            'uuid, output_item_uuid, craft_time_seconds, is_available_by_default, unlocking_missions_count, fab_type, fab_subtype',
          )
          .eq('game_version_id', versionId)
          .order('uuid')
          .range(from, to),
      ),
  });
}

export function useLocations(versionId: number | null) {
  return useQuery({
    queryKey: queryKeys.crafting.locations(versionId ?? -1),
    enabled: versionId !== null,
    queryFn: (): Promise<LocationRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('locations')
          .select('uuid, name, classification, system, parent_name, has_storage')
          .eq('game_version_id', versionId)
          .order('name')
          .order('uuid')
          .range(from, to),
      ),
  });
}

export function useVehicles(versionId: number | null) {
  return useQuery({
    queryKey: queryKeys.crafting.vehicles(versionId ?? -1),
    enabled: versionId !== null,
    queryFn: (): Promise<VehicleRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('vehicles')
          .select(
            'uuid, name, manufacturer_name, manufacturer_code, role, career, size_label, production_status, cargo_capacity, personal_inventory_scu, crew_min, crew_max, health, shield_hp, speed_scm, speed_max, insurance_claim_time, insurance_expedite_time, insurance_expedite_cost, image_url',
          )
          .eq('game_version_id', versionId)
          .order('name')
          .order('uuid')
          .range(from, to),
      ),
  });
}

export interface BlueprintEdges {
  ingredients: EdgeRow[];
  dismantleReturns: EdgeRow[];
}

export function useBlueprintEdges(versionId: number | null, blueprintUuid: string | null) {
  return useQuery({
    queryKey: queryKeys.crafting.blueprintEdges(versionId ?? -1, blueprintUuid ?? ''),
    enabled: versionId !== null && blueprintUuid !== null,
    queryFn: async (): Promise<BlueprintEdges> => {
      const [ingredients, dismantleReturns] = await Promise.all([
        supabase
          .from('blueprint_ingredients')
          .select('blueprint_uuid, ordinal, kind, material_uuid, item_uuid, quantity, unit')
          .eq('game_version_id', versionId)
          .eq('blueprint_uuid', blueprintUuid)
          .order('ordinal'),
        supabase
          .from('blueprint_dismantle_returns')
          .select('blueprint_uuid, ordinal, kind, material_uuid, item_uuid, quantity, unit')
          .eq('game_version_id', versionId)
          .eq('blueprint_uuid', blueprintUuid)
          .order('ordinal'),
      ]);
      return {
        ingredients: unwrap<EdgeRow[]>(ingredients),
        dismantleReturns: unwrap<EdgeRow[]>(dismantleReturns),
      };
    },
  });
}

// ---- crafting workbench data (00014, scmdb source) ----

export function useBlueprintSlots(versionId: number | null) {
  return useQuery({
    queryKey: queryKeys.crafting.slots(versionId ?? -1),
    enabled: versionId !== null,
    queryFn: (): Promise<SlotRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('blueprint_slots')
          .select('blueprint_uuid, ordinal, name')
          .eq('game_version_id', versionId)
          .order('blueprint_uuid')
          .order('ordinal')
          .range(from, to),
      ),
  });
}

export function useSlotOptions(versionId: number | null) {
  return useQuery({
    queryKey: queryKeys.crafting.slotOptions(versionId ?? -1),
    enabled: versionId !== null,
    queryFn: (): Promise<SlotOptionRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('blueprint_slot_options')
          .select(
            'blueprint_uuid, slot_ordinal, ordinal, kind, material_uuid, item_uuid, quantity, min_quality',
          )
          .eq('game_version_id', versionId)
          .order('blueprint_uuid')
          .order('slot_ordinal')
          .order('ordinal')
          .range(from, to),
      ),
  });
}

export function useSlotModifiers(versionId: number | null) {
  return useQuery({
    queryKey: queryKeys.crafting.slotModifiers(versionId ?? -1),
    enabled: versionId !== null,
    queryFn: (): Promise<SlotModifierRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('blueprint_slot_modifiers')
          .select(
            'blueprint_uuid, slot_ordinal, ordinal, property_key, start_quality, end_quality, modifier_at_start, modifier_at_end',
          )
          .eq('game_version_id', versionId)
          .order('blueprint_uuid')
          .order('slot_ordinal')
          .order('ordinal')
          .range(from, to),
      ),
  });
}

export function useCraftingProperties(versionId: number | null) {
  return useQuery({
    queryKey: queryKeys.crafting.properties(versionId ?? -1),
    enabled: versionId !== null,
    queryFn: (): Promise<CraftingPropertyRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('crafting_properties')
          .select('key, name, unit, category')
          .eq('game_version_id', versionId)
          .order('key')
          .range(from, to),
      ),
  });
}

export function useDismantleBlacklist(versionId: number | null) {
  return useQuery({
    queryKey: queryKeys.crafting.dismantleBlacklist(versionId ?? -1),
    enabled: versionId !== null,
    queryFn: async (): Promise<string[]> =>
      unwrap<Array<{ material_uuid: string }>>(
        await supabase
          .from('dismantle_blacklist')
          .select('material_uuid')
          .eq('game_version_id', versionId),
      ).map((r) => r.material_uuid),
  });
}

export function useItemStats(versionId: number | null, itemUuid: string | null) {
  return useQuery({
    queryKey: queryKeys.crafting.itemStats(versionId ?? -1, itemUuid ?? ''),
    enabled: versionId !== null && itemUuid !== null,
    queryFn: (): Promise<ItemStatRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('item_stats')
          .select('item_uuid, grp, key, value_num, value_text')
          .eq('game_version_id', versionId)
          .eq('item_uuid', itemUuid)
          .order('grp')
          .order('key')
          .range(from, to),
      ),
  });
}

export function useMaterialUsage(versionId: number | null, materialUuid: string | null) {
  return useQuery({
    queryKey: queryKeys.crafting.materialUsage(versionId ?? -1, materialUuid ?? ''),
    enabled: versionId !== null && materialUuid !== null,
    queryFn: (): Promise<EdgeRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('blueprint_ingredients')
          .select('blueprint_uuid, ordinal, kind, material_uuid, item_uuid, quantity, unit')
          .eq('game_version_id', versionId)
          .eq('material_uuid', materialUuid)
          .order('blueprint_uuid')
          .order('ordinal')
          .range(from, to),
      ),
  });
}
