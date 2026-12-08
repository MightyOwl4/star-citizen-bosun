/**
 * Lenses (021): named outbound filters over the player's own stock.
 * One read serves lenses + rules; mutations are plain own-row writes
 * (RLS-scoped). Caps are client-enforced — 5 lenses per kind, 30
 * rules each (raising later is painless, lowering strands data). Exposure is
 * computed here, not stored: `useLensExposure` composes the same
 * cached queries Materials already runs and feeds the pure engine.
 */
import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useHoldingBoxes } from '@/lib/api/boxes';
import { useItems, useMaterials } from '@/lib/api/crafting';
import { useHoldings } from '@/lib/api/materials';
import { fetchAllPages } from '@/lib/api/paging';
import { useAllReservations } from '@/lib/api/reservations';
import {
  categoryMap,
  freeStock,
  lensExposure,
  materialsLensStock,
  type LensExposure,
  type LensRuleSpec,
} from '@/lib/lensExposure';
import { queryKeys } from '@/lib/query';
import { round3 } from '@/lib/quantity';
import { currentUserId } from '@/lib/session';
import { supabase } from '@/lib/supabase/client';

export const MAX_LENSES = 5;
export const MAX_RULES = 30;

/** one lens, one shelf (00063): materials lenses, and since 050 stash
 * lenses (`items`); `commodities` stays a model seam */
export type LensKind = 'materials' | 'commodities' | 'items';

/** THE kind gate (050): every consumer names its shelf. A stash lens
 * run over materials stock (or the reverse) would expose the wrong
 * shelf through an "everything" rule — never read `lenses` unfiltered
 * outside the Lenses page's own list. */
export function lensesOfKind<T extends { kind: LensKind }>(lenses: readonly T[] | undefined, kind: LensKind): T[] {
  return (lenses ?? []).filter((l) => l.kind === kind);
}

/** the shelf's name, as the user reads it */
export const LENS_KIND_LABEL: Record<LensKind, string> = {
  materials: 'Materials',
  items: 'Stash',
  commodities: 'Commodities',
};

export interface LensRow {
  id: number;
  name: string;
  kind: LensKind;
  /** display order only — org drain order is 022's business */
  position: number;
  created_at: string;
}

export interface LensRuleRow {
  id: number;
  lens_id: number;
  kind: 'include' | 'exclude' | 'reserve' | 'cap';
  /** null or empty = everything (unless subject_category is set) */
  subject_uuids: string[] | null;
  /** crafting family ('mineral' | 'hand'); exclusive with uuids */
  subject_category: string | null;
  quality_min: number | null;
  quality_max: number | null;
  max_quantity: number | null;
  /** include only: expose all matched EXCEPT max_quantity (00079) */
  all_but: boolean;
  /** quantity per canonical subject ('each') or pooled ('total') */
  quantity_scope: 'total' | 'each';
  unit: 'scu' | 'count' | null;
  /** break (00064): stop the chain for stock this rule matches */
  is_final: boolean;
  position: number;
}

export interface LensData {
  lenses: LensRow[];
  rules: LensRuleRow[];
}

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('empty response');
  return result.data;
}

export function useLenses() {
  const userId = currentUserId();
  return useQuery({
    queryKey: queryKeys.lenses(userId),
    queryFn: async (): Promise<LensData> => {
      const lenses = await fetchAllPages<LensRow>((from, to) =>
        supabase
          .from('lenses')
          .select('id, name, kind, position, created_at')
          // PERSONAL lenses only — RLS also serves org lenses (00072),
          // which have their own surface on the org page
          .is('org_id', null)
          .order('position')
          .order('id')
          .range(from, to),
      );
      const rules = await fetchAllPages<LensRuleRow>((from, to) =>
        supabase
          .from('lens_rules')
          .select('id, lens_id, kind, subject_uuids, subject_category, quality_min, quality_max, max_quantity, all_but, quantity_scope, unit, is_final, position')
          .order('lens_id')
          .order('position')
          .order('id')
          .range(from, to),
      );
      return { lenses, rules };
    },
  });
}

export function useCreateLens() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, position, kind = 'materials' }: { name: string; position: number; kind?: LensKind }): Promise<LensRow> =>
      unwrap(
        await supabase
          .from('lenses')
          .insert({ user_id: userId, name, position, kind })
          .select('id, name, kind, position, created_at')
          .single(),
      ),
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.lenses(userId) }),
  });
}

export function useDeleteLens() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      unwrap(await supabase.from('lenses').delete().eq('id', id).select('id'));
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.lenses(userId) }),
  });
}

/** swap display positions of two lenses (the strip's ↑↓) */
export function useSwapLenses() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (pair: [LensRow, LensRow]) => {
      for (const [lens, other] of [
        [pair[0], pair[1]],
        [pair[1], pair[0]],
      ] as const) {
        unwrap(
          await supabase
            .from('lenses')
            .update({ position: other.position })
            .eq('id', lens.id)
            .select('id'),
        );
      }
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.lenses(userId) }),
  });
}

export interface NewLensRule {
  kind: 'include' | 'exclude' | 'reserve' | 'cap';
  subject_uuids: string[] | null;
  subject_category: string | null;
  quality_min: number | null;
  quality_max: number | null;
  max_quantity: number | null;
  all_but: boolean;
  quantity_scope: 'total' | 'each';
  unit: 'scu' | 'count' | null;
  is_final: boolean;
}

/** the editor saves a lens whole: rename + replace the rule list
 * (insert the new set, then drop the old ids — a mid-way failure
 * doubles rules visibly instead of losing them; re-save heals) */
export function useSaveLens() {
  const userId = currentUserId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      lensId,
      name,
      rules,
      oldRuleIds,
    }: {
      lensId: number;
      name: string;
      rules: NewLensRule[];
      oldRuleIds: number[];
    }) => {
      unwrap(await supabase.from('lenses').update({ name }).eq('id', lensId).select('id'));
      if (rules.length > 0) {
        unwrap(
          await supabase
            .from('lens_rules')
            .insert(rules.map((r, i) => ({ ...r, lens_id: lensId, position: i })))
            .select('id'),
        );
      }
      if (oldRuleIds.length > 0) {
        unwrap(
          await supabase.from('lens_rules').delete().in('id', oldRuleIds).select('id'),
        );
      }
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.lenses(userId) }),
  });
}

/** DB rows → the engine's rule shape, in position order */
export function toRuleSpecs(rules: LensRuleRow[], lensId: number): LensRuleSpec[] {
  return rules
    .filter((r) => r.lens_id === lensId)
    .map((r) => ({
      kind: r.kind,
      subjectUuids: r.subject_uuids,
      subjectCategory: r.subject_category,
      qualityMin: r.quality_min,
      qualityMax: r.quality_max,
      maxQuantity: r.max_quantity === null ? null : round3(Number(r.max_quantity)),
      allBut: r.all_but,
      quantityScope: r.quantity_scope,
      final: r.is_final,
    }));
}

/** what one MATERIALS lens exposes right now — free stock through its
 * rules, scoped to the crafting shelf. A stash lens goes through
 * api/stashLens.ts (050); callers pick by `lens.kind`. */
export function useLensExposure(
  rules: LensRuleSpec[] | null,
  versionId: number | null,
): LensExposure {
  const { data: holdings = [] } = useHoldings();
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const reserved = useAllReservations(versionId);
  const boxes = useHoldingBoxes().data;
  return useMemo(() => {
    if (!rules) return { exposed: [], withheld: [], trace: [], remaining: [] };
    const itemCommodity = new Map(
      items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!]),
    );
    const stock = materialsLensStock(freeStock(holdings, reserved, boxes), materials, itemCommodity);
    return lensExposure(rules, stock, itemCommodity, categoryMap(materials));
  }, [rules, holdings, materials, items, reserved, boxes]);
}
