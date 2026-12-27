/**
 * Source records → the relational snapshot for one (channel, build).
 * Stubs for materials/items are built from blueprint payloads alone;
 * enrich() layers detail-endpoint data (images, tier, rarity, kind) on
 * top, so the pipeline works offline (fixtures) and degrades gracefully
 * when detail fetches are skipped.
 */
import { readFileSync } from 'node:fs';
import type {
  ItemDetail,
  SourceBlueprint,
  SourceCommodity,
  SourceLocation,
  SourceVehicle,
  SourceVehiclePort,
} from './source.ts';
import { pickImage } from './source.ts';

export interface MaterialRow {
  uuid: string;
  name: string;
  kind: 'raw_resource' | 'refined' | 'gem' | 'component' | 'unknown';
  unit: 'scu' | 'count';
  tier: string | null;
  /** source taxonomy from the display-name suffix: Ore, Mineral, Metal,
   * Gas, Organic, Vice, … (Ore = ship-mineable, Mineral = harvestable) */
  category: string | null;
  refines_to_uuid: string | null;
  has_ship_mineables: boolean;
  has_ground_vehicle_mineables: boolean;
  has_harvestables: boolean;
  has_fps_mineables: boolean;
  /** mining/scan scalars (003) — null on non-mineables */
  density_g_per_cc: number | null;
  instability: number | null;
  resistance: number | null;
  volatility: number | null;
  volatility_health_decay: number | null;
  signature: number | null;
  image_url: string | null;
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
  /** identity fields from item details (004) */
  size: number | null;
  classifier: string | null;
  type_label: string | null;
  sub_type_label: string | null;
  image_url: string | null;
  /** sniffed from image header bytes during sync (src/images.ts) */
  image_width: number | null;
  image_height: number | null;
  image_mime: string | null;
  /** weapon identity from the detail endpoint (enrich-only, not persisted):
   * FPS "Sniper Rifle"/"Ballistic", ship guns "Ballistic Cannon" */
  weapon_type?: string | null;
  weapon_class?: string | null;
  /** who described this row, when it is not the run's own source (073:
   * a product item a crafting source added ahead of the wiki) */
  source?: string;
}

export interface BlueprintRow {
  uuid: string;
  key: string | null;
  output_item_uuid: string;
  craft_time_seconds: number;
  is_available_by_default: boolean;
  unlocking_missions_count: number;
  /** fab categories from the scmdb source (004) */
  fab_type: string | null;
  fab_subtype: string | null;
  /** 073: does anything in the game still give this blueprint */
  source_state?: SourceState;
  /** 073: an ingredient is not in the Catalog yet */
  incomplete?: boolean;
  /** who listed this blueprint, when it is not the run's own source */
  source?: string;
}

/** now = a current mission (or the game by default) gives it;
 * earlier = it sits in a reward pool no current mission points at;
 * none = no known source */
export type SourceState = 'now' | 'earlier' | 'none';

export interface RewardPoolRow {
  blueprint_uuid: string;
  pool_name: string;
  pool_source: string | null;
  current: boolean;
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

export interface LocationRow {
  uuid: string;
  name: string;
  slug: string | null;
  classification: string | null;
  designation: string | null;
  system: string | null;
  parent_uuid: string | null;
  parent_name: string | null;
  has_resources: boolean;
  /** player inventory storage available (derived from amenities) */
  has_storage: boolean;
  /** in-game QT feature list, sorted (empty unless detail-enriched) */
  amenities: string[];
  image_url: string | null;
}

export interface QualityTierRow {
  material_uuid: string;
  tier_index: number;
  quality_value: number;
  bracket_min: number;
  bracket_max: number;
  /** 'gradation' = the T0–T7 ladder; specials sit outside it (018) */
  kind: 'gradation' | 'dismantle' | 'shop';
}

export interface MaterialLocationOddsRow {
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
  signature: number | null;
  cluster_min_size: number | null;
  cluster_max_size: number | null;
  cluster_min_proximity: number | null;
  cluster_max_proximity: number | null;
  cluster_probability: number | null;
}

export interface DepositMaterialRow {
  deposit_key: string;
  ordinal: number;
  material_uuid: string;
  quality_min: number | null;
  quality_max: number | null;
  quality_mean: number | null;
  quality_stddev: number | null;
  min_percentage: number | null;
  max_percentage: number | null;
  instability: number | null;
  resistance: number | null;
}

export interface DepositLocationRow {
  deposit_key: string;
  location_uuid: string;
}

// ---- crafting rows from the scmdb source (004) ----

export interface CraftingPropertyRow {
  key: string;
  name: string | null;
  unit: string | null;
  category: string | null;
}

export interface BlueprintSlotRow {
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
  start_quality: number | null;
  end_quality: number | null;
  modifier_at_start: number | null;
  modifier_at_end: number | null;
}

export interface CraftingMetaRow {
  scmdb_version: string | null;
  dismantle_efficiency: number | null;
  dismantle_time_seconds: number | null;
  /** 073: the build the crafting describes, and who described it */
  crafting_build?: string | null;
  crafting_source?: string | null;
}

export interface ItemStatRow {
  item_uuid: string;
  grp: string;
  key: string;
  num: number | null;
  text: string | null;
}

export interface Snapshot {
  build: string;
  materials: Map<string, MaterialRow>;
  items: Map<string, ItemRow>;
  blueprints: BlueprintRow[];
  ingredients: EdgeRow[];
  dismantles: EdgeRow[];
  locations: LocationRow[];
  qualityTiers: QualityTierRow[];
  odds: MaterialLocationOddsRow[];
  deposits: DepositRow[];
  depositMaterials: DepositMaterialRow[];
  depositLocations: DepositLocationRow[];
  craftingProperties: CraftingPropertyRow[];
  blueprintSlots: BlueprintSlotRow[];
  slotOptions: SlotOptionRow[];
  slotModifiers: SlotModifierRow[];
  craftingMeta: CraftingMetaRow | null;
  dismantleBlacklist: string[];
  itemStats: ItemStatRow[];
  /** 073: which reward pools hold each blueprint */
  rewardPools: RewardPoolRow[];
  vehicles: VehicleRow[];
  vehiclePorts: VehiclePortRow[];
  vehicleStats: VehicleStatRow[];
  /** module slots on items (027b) */
  itemPorts: ItemPortRow[];
}

export function normalize(build: string, records: SourceBlueprint[]): Snapshot {
  const materials = new Map<string, MaterialRow>();
  const items = new Map<string, ItemRow>();
  const blueprints: BlueprintRow[] = [];
  const ingredients: EdgeRow[] = [];
  const dismantles: EdgeRow[] = [];

  const materialStub = (uuid: string, name: string) => {
    if (!materials.has(uuid)) {
      materials.set(uuid, {
        uuid,
        name,
        kind: 'unknown',
        unit: 'scu',
        tier: null,
        category: null,
        refines_to_uuid: null,
        has_ship_mineables: false,
        has_ground_vehicle_mineables: false,
        has_harvestables: false,
        has_fps_mineables: false,
        density_g_per_cc: null,
        instability: null,
        resistance: null,
        volatility: null,
        volatility_health_decay: null,
        signature: null,
        image_url: null,
      });
    }
  };
  const itemStub = (uuid: string, name: string) => {
    if (!items.has(uuid)) {
      items.set(uuid, {
        uuid,
        name,
        class: null,
        type: null,
        sub_type: null,
        grade: null,
        rarity: null,
        commodity_uuid: null,
        size: null,
        classifier: null,
        type_label: null,
        sub_type_label: null,
        image_url: null,
        image_width: null,
        image_height: null,
        image_mime: null,
      });
    }
  };

  for (const rec of records) {
    itemStub(rec.output.uuid, rec.output.name ?? rec.output_name ?? '(unnamed)');
    const output = items.get(rec.output.uuid)!;
    output.class ??= rec.output.class;
    output.type ??= rec.output.type;
    output.sub_type ??= rec.output.sub_type;
    output.grade ??= rec.output.grade;

    blueprints.push({
      uuid: rec.uuid,
      key: rec.key,
      output_item_uuid: rec.output_item_uuid,
      craft_time_seconds: rec.craft_time_seconds,
      is_available_by_default: rec.is_available_by_default,
      unlocking_missions_count: rec.unlocking_missions_count,
      fab_type: null,
      fab_subtype: null,
    });

    rec.ingredients.forEach((ing, i) => {
      if (ing.kind === 'resource' && ing.resource_type_uuid && ing.quantity_scu !== null) {
        materialStub(ing.resource_type_uuid, ing.name);
        ingredients.push({
          blueprint_uuid: rec.uuid,
          ordinal: i,
          kind: 'resource',
          material_uuid: ing.resource_type_uuid,
          item_uuid: null,
          quantity: ing.quantity_scu,
          unit: 'scu',
        });
      } else if (ing.kind === 'item' && ing.item_uuid && ing.quantity !== null) {
        itemStub(ing.item_uuid, ing.name);
        ingredients.push({
          blueprint_uuid: rec.uuid,
          ordinal: i,
          kind: 'item',
          material_uuid: null,
          item_uuid: ing.item_uuid,
          quantity: ing.quantity,
          unit: 'count',
        });
      } else {
        throw new Error(`blueprint ${rec.uuid}: unclassifiable ingredient "${ing.name}"`);
      }
    });

    rec.dismantle_returns.forEach((ret, i) => {
      if (ret.resource_type_uuid && ret.quantity_scu !== null) {
        materialStub(ret.resource_type_uuid, ret.name);
        dismantles.push({
          blueprint_uuid: rec.uuid,
          ordinal: i,
          kind: 'resource',
          material_uuid: ret.resource_type_uuid,
          item_uuid: null,
          quantity: ret.quantity_scu,
          unit: 'scu',
        });
      } else if (ret.item_uuid && ret.quantity !== null) {
        itemStub(ret.item_uuid, ret.name);
        dismantles.push({
          blueprint_uuid: rec.uuid,
          ordinal: i,
          kind: 'item',
          material_uuid: null,
          item_uuid: ret.item_uuid,
          quantity: ret.quantity,
          unit: 'count',
        });
      }
      // else: empty/malformed return — droppable, it is a bonus stat
    });
  }

  return {
    build,
    materials,
    items,
    blueprints,
    ingredients,
    dismantles,
    locations: [],
    qualityTiers: [],
    odds: [],
    deposits: [],
    depositMaterials: [],
    depositLocations: [],
    craftingProperties: [],
    blueprintSlots: [],
    slotOptions: [],
    slotModifiers: [],
    craftingMeta: null,
    dismantleBlacklist: [],
    itemStats: [],
    rewardPools: [],
    vehicles: [],
    vehiclePorts: [],
    itemPorts: [],
    vehicleStats: [],
  };
}

// In-game quality (0–1000) quantization brackets. Game constants,
// user-supplied 2026-07-18 and verified against source data: every ore
// has exactly one constant quality value inside each bracket.
export const QUALITY_BRACKETS: ReadonlyArray<readonly [number, number]> = [
  [0, 399],
  [400, 599],
  [600, 699],
  [700, 799],
  [800, 899],
  [900, 949],
  [950, 998],
  [999, 1000],
];

/**
 * Union each material's quality_quantized_values across every deposit
 * composition in every commodity detail, then assign bracket indices.
 * A value outside all brackets, or two distinct values in one bracket
 * for the same material, violates the game's quantization model — fail
 * loudly rather than store a broken table.
 */
export function extractQualityTiers(catalog: SourceCommodity[]): QualityTierRow[] {
  const byMaterial = new Map<string, Set<number>>();
  for (const c of catalog) {
    for (const loc of c.locations) {
      for (const res of loc.resources) {
        for (const m of res.materials) {
          if (!m.uuid || m.quality_quantized_values.length === 0) continue;
          const set = byMaterial.get(m.uuid) ?? new Set<number>();
          m.quality_quantized_values.forEach((v) => set.add(v));
          byMaterial.set(m.uuid, set);
        }
      }
    }
  }
  const rows: QualityTierRow[] = [];
  for (const [uuid, values] of byMaterial) {
    const perBracket = new Map<number, number>();
    for (const value of values) {
      const idx = QUALITY_BRACKETS.findIndex(([lo, hi]) => value >= lo && value <= hi);
      if (idx === -1) throw new Error(`material ${uuid}: quality ${value} fits no bracket`);
      const existing = perBracket.get(idx);
      if (existing !== undefined && existing !== value) {
        throw new Error(
          `material ${uuid}: bracket ${idx} has two values (${existing}, ${value})`,
        );
      }
      perBracket.set(idx, value);
    }
    for (const [tier_index, quality_value] of perBracket) {
      const [bracket_min, bracket_max] = QUALITY_BRACKETS[tier_index];
      rows.push({
        material_uuid: uuid,
        tier_index,
        quality_value,
        bracket_min,
        bracket_max,
        kind: 'gradation',
      });
    }
  }
  return rows.sort(
    (a, b) => a.material_uuid.localeCompare(b.material_uuid) || a.tier_index - b.tier_index,
  );
}

// Special quality tiers (018) — sentinel indices beside the gradation.
export const DISMANTLE_TIER_INDEX = -1;
export const DISMANTLE_QUALITY = 500;
export const SHOP_TIER_INDEX = -2;
export const SHOP_QUALITY = 0;

/**
 * Special quality tiers (018): q500 — materials returned by
 * dismantling SHOP/LOOT items (crafted items return their input
 * qualities, field-verified 2026-08-16) — and q0 — shop/hauling/quest
 * commodity stock. The wiki's dismantle_returns already subtract
 * CIG's dismantle blacklist, so the q500-capable set is simply the
 * union of resource-kind returns; the scmdb blacklist cross-check
 * only surfaces feed contradictions (warn, keep the row — the wiki is
 * the authority). q0 goes to every catalog commodity, deliberately
 * including untiered gatherables, which then exist only at q0.
 */
export function extractSpecialQualityTiers(
  snapshot: Snapshot,
  catalogUuids: Iterable<string>,
): { dismantle: number; shop: number; blacklistOverlap: number } {
  const blacklist = new Set(snapshot.dismantleBlacklist);
  let blacklistOverlap = 0;

  const dismantleUuids = [
    ...new Set(
      snapshot.dismantles
        .filter((e) => e.kind === 'resource' && e.material_uuid !== null)
        .map((e) => e.material_uuid!),
    ),
  ].sort();
  for (const uuid of dismantleUuids) {
    if (blacklist.has(uuid)) {
      const name = snapshot.materials.get(uuid)?.name ?? uuid;
      console.warn(
        `[normalize] "${name}" is in dismantle returns AND on the dismantle blacklist — keeping the q500 tier (wiki is the authority)`,
      );
      blacklistOverlap += 1;
    }
    snapshot.qualityTiers.push({
      material_uuid: uuid,
      tier_index: DISMANTLE_TIER_INDEX,
      quality_value: DISMANTLE_QUALITY,
      bracket_min: DISMANTLE_QUALITY,
      bracket_max: DISMANTLE_QUALITY,
      kind: 'dismantle',
    });
  }

  const shopUuids = [...new Set(catalogUuids)]
    .filter((uuid) => snapshot.materials.has(uuid))
    .sort();
  for (const uuid of shopUuids) {
    snapshot.qualityTiers.push({
      material_uuid: uuid,
      tier_index: SHOP_TIER_INDEX,
      quality_value: SHOP_QUALITY,
      bracket_min: SHOP_QUALITY,
      bracket_max: SHOP_QUALITY,
      kind: 'shop',
    });
  }

  return { dismantle: dismantleUuids.length, shop: shopUuids.length, blacklistOverlap };
}

// Detail fetches are pointless for these — they never carry amenities.
const AMENITY_SKIP_CLASSIFICATIONS = new Set(['Asteroid', 'Anomaly', 'Nav. Point']);

/** Worth a detail fetch for amenities (stations, cities, outposts, …). */
export function isAmenityCandidate(rec: SourceLocation): boolean {
  const cls = rec.type?.classification ?? rec.type?.name ?? '';
  return !AMENITY_SKIP_CLASSIFICATIONS.has(cls);
}

/**
 * Primary residences (shared/vocab/residences.json): the game's
 * post-patch home locations store everything by definition, so they
 * are storage even when the wiki carries no amenities for them (the
 * Nyx People's Service Stations, 2026-08-26).
 */
const RESIDENCE_NAMES: ReadonlySet<string> = new Set(
  (
    JSON.parse(
      readFileSync(new URL('../../../shared/vocab/residences.json', import.meta.url), 'utf8'),
    ) as { residences: Array<{ name: string }> }
  ).residences.map((r) => r.name),
);

/**
 * The in-game QT feature list is the storage tell (user 2026-07-19):
 * hangars, landing pads, garages, and freight elevators / loading docks
 * mark locations where player inventory can actually live. Shops or a
 * clinic alone do not. Curation fills the wiki's gaps: a residence is
 * storage regardless of what the amenity list says.
 */
function hasStorage(name: string, amenities: string[]): boolean {
  return (
    RESIDENCE_NAMES.has(name) ||
    amenities.some(
      (a) =>
        a.startsWith('Hangar') ||
        a.startsWith('Landing Pad') ||
        a === 'Garage' ||
        a.startsWith('Commodity Trading -'),
    )
  );
}

/**
 * Source locations → rows. Scrubs the source's placeholder parents and
 * dedupes by uuid — the source list contains duplicates (observed in
 * 4.9.0 live data), and page contents can drift during a paginated pull.
 */
export function normalizeLocations(records: SourceLocation[]): LocationRow[] {
  const byUuid = new Map<string, SourceLocation>();
  for (const rec of records) byUuid.set(rec.uuid, rec);
  return [...byUuid.values()].map((rec) => {
    const parentBroken =
      !rec.parent?.uuid || (rec.parent.name ?? '').includes('UNINITIALIZED');
    const amenities = rec.amenities.map((a) => a.name).sort();
    return {
      uuid: rec.uuid,
      name: rec.name,
      slug: rec.slug,
      classification: rec.type?.classification ?? rec.type?.name ?? null,
      designation: rec.designation,
      system: rec.system,
      parent_uuid: parentBroken ? null : rec.parent!.uuid,
      parent_name: parentBroken ? null : rec.parent!.name,
      has_resources: rec.has_resources,
      has_storage: hasStorage(rec.name, amenities),
      amenities,
      image_url: pickImage(rec.images),
    };
  });
}

/**
 * Category from the display-name suffix taxonomy. The last parenthetical
 * wins ("Carinite (Pure) (Mineral)" → Mineral), with the raw-ore wrapper
 * normalized ("Agricium (Ore) (UnrefinedOres)" → Ore).
 */
export function materialCategory(displayName: string | null): string | null {
  if (!displayName) return null;
  const matches = [...displayName.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]);
  if (matches.length === 0) return null;
  let last = matches[matches.length - 1];
  if (last === 'UnrefinedOres') last = matches.length > 1 ? matches[matches.length - 2] : 'Ore';
  return last;
}

/**
 * Fold the full commodity catalog into the snapshot's materials: raw
 * ores AND refined forms (user requirement 2026-07-18 — raw Aluminum is
 * sellable unrefined), linked via refined_version. Kind derivation:
 * mineable/harvestable → raw_resource; targets of a refined_version
 * link or blueprint-consumed commodities → refined; rest → unknown.
 */
export function applyCommodityCatalog(
  snapshot: Snapshot,
  catalog: SourceCommodity[],
): void {
  const consumed = new Set(snapshot.materials.keys());
  const refinedTargets = new Set(
    catalog.map((c) => c.refined_version?.uuid).filter((u): u is string => !!u),
  );
  for (const c of catalog) {
    const raw = c.is_mineable || c.kind === 'mineable' || c.kind === 'harvestable';
    const kind: MaterialRow['kind'] = raw
      ? 'raw_resource'
      : c.raw_versions.length > 0 || refinedTargets.has(c.uuid) || consumed.has(c.uuid)
        ? 'refined'
        : 'unknown';
    snapshot.materials.set(c.uuid, {
      uuid: c.uuid,
      name: c.display_name ?? c.name,
      kind,
      unit: 'scu',
      tier: c.tier === null ? null : String(c.tier),
      category: materialCategory(c.display_name),
      refines_to_uuid: c.refined_version?.uuid ?? null,
      has_ship_mineables: c.has_ship_mineables,
      has_ground_vehicle_mineables: c.has_ground_vehicle_mineables,
      has_harvestables: c.has_harvestables,
      has_fps_mineables: c.has_fps_mineables,
      density_g_per_cc: c.density_g_per_cc,
      instability: c.instability,
      resistance: c.resistance,
      volatility: c.volatility,
      volatility_health_decay: c.volatility_health_decay_per_second,
      signature: c.signature,
      image_url: pickImage(c.images),
    });
  }
}

/**
 * Mining data (003) from the commodity details' locations[] trees:
 * per-(material, location) spawn odds and the deposit (rock archetype)
 * catalog. Deposits dedupe by key across commodities (first record
 * wins — the same rock appears in every constituent's detail). Rows
 * pointing at locations/materials absent from the snapshot are dropped
 * and counted, never emitted dangling.
 */
export function extractMiningData(
  snapshot: Snapshot,
  catalog: SourceCommodity[],
): { droppedLocations: number; droppedMaterials: number } {
  const knownLocations = new Set(snapshot.locations.map((l) => l.uuid));
  const oddsByKey = new Map<string, MaterialLocationOddsRow>();
  const deposits = new Map<string, DepositRow>();
  const depositMaterials: DepositMaterialRow[] = [];
  const depositLocations = new Map<string, DepositLocationRow>();
  let droppedLocations = 0;
  let droppedMaterials = 0;

  for (const c of catalog) {
    for (const loc of c.locations) {
      if (!loc.uuid) continue;
      if (!knownLocations.has(loc.uuid)) {
        droppedLocations += 1;
        continue;
      }
      oddsByKey.set(`${c.uuid}${FIELD_SEP}${loc.uuid}`, {
        material_uuid: c.uuid,
        location_uuid: loc.uuid,
        group_probability: loc.group_probability,
        relative_probability: loc.relative_probability,
        quality_min: loc.quality_min,
        quality_max: loc.quality_max,
      });
      for (const res of loc.resources) {
        if (!res.key) continue;
        depositLocations.set(`${res.key}${FIELD_SEP}${loc.uuid}`, {
          deposit_key: res.key,
          location_uuid: loc.uuid,
        });
        if (deposits.has(res.key)) continue;
        deposits.set(res.key, {
          key: res.key,
          label: res.label,
          signature: res.signature,
          cluster_min_size: res.clustering?.min_size ?? null,
          cluster_max_size: res.clustering?.max_size ?? null,
          cluster_min_proximity: res.clustering?.min_proximity ?? null,
          cluster_max_proximity: res.clustering?.max_proximity ?? null,
          cluster_probability: res.clustering?.probability ?? null,
        });
        res.materials.forEach((m, ordinal) => {
          if (!m.uuid) return;
          if (!snapshot.materials.has(m.uuid)) {
            droppedMaterials += 1;
            return;
          }
          depositMaterials.push({
            deposit_key: res.key!,
            ordinal,
            material_uuid: m.uuid,
            quality_min: m.quality_min,
            quality_max: m.quality_max,
            quality_mean: m.quality_mean,
            quality_stddev: m.quality_stddev,
            min_percentage: m.min_percentage,
            max_percentage: m.max_percentage,
            instability: m.instability,
            resistance: m.resistance,
          });
        });
      }
    }
  }

  snapshot.odds = [...oddsByKey.values()];
  snapshot.deposits = [...deposits.values()];
  snapshot.depositMaterials = depositMaterials;
  snapshot.depositLocations = [...depositLocations.values()];
  return { droppedLocations, droppedMaterials };
}

// Map-key separator for composite keys (uuids/keys never contain it).
const FIELD_SEP = '|';

// ---- item taxonomy ETL ---------------------------------------------
// The wiki's identity fields mix axes: "Torso (Armor)" as the type with
// "Heavy" as the subtype pollutes the type filter with per-piece values.
// Re-derive a uniform {type_label, sub_type_label, classifier} where
// type_label is a broad bucket (Armor, Clothing, Weapon, Ship Component,
// Misc), sub_type_label the piece within it, and classifier the class
// axis (armor weight, FPS weapon size, component Civilian/Military/…).

const ARMOR_PIECE: Record<string, string> = {
  Char_Armor_Arms: 'Arms',
  Char_Armor_Backpack: 'Backpack',
  Char_Armor_Helmet: 'Helmet',
  Char_Armor_Legs: 'Legs',
  Char_Armor_Torso: 'Torso',
  Char_Armor_Undersuit: 'Undersuit',
};
// armor weight from the raw sub_type; anything else there ("Personal",
// "Helmet", "UNDEFINED") is upstream noise, not a class
const ARMOR_CLASS: Record<string, string> = {
  Heavy: 'Heavy',
  Medium: 'Medium',
  Light: 'Light',
  LightArmor: 'Light',
};
const CLOTHING_PIECE: Record<string, string> = {
  Char_Clothing_Feet: 'Shoes',
  Char_Clothing_Legs: 'Legs',
  Char_Clothing_Torso_0: 'Shirt',
  Char_Clothing_Torso_1: 'Jacket',
};
// ship-gun wiki type "Ballistic Cannon" bundles both axes — split the
// leading damage flavor into the class, the rest becomes the subtype
const GUN_CLASS_PREFIX =
  /^(Ballistic|Laser|Distortion|Neutron|Plasma|Tachyon|Electron|EMP)\s+(.+)$/;
const SHIP_COMPONENT: Record<string, string> = {
  Cargo: 'Cargo',
  Cooler: 'Cooler',
  DockingCollar: 'Docking Collar',
  PowerPlant: 'Power Plant',
  QuantumDrive: 'Quantum Drive',
  Radar: 'Radar',
  SalvageHead: 'Salvage Head',
  SalvageModifier: 'Salvage Modifier',
  Shield: 'Shield',
  TractorBeam: 'Tractor Beam',
};

const clean = (v: string | null): string | null =>
  v && v !== 'UNDEFINED' ? v : null;
/** "MidRangeRadar" → "Mid Range Radar" for unmapped camel-case values */
const unCamel = (v: string): string => v.replace(/(?<=[a-z])(?=[A-Z])/g, ' ');

/**
 * Rewrite each item's display taxonomy in place. Items whose raw type
 * isn't recognized keep their wiki-provided labels; returns those types
 * with counts so the sync log surfaces vocabulary drift.
 */
export function classifyItems(snapshot: Snapshot): Map<string, number> {
  const unmapped = new Map<string, number>();
  for (const row of snapshot.items.values()) {
    // in-game grades are letters (A best); numeric values are blueprint
    // stubs that survive when the detail endpoint has no grade
    if (row.grade && !/^[A-Z]$/.test(row.grade)) row.grade = null;
    const t = row.type;
    if (!t) continue;
    const subType = clean(row.sub_type);
    if (t in ARMOR_PIECE) {
      row.type_label = 'Armor';
      row.sub_type_label = ARMOR_PIECE[t];
      row.classifier = subType ? (ARMOR_CLASS[subType] ?? null) : null;
    } else if (t in CLOTHING_PIECE) {
      row.type_label = 'Clothing';
      row.sub_type_label = CLOTHING_PIECE[t];
      row.classifier = null;
    } else if (t === 'WeaponPersonal') {
      // the only Weapon bucket: FPS weapons, identified by the wiki's
      // personal_weapon section ("Sniper Rifle" / "Ballistic")
      row.type_label = 'Weapon';
      row.sub_type_label = clean(row.weapon_type ?? null);
      // upstream mixes "Laser" with "Energy (Laser)" — collapse to the flavor
      row.classifier =
        clean(row.weapon_class ?? null)?.replace(/^Energy \((.+)\)$/, '$1') ?? null;
    } else if (t === 'WeaponAttachment') {
      // FPS accessories; sub_type names the kind (magazines, sights,
      // barrels, underbarrels — the full set since the 035 catalog pass)
      row.type_label = 'Weapon';
      row.sub_type_label = subType ? unCamel(subType) : 'Attachment';
      row.classifier = null;
    } else if (t === 'WeaponGun') {
      row.type_label = 'Ship Component';
      const m = row.weapon_type?.match(GUN_CLASS_PREFIX);
      row.sub_type_label = m ? m[2] : (clean(row.weapon_type ?? null) ?? 'Ship Gun');
      row.classifier = m ? m[1] : null;
    } else if (t === 'WeaponMining') {
      row.type_label = 'Ship Component';
      row.sub_type_label = clean(row.weapon_type ?? null) ?? 'Mining Laser';
      row.classifier = null;
    } else if (t in SHIP_COMPONENT) {
      row.type_label = 'Ship Component';
      row.sub_type_label = SHIP_COMPONENT[t];
      row.classifier = clean(row.classifier); // Civilian/Military/… kept
    } else if (t === 'Gadget') {
      // FPS utility tools (mining/salvage handhelds, 035)
      row.type_label = 'Gadget';
      row.sub_type_label = subType ? unCamel(subType) : null;
      row.classifier = clean(row.classifier);
    } else if (t === 'Misc') {
      row.type_label = 'Misc';
      row.sub_type_label = subType ? unCamel(subType) : null;
      row.classifier = clean(row.classifier);
    } else {
      unmapped.set(t, (unmapped.get(t) ?? 0) + 1);
    }
  }
  return unmapped;
}

/** Types the loadouts can equip — the catalog pass pulls every item of
 * these types so the "game library" is complete. Ship components since
 * 027; FPS gear since 035 (Locker) — the blueprint pass only ever saw
 * craftable gear, which missed every sight, barrel, gadget and knife
 * and roughly half the armor catalog. */
export const CATALOG_ITEM_TYPES: readonly string[] = [
  'Shield', 'Cooler', 'PowerPlant', 'QuantumDrive', 'Radar', 'WeaponGun',
  'WeaponMining', 'MiningModifier', 'JumpDrive', 'QuantumInterdictionGenerator',
  'Char_Armor_Helmet', 'Char_Armor_Torso', 'Char_Armor_Arms', 'Char_Armor_Legs',
  'Char_Armor_Undersuit', 'Char_Armor_Backpack', 'WeaponPersonal',
  'WeaponAttachment', 'Gadget',
];

/** a slot on an item (027b): a mining laser's module ports */
export interface ItemPortRow {
  item_uuid: string;
  ordinal: number;
  name: string;
  port_type: string | null;
  sub_type: string | null;
  size_min: number | null;
  size_max: number | null;
  editable: boolean;
}

/** typed ports of the given item payloads, in payload order */
export function extractItemPorts(records: ItemDetail[]): ItemPortRow[] {
  const out: ItemPortRow[] = [];
  for (const d of records) {
    let i = 0;
    for (const p of d.ports) {
      if (!p.type) continue;
      out.push({
        item_uuid: d.uuid,
        ordinal: i++,
        name: p.name,
        port_type: p.type,
        sub_type: p.sub_type,
        size_min: p.sizes?.min ?? null,
        size_max: p.sizes?.max ?? null,
        editable: p.editable,
      });
    }
  }
  return out;
}

/**
 * Catalog items (027): add every listed item the blueprint pass never
 * saw — bought, looted or stock components with no recipe. Existing
 * rows are left alone (the blueprint/enrich path owns them). Returns
 * the uuids added so the enrich stage can skip them.
 */
export function mergeCatalogItems(snapshot: Snapshot, records: ItemDetail[]): Set<string> {
  const added = new Set<string>();
  for (const detail of records) {
    if (snapshot.items.has(detail.uuid)) continue;
    const row: ItemRow = {
      uuid: detail.uuid,
      name: detail.name,
      class: null, type: null, sub_type: null, grade: null, rarity: null,
      commodity_uuid: null, size: null, classifier: null, type_label: null,
      sub_type_label: null, image_url: null, image_width: null, image_height: null,
      image_mime: null,
    };
    applyItemDetail(row, detail);
    snapshot.items.set(detail.uuid, row);
    added.add(detail.uuid);
  }
  return added;
}

function applyItemDetail(row: ItemRow, detail: ItemDetail): void {
    row.class ??= detail.class_name;
    row.type ??= detail.type;
    row.sub_type ??= detail.sub_type;
    row.rarity = detail.rarity;
    // detail values WIN over blueprint-payload stubs (004): the detail
    // grade is the in-game letter; blueprint grades are numeric junk
    if (detail.grade !== null) row.grade = String(detail.grade);
    row.size = detail.size;
    row.classifier = detail.class;
    row.type_label = detail.type_label;
    row.sub_type_label = detail.sub_type_label;
    row.weapon_type = detail.personal_weapon?.type ?? detail.vehicle_weapon?.type ?? null;
    row.weapon_class = detail.personal_weapon?.class ?? null;
    const composition = detail.resource_container?.default_composition ?? [];
    const dominant = [...composition]
      .filter((e) => e.commodity?.uuid)
      .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))[0];
    row.commodity_uuid = dominant?.commodity?.uuid ?? null;
    row.image_url = pickImage(detail.images);
}

export function enrich(snapshot: Snapshot, itemDetails: Map<string, ItemDetail>): void {
  for (const [uuid, detail] of itemDetails) {
    const row = snapshot.items.get(uuid);
    if (!row) continue;
    applyItemDetail(row, detail);
  }
}

// ---- vehicles (013) -------------------------------------------------

export interface VehicleRow {
  uuid: string;
  name: string;
  slug: string | null;
  class_name: string | null;
  manufacturer_name: string | null;
  manufacturer_code: string | null;
  role: string | null;
  career: string | null;
  size_label: string | null;
  size_class: number | null;
  production_status: string | null;
  is_spaceship: boolean;
  cargo_capacity: number | null;
  personal_inventory_scu: number | null;
  crew_min: number | null;
  crew_max: number | null;
  health: number | null;
  shield_hp: number | null;
  speed_scm: number | null;
  speed_max: number | null;
  mass: number | null;
  insurance_claim_time: number | null;
  insurance_expedite_time: number | null;
  insurance_expedite_cost: number | null;
  msrp: number | null;
  image_url: string | null;
}

export interface VehiclePortRow {
  vehicle_uuid: string;
  /** pre-order position in the flattened port tree */
  ordinal: number;
  /** the enclosing port's ordinal (a gun under its gimbal); null at the top */
  parent_ordinal: number | null;
  depth: number;
  name: string;
  port_type: string | null;
  sub_type: string | null;
  size_min: number | null;
  size_max: number | null;
  editable: boolean;
  equipped_item_uuid: string | null;
  equipped_item_name: string | null;
}

export interface VehicleStatRow {
  vehicle_uuid: string;
  grp: string;
  key: string;
  num: number | null;
  text: string | null;
}

const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

/**
 * Flatten a stat block to (grp, dotted-key, value) leaves. Arrays are
 * skipped (thruster/weapon lists are loadout-stage concerns); nested
 * objects join their path with dots (shield → resistance.physical.minimum).
 */
function flattenStatBlock(
  vehicleUuid: string,
  grp: string,
  value: unknown,
  path: string[],
  out: VehicleStatRow[],
): void {
  if (value === null || value === undefined || Array.isArray(value)) return;
  if (typeof value === 'number') {
    if (Number.isFinite(value)) {
      out.push({ vehicle_uuid: vehicleUuid, grp, key: path.join('.'), num: value, text: null });
    }
    return;
  }
  if (typeof value === 'string') {
    out.push({ vehicle_uuid: vehicleUuid, grp, key: path.join('.'), num: null, text: value });
    return;
  }
  if (typeof value === 'boolean') {
    out.push({ vehicle_uuid: vehicleUuid, grp, key: path.join('.'), num: value ? 1 : 0, text: null });
    return;
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      flattenStatBlock(vehicleUuid, grp, v, [...path, k], out);
    }
  }
}

const VEHICLE_STAT_GROUPS = [
  'sizes', 'emission', 'speed', 'agility', 'afterburner',
  'shield', 'fuel', 'quantum', 'weaponry', 'seating',
] as const;

export function normalizeVehicles(records: SourceVehicle[]): {
  vehicles: VehicleRow[];
  ports: VehiclePortRow[];
  stats: VehicleStatRow[];
} {
  const byUuid = new Map<string, SourceVehicle>();
  for (const rec of records) byUuid.set(rec.uuid, rec);

  const vehicles: VehicleRow[] = [];
  const ports: VehiclePortRow[] = [];
  const stats: VehicleStatRow[] = [];
  for (const rec of byUuid.values()) {
    const speed = (rec.speed ?? {}) as Record<string, unknown>;
    vehicles.push({
      uuid: rec.uuid,
      name: rec.name,
      slug: rec.slug,
      class_name: rec.class_name,
      manufacturer_name: rec.manufacturer?.name ?? null,
      manufacturer_code: rec.manufacturer?.code ?? null,
      role: rec.role,
      career: rec.career,
      size_label: rec.size?.en_EN ?? null,
      size_class: rec.size_class,
      production_status: rec.production_status?.en_EN ?? null,
      is_spaceship: rec.is_spaceship,
      cargo_capacity: rec.cargo_capacity,
      personal_inventory_scu:
        rec.vehicle_inventory === null
          ? null
          : Math.round(rec.vehicle_inventory / 10_000) / 100,
      crew_min: rec.crew?.min ?? null,
      crew_max: rec.crew?.max ?? null,
      health: rec.health,
      shield_hp: rec.shield_hp,
      speed_scm: num(speed.scm),
      speed_max: num(speed.max),
      mass: rec.mass_total,
      insurance_claim_time: rec.insurance?.claim_time ?? null,
      insurance_expedite_time: rec.insurance?.expedite_time ?? null,
      insurance_expedite_cost: rec.insurance?.expedite_cost ?? null,
      msrp: rec.msrp,
      image_url: pickImage(rec.images),
    });
    // flatten the tree pre-order (027b); untyped bone ports (a laser's
    // consumable slots on the vehicle side) are skipped — the item
    // carries those as item_ports
    let ordinal = 0;
    const walk = (p: SourceVehiclePort, parent: number | null, depth: number): void => {
      const mine = ordinal++;
      ports.push({
        vehicle_uuid: rec.uuid,
        ordinal: mine,
        parent_ordinal: parent,
        depth,
        name: p.name,
        port_type: p.type,
        sub_type: p.sub_type,
        size_min: p.sizes?.min ?? null,
        size_max: p.sizes?.max ?? null,
        editable: p.editable,
        equipped_item_uuid: p.equipped_item_uuid,
        equipped_item_name: p.equipped_item?.name ?? null,
      });
      for (const c of p.ports) if (c.type) walk(c, mine, depth + 1);
    };
    for (const p of rec.ports) walk(p, null, 0);
    for (const grp of VEHICLE_STAT_GROUPS) {
      flattenStatBlock(rec.uuid, grp, rec[grp], [], stats);
    }
  }
  return { vehicles, ports, stats };
}
