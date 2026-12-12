/**
 * Materials hooks (feature 002 — DDD term: "Materials" is the player's
 * holdings context). Holdings are user-scoped and span game patches;
 * catalog lookups (names, tiers) stay version-scoped. All writes go
 * through the mock session's user id (lib/session).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase/client';
import { fetchAllPages } from '@/lib/api/paging';
import { holdingsChanged } from '@/lib/api/holdingsMutations';
import { withChannel } from '@/lib/api/channel';
import { queryKeys } from '@/lib/query';
import { currentUserId, isSignedIn } from '@/lib/session';
import type { CompositionRow, HoldingRow, QualityTierRow } from '@/types/materials';
import type { EdgeRow, ItemRow, MaterialRow } from '@/types/crafting';
import { freeOfHolding, type BoxRowsByHolding, type FreeSplit } from '@/lib/freeOf';
import { craftingFamilyFor, isShopRefined, rawForMap } from '@/lib/materialFamily';
import { tierIndexFor } from '@/lib/quality';
import { SHOP_QUALITY } from '@/lib/specialTiers';
import { round3 } from '@/lib/quantity';

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

export function useHoldings() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.materials.holdings(userId),
    // a visitor has no shelf (the open crafting pages mount this too)
    enabled: isSignedIn(),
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
 * otherwise a new row is created. One atomic upsert_holding() call
 * (00042) — the sum happens server-side in numeric, so concurrent
 * devices can't double-write and floats can't drift.
 */
export function useUpsertHolding() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpsertHoldingInput) => {
      const { error } = await withChannel(supabase.rpc('upsert_holding', {
        p_material_uuid: input.material_uuid,
        p_item_uuid: input.item_uuid,
        p_location_uuid: input.location_uuid,
        p_quality: input.quality,
        p_quantity: round3(input.quantity),
        p_unit: input.unit,
        p_recorded_build: input.recorded_build,
      }), { channel: 'added' });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => holdingsChanged(qc, userId),
  });
}

/** the one edit (030): quantity, and quality for material rows — a
 * quality change merges into the row already at that key */
export function useSetHolding() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, quantity, quality }: { id: number; quantity: number; quality?: number | null }) => {
      const { error } = await supabase.rpc('set_holding', {
        p_id: id,
        p_quantity: round3(quantity),
        p_quality: quality ?? null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => holdingsChanged(qc, userId),
  });
}

export function useSetHoldingQuantity() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, quantity }: { id: number; quantity: number }) => {
      unwrap(
        await supabase
          .from('holdings')
          .update({ quantity: round3(quantity) })
          .eq('id', id)
          .select('id'),
      );
    },
    onSuccess: () => holdingsChanged(qc, userId),
  });
}

export function useDeleteHolding() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      unwrap(await withChannel(supabase.from('holdings').delete().eq('id', id).select('id'), { channel: 'deleted' }));
    },
    onSuccess: () => {
      holdingsChanged(qc, userId);
      // 030: a linked unit's port is emptied by the DB trigger
      void qc.invalidateQueries({ queryKey: ['fleet', userId] });
    },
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
  /** the HARD part of `reserved`: pledged or org custody — not free
   * to spend without withdrawing the promise first */
  hardReserved?: number;
  /** 043: stock sitting in a box a lock pins — neither claimed nor
   * free; the honest reason free is below quantity − reserved. Not
   * drawn on the cell (the lock line stays short); the claims dialog
   * behind the lock shows it per holding */
  bound?: number;
}

/** 043: what the plans say about one holding — the exact claims and
 * the box-aware split they produce (the claims dialog's row) */
export interface HoldingClaim {
  /** the sum of the exact claims on the holding */
  locked: number;
  /** the HARD part of `locked` (pledged / org custody) */
  hard: number;
  /** freeOf's answer: free, bound, and the boxes that may leave / must stay */
  split: FreeSplit;
}

export interface CraftingMaterialEntry {
  holdingId: number;
  locationUuid: string;
  quality: number | null;
  quantity: number;
  /** present when a plan claims any of this holding */
  claim?: HoldingClaim;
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
  /** the HARD part of `reservedTotal`: pledged or org custody */
  hardTotal?: number;
  /** 043: the box-bound part of `total` (see TierCell.bound) */
  boundTotal?: number;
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
  /** the hard subset of `reserved` (pledges + custody) — rides along
   * as its own annotation so the UI can shout where it must */
  hard?: Map<number, number>,
  /** 043: box rows per holding — with `reserved`, the lock is asked
   * of the boxes and the surplus they pin becomes `bound` */
  boxes?: BoxRowsByHolding,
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

  const rawFor = rawForMap(materials);

  const rows = new Map<string, CraftingMaterialRow>();
  for (const material of materials) {
    // one shared gate with Commodities (023): family null means "not a
    // crafting material" — those rows live on the Commodities shelf
    const family = craftingFamilyFor(material, rawFor);
    if (family === null) continue;
    rows.set(material.uuid, {
      material,
      group: family,
      unit: family === 'hand' && gemMaterials.has(material.uuid) ? 'count' : 'scu',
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
    // q0 shop stock of a refined metal is Commodities' row, not a
    // fake T0 here (023b) — excluded entirely, totals included
    if (h.quality === SHOP_QUALITY && isShopRefined(row.material, rawFor)) continue;
    const qty = Number(h.quantity);
    const lockedQty = reserved?.get(h.id) ?? 0;
    const hardQty = hard?.get(h.id) ?? 0;
    const split = reserved && lockedQty > 0 ? freeOfHolding(h, reserved, boxes) : null;
    const boundQty = split?.bound ?? 0;
    row.total += qty;
    if (lockedQty > 0) row.reservedTotal = (row.reservedTotal ?? 0) + lockedQty;
    if (hardQty > 0) row.hardTotal = (row.hardTotal ?? 0) + hardQty;
    if (boundQty > 0) row.boundTotal = round3((row.boundTotal ?? 0) + boundQty);
    row.entries.push({
      holdingId: h.id,
      locationUuid: h.location_uuid,
      quality: h.quality,
      quantity: qty,
      ...(split ? { claim: { locked: lockedQty, hard: hardQty, split } } : {}),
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
    if (hardQty > 0) cell.hardReserved = (cell.hardReserved ?? 0) + hardQty;
    if (boundQty > 0) cell.bound = round3((cell.bound ?? 0) + boundQty);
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
