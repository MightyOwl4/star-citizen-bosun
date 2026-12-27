import type { CatalogEnv } from './env.ts';
import { inChunks, inList, makeRest, type Rest } from './rest.ts';
import { CatalogStore, SnapshotCache, TtlCache } from './cache.ts';
import { PublicError } from './guard.ts';

export type Channel = 'LIVE' | 'PTU' | 'EPTU' | 'TECH-PREVIEW';
export const CHANNELS: readonly Channel[] = ['LIVE', 'PTU', 'EPTU', 'TECH-PREVIEW'];

// ---------- row types (columns mirror web/src selects; schema truth is supabase/migrations) ----------

export interface GameVersionRow {
  id: number;
  channel: Channel;
  build: string;
  status: 'syncing' | 'complete';
}

export interface MaterialRow {
  uuid: string;
  name: string;
  kind: 'raw_resource' | 'refined' | 'gem' | 'component' | 'unknown';
  unit: 'scu' | 'count';
  tier: number | null;
  category: string | null;
  refines_to_uuid: string | null;
  has_ship_mineables: boolean;
  has_ground_vehicle_mineables: boolean;
  has_harvestables: boolean;
  has_fps_mineables: boolean;
  density_g_per_cc: number | null;
  instability: number | null;
  resistance: number | null;
  volatility: number | null;
}

export interface QualityTierRow {
  material_uuid: string;
  tier_index: number;
  quality_value: number;
  bracket_min: number;
  bracket_max: number;
  kind: 'gradation' | 'dismantle' | 'shop';
}

export interface ItemRow {
  uuid: string;
  name: string;
  class: string | null;
  type: string | null;
  sub_type: string | null;
  grade: string | null;
  rarity: string | null;
  commodity_uuid: string | null;
  size: number | null;
  type_label: string | null;
  sub_type_label: string | null;
}

export interface VehiclePortRow {
  ordinal: number;
  name: string;
  port_type: string | null;
  sub_type: string | null;
  size_min: number | null;
  size_max: number | null;
  editable: boolean;
  equipped_item_uuid: string | null;
  equipped_item_name: string | null;
}

export interface ItemStatRow {
  item_uuid: string;
  key: string;
  value_num: number | null;
  value_text: string | null;
}

export interface BlueprintRow {
  uuid: string;
  key: string | null;
  output_item_uuid: string;
  craft_time_seconds: number | null;
  is_available_by_default: boolean | null;
  unlocking_missions_count: number | null;
  fab_type: string | null;
  fab_subtype: string | null;
  /** 073: now = a current mission (or the game by default) gives it;
   * earlier = in a reward pool no current mission uses; none = no
   * known source */
  source_state: 'now' | 'earlier' | 'none' | null;
}

/** 073: a reward pool a blueprint sits in. */
export interface RewardPoolRow {
  blueprint_uuid: string;
  pool_name: string;
  pool_source: string | null;
  current: boolean;
}

export interface SlotRow {
  blueprint_uuid: string;
  ordinal: number;
  name: string | null;
}

export interface SlotOptionRow {
  blueprint_uuid: string;
  slot_ordinal: number;
  ordinal: number;
  kind: 'resource' | 'item';
  material_uuid: string | null;
  item_uuid: string | null;
  quantity: number;
  min_quality: number | null;
}

export interface SlotModifierRow {
  blueprint_uuid: string;
  slot_ordinal: number;
  ordinal: number;
  property_key: string;
  start_quality: number;
  end_quality: number;
  modifier_at_start: number;
  modifier_at_end: number;
}

export interface CraftingPropertyRow {
  key: string;
  name: string | null;
  unit: string | null;
  category: string | null;
}

export interface EdgeRow {
  blueprint_uuid: string;
  ordinal: number;
  kind: 'resource' | 'item';
  material_uuid: string | null;
  item_uuid: string | null;
  quantity: number;
  unit: 'scu' | 'count';
}

export interface VehicleRow {
  uuid: string;
  name: string;
  slug: string | null;
  manufacturer_name: string | null;
  manufacturer_code: string | null;
  role: string | null;
  career: string | null;
  size_label: string | null;
  production_status: string | null;
  cargo_capacity: number | null;
  crew_min: number | null;
  crew_max: number | null;
}

export interface LocationRow {
  uuid: string;
  name: string;
  classification: string | null;
  system: string | null;
  parent_name: string | null;
  has_storage: boolean;
}

export interface AmenityRow {
  location_uuid: string;
  name: string;
}

export interface OddsRow {
  material_uuid: string;
  location_uuid: string;
  group_probability: number | null;
  relative_probability: number | null;
  quality_min: number | null;
  quality_max: number | null;
}

export interface DepositRow {
  key: string;
  label: string | null;
  cluster_min_size: number | null;
  cluster_max_size: number | null;
  cluster_probability: number | null;
}

export interface DepositMaterialRow {
  deposit_key: string;
  ordinal: number;
  material_uuid: string;
  quality_min: number | null;
  quality_max: number | null;
  quality_mean: number | null;
  min_percentage: number | null;
  max_percentage: number | null;
}

export interface DepositLocationRow {
  deposit_key: string;
  location_uuid: string;
}

export interface EstimateRow {
  commodity_uuid: string;
  quality: number;
  operation: 'buy' | 'sell';
  /** mirror of unit_price, kept until the column is dropped (064) */
  price_per_scu: number;
  /** 064: the unit every price on the row is in — the good's native
   * unit; absent on a row written before it (SCU) */
  unit?: 'scu' | 'piece';
  /** 064: the estimate, in `unit`; null on a row written before it */
  unit_price?: number | null;
  blend_window: 'week' | 'month' | 'previous_patch' | 'benchmark';
  game_version: string | null;
  n_reliable: number;
  n_unclassified: number;
  n_storefront: number;
  n_sold_out: number;
  n_excluded: number;
  spread: number | null;
  unreliable: boolean;
  reason: string | null;
  computed_on: string | null;
  benchmark: number | null;
  benchmark_days: number | null;
  benchmark_patches: number | null;
  lifetime_listings: number | null;
}

export interface PuVersionRow {
  version: string;
  seen_at: string;
}

/** A resolved snapshot. `key` includes scmdb_version: `sync:crafting`
 * rewrites the crafting tables in place between wiki builds. */
export interface BuildRef {
  id: number;
  channel: Channel;
  build: string;
  scmdbVersion: string | null;
  /** 073: the game build the snapshot's crafting describes — can be a
   * patch ahead of `build` */
  craftingBuild: string | null;
  dismantleEfficiency: number | null;
  dismantleTimeSeconds: number | null;
  key: string;
}

interface CraftingMetaRow {
  scmdb_version: string | null;
  crafting_build: string | null;
  dismantle_efficiency: number | null;
  dismantle_time_seconds: number | null;
}

const LATEST_TTL_MS = 5 * 60 * 1000;
const MARKET_TTL_MS = 60 * 60 * 1000;

export class Catalog {
  readonly rest: Rest;
  private readonly snapshots: SnapshotCache;
  private readonly latest: TtlCache<BuildRef>;
  private readonly market: TtlCache<EstimateRow[]>;
  private readonly pu: TtlCache<PuVersionRow | null>;

  /** `store` is what outlives a request (settled values only); the
   * Catalog itself, with its in-flight loads, is per request on the
   * Worker — see cache.ts. */
  constructor(env: CatalogEnv, fetchFn: typeof fetch = fetch, store: CatalogStore = new CatalogStore()) {
    this.rest = makeRest(env, fetchFn);
    this.snapshots = new SnapshotCache(store.snapshots);
    this.latest = new TtlCache<BuildRef>(LATEST_TTL_MS, Date.now, store.latest);
    this.market = new TtlCache<EstimateRow[]>(MARKET_TTL_MS, Date.now, store.market);
    this.pu = new TtlCache<PuVersionRow | null>(MARKET_TTL_MS, Date.now, store.pu);
  }

  /** Latest complete snapshot on a channel — highest id, same rule as the web app. */
  resolveBuild(channel: Channel = 'LIVE'): Promise<BuildRef> {
    return this.latest.getOrLoad(channel, async () => {
      const versions = await this.rest.rows<GameVersionRow>('game_versions', {
        select: 'id,channel,build,status',
        status: 'eq.complete',
        channel: `eq.${channel}`,
        order: 'id.desc',
        limit: '1',
      });
      const v = versions[0];
      if (!v) throw new PublicError(`no complete snapshot for channel ${channel}`);
      const meta = await this.rest.rows<CraftingMetaRow>('crafting_meta', {
        select: 'scmdb_version,crafting_build,dismantle_efficiency,dismantle_time_seconds',
        game_version_id: `eq.${v.id}`,
      });
      const m = meta[0];
      return {
        id: v.id,
        channel: v.channel,
        build: v.build,
        scmdbVersion: m?.scmdb_version ?? null,
        craftingBuild: m?.crafting_build ?? m?.scmdb_version ?? null,
        dismantleEfficiency: m?.dismantle_efficiency ?? null,
        dismantleTimeSeconds: m?.dismantle_time_seconds ?? null,
        key: `${v.id}:${m?.crafting_build ?? m?.scmdb_version ?? '-'}`,
      };
    });
  }

  listBuilds(): Promise<GameVersionRow[]> {
    return this.rest.rows<GameVersionRow>('game_versions', {
      select: 'id,channel,build,status',
      status: 'eq.complete',
      order: 'id.desc',
      limit: '40',
    });
  }

  currentPatch(): Promise<PuVersionRow | null> {
    return this.pu.getOrLoad('pu', async () => {
      const rows = await this.rest.rows<PuVersionRow>('pu_versions', {
        select: 'version,seen_at',
        order: 'seen_at.desc',
        limit: '1',
      });
      return rows[0] ?? null;
    });
  }

  private snap<T>(build: BuildRef, name: string, table: string, select: string, order: string, extra: Record<string, string> = {}): Promise<T[]> {
    return this.snapshots.getOrLoad(build.key, name, () =>
      this.rest.all<T>(table, {
        select,
        game_version_id: `eq.${build.id}`,
        order,
        ...extra,
      }),
    );
  }

  materials(build: BuildRef): Promise<MaterialRow[]> {
    return this.snap(build, 'materials', 'materials',
      'uuid,name,kind,unit,tier,category,refines_to_uuid,has_ship_mineables,has_ground_vehicle_mineables,has_harvestables,has_fps_mineables,density_g_per_cc,instability,resistance,volatility',
      'name.asc,uuid.asc');
  }

  qualityTiers(build: BuildRef): Promise<QualityTierRow[]> {
    return this.snap(build, 'tiers', 'material_quality_tiers',
      'material_uuid,tier_index,quality_value,bracket_min,bracket_max,kind',
      'material_uuid.asc,tier_index.asc');
  }

  items(build: BuildRef): Promise<ItemRow[]> {
    return this.snap(build, 'items', 'items',
      'uuid,name,class,type,sub_type,grade,rarity,commodity_uuid,size,type_label,sub_type_label',
      'uuid.asc');
  }

  blueprints(build: BuildRef): Promise<BlueprintRow[]> {
    return this.snap(build, 'blueprints', 'blueprints',
      'uuid,key,output_item_uuid,craft_time_seconds,is_available_by_default,unlocking_missions_count,fab_type,fab_subtype,source_state',
      'uuid.asc');
  }

  /** The reward pools one blueprint sits in (073). */
  rewardPools(build: BuildRef, blueprintUuid: string): Promise<RewardPoolRow[]> {
    return this.snapshots.getOrLoad(build.key, `blueprint_reward_pools:${blueprintUuid}`, () =>
      this.rest.all<RewardPoolRow>('blueprint_reward_pools', {
        select: 'blueprint_uuid,pool_name,pool_source,current',
        game_version_id: `eq.${build.id}`,
        blueprint_uuid: `eq.${blueprintUuid}`,
        order: 'pool_name.asc',
      }),
    );
  }

  slots(build: BuildRef): Promise<SlotRow[]> {
    return this.snap(build, 'slots', 'blueprint_slots',
      'blueprint_uuid,ordinal,name',
      'blueprint_uuid.asc,ordinal.asc');
  }

  slotOptions(build: BuildRef): Promise<SlotOptionRow[]> {
    return this.snap(build, 'slot_options', 'blueprint_slot_options',
      'blueprint_uuid,slot_ordinal,ordinal,kind,material_uuid,item_uuid,quantity,min_quality',
      'blueprint_uuid.asc,slot_ordinal.asc,ordinal.asc');
  }

  slotModifiers(build: BuildRef): Promise<SlotModifierRow[]> {
    return this.snap(build, 'slot_modifiers', 'blueprint_slot_modifiers',
      'blueprint_uuid,slot_ordinal,ordinal,property_key,start_quality,end_quality,modifier_at_start,modifier_at_end',
      'blueprint_uuid.asc,slot_ordinal.asc,ordinal.asc');
  }

  craftingProperties(build: BuildRef): Promise<CraftingPropertyRow[]> {
    return this.snap(build, 'crafting_properties', 'crafting_properties',
      'key,name,unit,category', 'key.asc');
  }

  dismantleBlacklist(build: BuildRef): Promise<string[]> {
    return this.snapshots.getOrLoad(build.key, 'blacklist', async () => {
      const rows = await this.rest.all<{ material_uuid: string }>('dismantle_blacklist', {
        select: 'material_uuid',
        game_version_id: `eq.${build.id}`,
        order: 'material_uuid.asc',
      });
      return rows.map((r) => r.material_uuid);
    });
  }

  /** Every dismantle-return row of the snapshot — the inverse index base. */
  dismantleReturnsAll(build: BuildRef): Promise<EdgeRow[]> {
    return this.snap(build, 'dismantle_returns_all', 'blueprint_dismantle_returns',
      'blueprint_uuid,ordinal,kind,material_uuid,item_uuid,quantity,unit',
      'blueprint_uuid.asc,ordinal.asc');
  }

  /** Materials that have at least one mining-location odds row. */
  oddsMaterialUuids(build: BuildRef): Promise<Set<string>> {
    return this.snapshots.getOrLoad(build.key, 'odds_materials', async () => {
      const rows = await this.rest.all<{ material_uuid: string }>(
        'material_location_odds',
        {
          select: 'material_uuid,location_uuid',
          game_version_id: `eq.${build.id}`,
          order: 'material_uuid.asc,location_uuid.asc',
        },
      );
      return new Set(rows.map((r) => r.material_uuid));
    });
  }

  /** Per-blueprint edges (ingredients or dismantle returns). */
  edges(build: BuildRef, blueprintUuid: string, table: 'blueprint_ingredients' | 'blueprint_dismantle_returns'): Promise<EdgeRow[]> {
    return this.snapshots.getOrLoad(build.key, `${table}:${blueprintUuid}`, () =>
      this.rest.all<EdgeRow>(table, {
        select: 'blueprint_uuid,ordinal,kind,material_uuid,item_uuid,quantity,unit',
        game_version_id: `eq.${build.id}`,
        blueprint_uuid: `eq.${blueprintUuid}`,
        order: 'ordinal.asc',
      }),
    );
  }

  vehicles(build: BuildRef): Promise<VehicleRow[]> {
    return this.snap(build, 'vehicles', 'vehicles',
      'uuid,name,slug,manufacturer_name,manufacturer_code,role,career,size_label,production_status,cargo_capacity,crew_min,crew_max',
      'name.asc,uuid.asc');
  }

  /** One hull's ports, in the game's own order (a gun port follows its mount). */
  vehiclePorts(build: BuildRef, vehicleUuid: string): Promise<VehiclePortRow[]> {
    return this.snapshots.getOrLoad(build.key, `ports:${vehicleUuid}`, () =>
      this.rest.all<VehiclePortRow>('vehicle_ports', {
        select: 'ordinal,name,port_type,sub_type,size_min,size_max,editable,equipped_item_uuid,equipped_item_name',
        game_version_id: `eq.${build.id}`,
        vehicle_uuid: `eq.${vehicleUuid}`,
        order: 'ordinal.asc',
      }),
    );
  }

  /** The `base` stat group of a set of items. item_stats is ~70k rows a
   * snapshot, so it is read per component type (cacheName), never whole. */
  baseStats(build: BuildRef, cacheName: string, itemUuids: readonly string[]): Promise<ItemStatRow[]> {
    return this.snapshots.getOrLoad(build.key, `stats:${cacheName}`, async () => {
      const out: ItemStatRow[] = [];
      for (const chunk of inChunks(itemUuids)) {
        out.push(
          ...(await this.rest.all<ItemStatRow>('item_stats', {
            select: 'item_uuid,key,value_num,value_text',
            game_version_id: `eq.${build.id}`,
            grp: 'eq.base',
            item_uuid: inList(chunk),
            order: 'item_uuid.asc,key.asc',
          })),
        );
      }
      return out;
    });
  }

  locations(build: BuildRef): Promise<LocationRow[]> {
    return this.snap(build, 'locations', 'locations',
      'uuid,name,classification,system,parent_name,has_storage',
      'name.asc,uuid.asc');
  }

  amenities(build: BuildRef): Promise<AmenityRow[]> {
    return this.snap(build, 'amenities', 'location_amenities',
      'location_uuid,name', 'location_uuid.asc,name.asc');
  }

  oddsForMaterial(build: BuildRef, materialUuid: string): Promise<OddsRow[]> {
    return this.snapshots.getOrLoad(build.key, `odds:${materialUuid}`, () =>
      this.rest.all<OddsRow>('material_location_odds', {
        select: 'material_uuid,location_uuid,group_probability,relative_probability,quality_min,quality_max',
        game_version_id: `eq.${build.id}`,
        material_uuid: `eq.${materialUuid}`,
        order: 'location_uuid.asc',
      }),
    );
  }

  depositMaterialsFor(build: BuildRef, materialUuid: string): Promise<DepositMaterialRow[]> {
    return this.snapshots.getOrLoad(build.key, `depmat:${materialUuid}`, () =>
      this.rest.all<DepositMaterialRow>('deposit_materials', {
        select: 'deposit_key,ordinal,material_uuid,quality_min,quality_max,quality_mean,min_percentage,max_percentage',
        game_version_id: `eq.${build.id}`,
        material_uuid: `eq.${materialUuid}`,
        order: 'deposit_key.asc,ordinal.asc',
      }),
    );
  }

  deposits(build: BuildRef): Promise<DepositRow[]> {
    return this.snap(build, 'deposits', 'deposits',
      'key,label,cluster_min_size,cluster_max_size,cluster_probability',
      'key.asc');
  }

  depositLocations(build: BuildRef): Promise<DepositLocationRow[]> {
    return this.snap(build, 'deposit_locations', 'deposit_locations',
      'deposit_key,location_uuid', 'deposit_key.asc,location_uuid.asc');
  }

  /** Market estimates are global (not snapshot-scoped) and replaced daily. */
  estimates(commodityUuid: string): Promise<EstimateRow[]> {
    return this.market.getOrLoad(commodityUuid, () =>
      this.rest.all<EstimateRow>('market_price_estimates', {
        select:
          'commodity_uuid,quality,operation,price_per_scu,unit,unit_price,blend_window,game_version,n_reliable,n_unclassified,n_storefront,n_sold_out,n_excluded,spread,unreliable,reason,computed_on,benchmark,benchmark_days,benchmark_patches,lifetime_listings',
        commodity_uuid: `eq.${commodityUuid}`,
        order: 'quality.asc,operation.asc',
      }),
    );
  }
}
