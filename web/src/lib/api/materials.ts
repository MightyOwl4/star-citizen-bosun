/**
 * Materials hooks (feature 002 — DDD term: "Materials" is the player's
 * holdings context). Holdings are user-scoped and span game patches;
 * catalog lookups (names, tiers) stay version-scoped. All writes go
 * through the mock session's user id (lib/session).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/api/paging';
import { queryKeys } from '@/lib/query';
import { currentUserId } from '@/lib/session';
import type { CompositionRow, HoldingRow, QualityTierRow } from '@/types/materials';
import type { EdgeRow, ItemRow, MaterialRow } from '@/types/crafting';
import { tierIndexFor } from '@/lib/quality';

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

export function useHoldings() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.materials.holdings(userId),
    queryFn: (): Promise<HoldingRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('holdings')
          .select(
            'id, user_id, material_uuid, item_uuid, location_uuid, quality, quantity, unit, recorded_build, updated_at',
          )
          .eq('user_id', userId)
          .order('id')
          .range(from, to),
      ),
  });
}

export function useQualityTiers(versionId: number | null, materialUuid: string | null) {
  return useQuery({
    queryKey: queryKeys.crafting.qualityTiers(versionId ?? -1, materialUuid ?? ''),
    enabled: versionId !== null && materialUuid !== null,
    queryFn: async (): Promise<QualityTierRow[]> =>
      unwrap(
        await supabase
          .from('material_quality_tiers')
          .select('material_uuid, tier_index, quality_value, bracket_min, bracket_max, kind')
          .eq('game_version_id', versionId)
          .eq('material_uuid', materialUuid)
          .order('tier_index'),
      ),
  });
}

export function useAllQualityTiers(versionId: number | null) {
  return useQuery({
    queryKey: queryKeys.crafting.allQualityTiers(versionId ?? -1),
    enabled: versionId !== null,
    queryFn: (): Promise<QualityTierRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('material_quality_tiers')
          .select('material_uuid, tier_index, quality_value, bracket_min, bracket_max, kind')
          .eq('game_version_id', versionId)
          .order('material_uuid')
          .order('tier_index')
          .range(from, to),
      ),
  });
}

// ---- item quality composition (002b, "undercover" detail) ----

export function useCompositions() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.materials.compositions(userId),
    queryFn: (): Promise<CompositionRow[]> =>
      fetchAllPages((from, to) =>
        supabase
          .from('holding_compositions')
          .select('holding_id, material_uuid, quality')
          .order('holding_id')
          .order('material_uuid')
          .range(from, to),
      ),
  });
}

export function useSetComposition() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (row: CompositionRow) => {
      unwrap(
        await supabase
          .from('holding_compositions')
          .upsert(row, { onConflict: 'holding_id,material_uuid' })
          .select('holding_id'),
      );
    },
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: queryKeys.materials.compositions(userId) }),
  });
}

export function useDeleteComposition() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ holding_id, material_uuid }: Omit<CompositionRow, 'quality'>) => {
      unwrap(
        await supabase
          .from('holding_compositions')
          .delete()
          .eq('holding_id', holding_id)
          .eq('material_uuid', material_uuid)
          .select('holding_id'),
      );
    },
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: queryKeys.materials.compositions(userId) }),
  });
}

export interface UpsertHoldingInput {
  material_uuid: string | null;
  item_uuid: string | null;
  location_uuid: string;
  quality: number | null;
  quantity: number;
  unit: 'scu' | 'count';
  recorded_build: string;
}

/**
 * Merge-on-entry (FR-008): if a holding with the exact
 * (subject, location, quality) already exists, quantities are summed;
 * otherwise a new row is created. Read-then-write is fine at
 * single-user scale; revisit with a DB function when auth arrives.
 */
export async function upsertHoldingRow(
  userId: string,
  input: UpsertHoldingInput,
): Promise<void> {
  let query = supabase
    .from('holdings')
    .select('id, quantity')
    .eq('user_id', userId)
    .eq('location_uuid', input.location_uuid);
  query =
    input.material_uuid !== null
      ? query.eq('material_uuid', input.material_uuid)
      : query.eq('item_uuid', input.item_uuid);
  query = input.quality === null ? query.is('quality', null) : query.eq('quality', input.quality);
  const existing = unwrap<{ id: number; quantity: number }[]>(await query);

  if (existing.length > 0) {
    unwrap(
      await supabase
        .from('holdings')
        .update({ quantity: Number(existing[0].quantity) + input.quantity })
        .eq('id', existing[0].id)
        .select('id'),
    );
  } else {
    unwrap(
      await supabase
        .from('holdings')
        .insert({ ...input, user_id: userId })
        .select('id'),
    );
  }
}

export function useUpsertHolding() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpsertHoldingInput) => upsertHoldingRow(userId, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.materials.holdings(userId) }),
  });
}

export function useSetHoldingQuantity() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, quantity }: { id: number; quantity: number }) => {
      unwrap(
        await supabase.from('holdings').update({ quantity }).eq('id', id).select('id'),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.materials.holdings(userId) }),
  });
}

export function useDeleteHolding() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      unwrap(await supabase.from('holdings').delete().eq('id', id).select('id'));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.materials.holdings(userId) }),
  });
}

// ---- Crafting Materials aggregation (002b, FR-011) ----

export interface TierCell {
  quantity: number;
  /** the per-material constant for this tier (from synced tiers, or the
   * observed holding value when no tier table covers the material) */
  qualityValue: number | null;
  /** wishlist-reserved amount inside this cell's quantity */
  reserved?: number;
}

export interface CraftingMaterialEntry {
  holdingId: number;
  locationUuid: string;
  quality: number | null;
  quantity: number;
}

export interface CraftingMaterialRow {
  material: MaterialRow;
  group: 'mineral' | 'hand';
  unit: 'scu' | 'count';
  /** index 0–7 by quality bracket; null when nothing held in that tier */
  perTier: (TierCell | null)[];
  /** holdings recorded without a quality */
  unspecified: number;
  total: number;
  /** wishlist-reserved amount inside `total` (any quality) */
  reservedTotal?: number;
  entries: CraftingMaterialEntry[];
}

/**
 * The "do I have THAT?" table: every catalog mineable (ship & hand),
 * quantities per quality tier aggregated across ALL locations
 * (per-location detail rides along in `entries` for on-demand
 * expansion). Gem holdings are item-kind; they join via
 * items.commodity_uuid. Client-side on purpose: all holdings are one
 * cached query and this is O(n) — revisit with a DB aggregate only at
 * multi-user scale.
 */
export function aggregateCraftingMaterials(
  holdings: HoldingRow[],
  materials: MaterialRow[],
  items: ItemRow[],
  tiers: QualityTierRow[],
  /** wishlist reservations per holding id — annotates cells and totals */
  reserved?: Map<number, number>,
): CraftingMaterialRow[] {
  const itemToCommodity = new Map(
    items.filter((i) => i.commodity_uuid).map((i) => [i.uuid, i.commodity_uuid!]),
  );
  const tierValueByMaterial = new Map<string, Map<number, number>>();
  for (const t of tiers) {
    // special tiers (018) live at sentinel indices outside the 0–7
    // bracket columns — keep them out of the per-tier constants
    if (t.kind !== 'gradation') continue;
    const m = tierValueByMaterial.get(t.material_uuid) ?? new Map<number, number>();
    m.set(t.tier_index, t.quality_value);
    tierValueByMaterial.set(t.material_uuid, m);
  }

  // Gem materials are the ones item records point at — they count in
  // units, not SCU.
  const gemMaterials = new Set(itemToCommodity.values());

  // raw ore uuid per refined output — the tier-constant tables are keyed
  // by the RAW ore (deposit data), while rows are the refined forms.
  const rawFor = new Map<string, string>();
  for (const m of materials) {
    if (m.refines_to_uuid) rawFor.set(m.refines_to_uuid, m.uuid);
  }

  // Refinery-byproduct pseudo-commodities carrying the (Mineral) suffix
  // upstream but not manageable crafting materials (user-vetoed).
  const EXCLUDED = ['Inert Materials', 'Mixed Mining'];

  const rows = new Map<string, CraftingMaterialRow>();
  for (const material of materials) {
    if (EXCLUDED.some((x) => material.name.startsWith(x))) continue;
    // The inventory manages REFINED output (bagged raw ore is
    // inaccessible; refinery output is what gets held/screenshotted):
    // the Minerals group rows are refine-targets. Orphan raw ores whose
    // refined counterpart is missing upstream (Jaclium, Saldynium) stand
    // in as themselves until the catalog links them. Harvestable gems
    // are Minerals that neither refine nor are refine-targets.
    const isMineral =
      (rawFor.has(material.uuid) &&
        // refine-targets outside the mineral families (e.g. salvage →
        // Construction Materials (ProcessedGoods)) are not minerals
        ['Metal', 'Mineral', 'Nonmetal'].includes(material.category ?? '')) ||
      (material.kind === 'raw_resource' &&
        material.refines_to_uuid === null &&
        (material.category === 'Ore' || material.category === 'Raw_Minerals'));
    const isHarvest =
      !isMineral &&
      material.category === 'Mineral' &&
      material.refines_to_uuid === null &&
      !rawFor.has(material.uuid);
    if (!isMineral && !isHarvest) continue;
    rows.set(material.uuid, {
      material,
      group: isMineral ? 'mineral' : 'hand',
      unit: !isMineral && gemMaterials.has(material.uuid) ? 'count' : 'scu',
      perTier: Array.from({ length: 8 }, () => null),
      unspecified: 0,
      total: 0,
      entries: [],
    });
  }

  const materialUuidFor = (h: HoldingRow): string | null =>
    h.material_uuid ?? itemToCommodity.get(h.item_uuid ?? '') ?? null;

  for (const h of holdings) {
    const uuid = materialUuidFor(h);
    const row = uuid ? rows.get(uuid) : undefined;
    if (!row) continue;
    const qty = Number(h.quantity);
    const lockedQty = reserved?.get(h.id) ?? 0;
    row.total += qty;
    if (lockedQty > 0) row.reservedTotal = (row.reservedTotal ?? 0) + lockedQty;
    row.entries.push({
      holdingId: h.id,
      locationUuid: h.location_uuid,
      quality: h.quality,
      quantity: qty,
    });
    if (h.quality === null) {
      row.unspecified += qty;
      continue;
    }
    const idx = tierIndexFor(h.quality);
    if (idx === -1) {
      row.unspecified += qty;
      continue;
    }
    const tierSource = rawFor.get(row.material.uuid) ?? row.material.uuid;
    const cell = row.perTier[idx] ?? {
      quantity: 0,
      qualityValue: tierValueByMaterial.get(tierSource)?.get(idx) ?? h.quality,
    };
    cell.quantity += qty;
    if (lockedQty > 0) cell.reserved = (cell.reserved ?? 0) + lockedQty;
    row.perTier[idx] = cell;
  }

  return [...rows.values()].sort(
    (a, b) => a.group.localeCompare(b.group) || a.material.name.localeCompare(b.material.name),
  );
}

export interface HaveNeed {
  edge: EdgeRow;
  /** total on hand for the exact ingredient subject (all qualities) */
  have: number;
  /** additionally on hand as RAW form refinable toward this material */
  refinableRaw: number;
  need: number;
  missing: number;
}

/**
 * The 002→003 contract (FR-003/FR-004): resolve a recipe's ingredient
 * edges against holdings. Pure function — hooks compose it. Raw forms
 * never count toward `have`; they surface separately as refinableRaw
 * via the catalog's raw→refined links.
 */
export function computeHaveNeed(
  edges: EdgeRow[],
  holdings: HoldingRow[],
  materials: MaterialRow[],
  locationUuid: string | null = null,
): HaveNeed[] {
  const scoped = locationUuid
    ? holdings.filter((h) => h.location_uuid === locationUuid)
    : holdings;
  const rawSources = new Map<string, string[]>(); // refined uuid -> raw uuids
  for (const m of materials) {
    if (m.refines_to_uuid) {
      const list = rawSources.get(m.refines_to_uuid) ?? [];
      list.push(m.uuid);
      rawSources.set(m.refines_to_uuid, list);
    }
  }
  const sumFor = (pred: (h: HoldingRow) => boolean) =>
    scoped.filter(pred).reduce((acc, h) => acc + Number(h.quantity), 0);

  return edges.map((edge) => {
    const subject = edge.material_uuid ?? edge.item_uuid!;
    const have =
      edge.kind === 'resource'
        ? sumFor((h) => h.material_uuid === subject)
        : sumFor((h) => h.item_uuid === subject);
    const raws = edge.kind === 'resource' ? (rawSources.get(subject) ?? []) : [];
    const refinableRaw = sumFor((h) => h.material_uuid !== null && raws.includes(h.material_uuid));
    const need = Number(edge.quantity);
    return { edge, have, refinableRaw, need, missing: Math.max(0, need - have) };
  });
}
