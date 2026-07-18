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
  EdgeRow,
  GameVersion,
  ItemRow,
  LocationRow,
  MaterialRow,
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
          .select('uuid, name, class, type, sub_type, grade, rarity, commodity_uuid, image_url')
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
            'uuid, output_item_uuid, craft_time_seconds, is_available_by_default, unlocking_missions_count',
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
