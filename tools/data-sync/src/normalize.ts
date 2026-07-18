/**
 * Source records → the relational snapshot for one (channel, build).
 * Stubs for materials/items are built from blueprint payloads alone;
 * enrich() layers detail-endpoint data (images, tier, rarity, kind) on
 * top, so the pipeline works offline (fixtures) and degrades gracefully
 * when detail fetches are skipped.
 */
import type {
  ItemDetail,
  SourceBlueprint,
  SourceCommodity,
  SourceLocation,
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
  image_url: string | null;
}

export interface BlueprintRow {
  uuid: string;
  key: string | null;
  output_item_uuid: string;
  craft_time_seconds: number;
  is_available_by_default: boolean;
  unlocking_missions_count: number;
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
  image_url: string | null;
}

export interface QualityTierRow {
  material_uuid: string;
  tier_index: number;
  quality_value: number;
  bracket_min: number;
  bracket_max: number;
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
        image_url: null,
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
      rows.push({ material_uuid: uuid, tier_index, quality_value, bracket_min, bracket_max });
    }
  }
  return rows.sort(
    (a, b) => a.material_uuid.localeCompare(b.material_uuid) || a.tier_index - b.tier_index,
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
      image_url: pickImage(c.images),
    });
  }
}

export function enrich(snapshot: Snapshot, itemDetails: Map<string, ItemDetail>): void {
  for (const [uuid, detail] of itemDetails) {
    const row = snapshot.items.get(uuid);
    if (!row) continue;
    row.class ??= detail.class_name;
    row.type ??= detail.type;
    row.sub_type ??= detail.sub_type;
    row.rarity = detail.rarity;
    const composition = detail.resource_container?.default_composition ?? [];
    const dominant = [...composition]
      .filter((e) => e.commodity?.uuid)
      .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))[0];
    row.commodity_uuid = dominant?.commodity?.uuid ?? null;
    row.image_url = pickImage(detail.images);
  }
}
