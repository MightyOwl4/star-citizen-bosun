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
  BlueprintRewardPoolRow,
  BlueprintRow,
  CraftingPropertyRow,
  EdgeRow,
  GameVersion,
  ItemRow,
  ItemStatRow,
  LocationRow,
  ItemPortRow,
  VehiclePortRow,
  VehicleRow,
  VehicleStatRow,
  MaterialRow,
  SlotModifierRow,
  SlotOptionRow,
  SlotRow,
} from '@/types/crafting';

/**
 * PostgREST `.in()` renders the whole list into the URL; a whale fleet
 * (hundreds of uuids) blows the server's URL length limit and the
 * request 400s — and an errored query is refetched on every window
 * focus, which read as "the page reloads on alt-tab". Chunk instead.
 */
const IN_CHUNK = 100;
function chunks(list: readonly string[]): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < list.length; i += IN_CHUNK) out.push(list.slice(i, i + IN_CHUNK));
  return out;
}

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
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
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
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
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
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
    queryKey: queryKeys.crafting.blueprints(versionId ?? -1),
    enabled: versionId !== null,
    queryFn: (): Promise<BlueprintRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('blueprints')
          .select(
            'uuid, key, output_item_uuid, craft_time_seconds, is_available_by_default, unlocking_missions_count, fab_type, fab_subtype, source_state, incomplete',
          )
          .eq('game_version_id', versionId)
          .order('uuid')
          .range(from, to),
      ),
  });
}

export function useLocations(versionId: number | null) {
  return useQuery({
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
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
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
    queryKey: queryKeys.crafting.vehicles(versionId ?? -1),
    enabled: versionId !== null,
    queryFn: (): Promise<VehicleRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('vehicles')
          .select(
            'uuid, name, class_name, slug, manufacturer_name, manufacturer_code, role, career, size_label, production_status, cargo_capacity, personal_inventory_scu, crew_min, crew_max, health, shield_hp, speed_scm, speed_max, mass, insurance_claim_time, insurance_expedite_time, insurance_expedite_cost, image_url',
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
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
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
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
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
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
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
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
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
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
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

/** 073: the reward pools one blueprint sits in — what says where it
 * comes from (missions, an event, Wikelo). */
export function useBlueprintRewardPools(versionId: number | null, blueprintUuid: string | null) {
  return useQuery({
    // crafting is refreshed in place between builds, so not forever
    staleTime: 60 * 60_000,
    queryKey: queryKeys.crafting.rewardPools(versionId ?? -1, blueprintUuid ?? ''),
    enabled: versionId !== null && blueprintUuid !== null,
    queryFn: async (): Promise<BlueprintRewardPoolRow[]> =>
      unwrap<BlueprintRewardPoolRow[]>(
        await supabase
          .from('blueprint_reward_pools')
          .select('blueprint_uuid, pool_name, pool_source, current')
          .eq('game_version_id', versionId)
          .eq('blueprint_uuid', blueprintUuid)
          .order('pool_name'),
      ),
  });
}

export interface CraftingMeta {
  /** the game build the snapshot's crafting describes — may be newer
   * than the snapshot's own build (073) */
  crafting_build: string | null;
  /** who described it: scmdb, or wiki in the emergency setting */
  crafting_source: string | null;
  refreshed_at: string | null;
}

export function useCraftingMeta(versionId: number | null) {
  return useQuery({
    staleTime: 15 * 60_000,
    queryKey: queryKeys.crafting.meta(versionId ?? -1),
    enabled: versionId !== null,
    queryFn: async (): Promise<CraftingMeta | null> => {
      const { data, error } = await supabase
        .from('crafting_meta')
        .select('crafting_build, crafting_source, refreshed_at')
        .eq('game_version_id', versionId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as CraftingMeta | null) ?? null;
    },
  });
}

export function useDismantleBlacklist(versionId: number | null) {
  return useQuery({
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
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
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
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


/**
 * One stat key across every item of the version (the library's
 * primary-stat readout): a few hundred rows per key, keyed back by
 * item. Keys are the raw `key` column — unique enough across groups.
 */
export function useItemStatsByKey(versionId: number | null, keys: readonly string[]) {
  const sorted = [...keys].sort();
  return useQuery({
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
    queryKey: queryKeys.crafting.itemStatsByKey(versionId ?? -1, sorted.join(',')),
    enabled: versionId !== null && sorted.length > 0,
    queryFn: async (): Promise<Map<string, Map<string, ItemStatRow>>> => {
      const rows = await fetchAllPages<ItemStatRow>((from, to) =>
        supabase
          .from('item_stats')
          .select('item_uuid, grp, key, value_num, value_text')
          .eq('game_version_id', versionId)
          .in('key', sorted)
          .order('item_uuid')
          .order('grp')
          .order('key')
          .range(from, to),
      );
      const byItem = new Map<string, Map<string, ItemStatRow>>();
      for (const r of rows) {
        const m = byItem.get(r.item_uuid) ?? new Map<string, ItemStatRow>();
        m.set(`${r.grp}|${r.key}`, r);
        byItem.set(r.item_uuid, m);
      }
      return byItem;
    },
  });
}

/** A vehicle's hardpoints (027), server-filtered — the loadout's slots. */
export function useVehiclePorts(versionId: number | null, vehicleUuid: string | null) {
  return useQuery({
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
    queryKey: queryKeys.crafting.vehiclePorts(versionId ?? -1, vehicleUuid ?? ''),
    enabled: versionId !== null && vehicleUuid !== null,
    queryFn: (): Promise<VehiclePortRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('vehicle_ports')
          .select(
            'vehicle_uuid, ordinal, parent_ordinal, depth, name, port_type, sub_type, size_min, size_max, editable, equipped_item_uuid, equipped_item_name',
          )
          .eq('game_version_id', versionId)
          .eq('vehicle_uuid', vehicleUuid)
          .order('ordinal')
          .range(from, to),
      ),
  });
}

/** A vehicle's flattened stats (027) — the ship page's base-stats table. */
export function useVehicleStats(versionId: number | null, vehicleUuid: string | null) {
  return useQuery({
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
    queryKey: queryKeys.crafting.vehicleStats(versionId ?? -1, vehicleUuid ?? ''),
    enabled: versionId !== null && vehicleUuid !== null,
    queryFn: (): Promise<VehicleStatRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('vehicle_stats')
          .select('vehicle_uuid, grp, key, value_num, value_text')
          .eq('game_version_id', versionId)
          .eq('vehicle_uuid', vehicleUuid)
          .order('grp')
          .order('key')
          .range(from, to),
      ),
  });
}

/** hardpoints for several hulls at once (027) — the fleet cards */
export function useVehiclePortsFor(versionId: number | null, vehicleUuids: readonly string[]) {
  const key = [...new Set(vehicleUuids)].sort();
  return useQuery({
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
    queryKey: [...queryKeys.crafting.vehiclePorts(versionId ?? -1, key.join(','))],
    enabled: versionId !== null && key.length > 0,
    queryFn: async (): Promise<VehiclePortRow[]> =>
      (
        await Promise.all(
          chunks(key).map((part) =>
            fetchAllPages((from, to) =>
              supabase
                .from('vehicle_ports')
                .select(
                  'vehicle_uuid, ordinal, parent_ordinal, depth, name, port_type, sub_type, size_min, size_max, editable, equipped_item_uuid, equipped_item_name',
                )
                .eq('game_version_id', versionId)
                .in('vehicle_uuid', part)
                .order('vehicle_uuid')
                .order('ordinal')
                .range(from, to),
            ),
          ),
        )
      ).flat(),
  });
}

/** module slots of the given items (027b) — what a laser can carry */
export function useItemPortsFor(versionId: number | null, itemUuids: readonly string[]) {
  const key = [...new Set(itemUuids)].sort();
  return useQuery({
    staleTime: Infinity, // versioned snapshot — immutable; new data means a new version id (new key)
    queryKey: ['crafting', versionId ?? -1, 'itemPorts', key.join(',')] as const,
    enabled: versionId !== null && key.length > 0,
    queryFn: async (): Promise<ItemPortRow[]> =>
      (
        await Promise.all(
          chunks(key).map((part) =>
            fetchAllPages((from, to) =>
              supabase
                .from('item_ports')
                .select('item_uuid, ordinal, name, port_type, sub_type, size_min, size_max, editable')
                .eq('game_version_id', versionId)
                .in('item_uuid', part)
                .order('item_uuid')
                .order('ordinal')
                .range(from, to),
            ),
          ),
        )
      ).flat(),
  });
}
