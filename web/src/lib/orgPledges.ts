/**
 * Pledge claims (022): a pledge is a promise made, so it outranks
 * passive lens exposure — the claim ladder is personal wishlist →
 * pledges → lenses (signed off 2026-10-24). An OPEN pledge (status
 * 'pledged') claims the actual holdings backing it: exact subject
 * (commodity bridge honored) + exact quality + unit, after the
 * wishlist's reservations. Handed-over and confirmed pledges claim
 * nothing — the hand-over flow already offered to deduct the goods.
 */
import type { HoldingRow } from '@/types/materials';
import { freeOf } from '@/lib/freeOf';
import { round3 } from '@/lib/quantity';

export interface OpenPledge {
  id: number;
  subject_uuid: string;
  quality: number | null;
  quantity: number | string;
  unit: 'scu' | 'count';
}

/**
 * What the open pledges lock, per holding row — layered on top of
 * `prior` (the wishlist's reservations). Deterministic: pledges in id
 * order, holdings in id order.
 */
export function pledgeClaims(
  pledges: OpenPledge[],
  holdings: HoldingRow[],
  prior: Map<number, number>,
  itemCommodity: Map<string, string>,
): Map<number, number> {
  const canon = (u: string) => itemCommodity.get(u) ?? u;
  // counting semantics, not the storage marker: holdings.unit pins
  // material rows to 'scu' by schema, but a gem material's rows are
  // piece-counted — compare pledge and holding in catalog terms
  const gems = new Set(itemCommodity.values());
  const effective = (unit: 'scu' | 'count', canonUuid: string) =>
    gems.has(canonUuid) ? 'count' : unit;
  const claims = new Map<number, number>();
  const rows = [...holdings].sort((a, b) => a.id - b.id);
  for (const p of [...pledges].sort((a, b) => a.id - b.id)) {
    let want = round3(Number(p.quantity));
    const pCanon = canon(p.subject_uuid);
    for (const h of rows) {
      if (want <= 0) break;
      if (h.quality !== p.quality) continue;
      const hCanon = canon(h.material_uuid ?? h.item_uuid!);
      if (hCanon !== pCanon) continue;
      if (effective(h.unit, hCanon) !== effective(p.unit, pCanon)) continue;
      // exact, continuous: a pledge is a rung of the claims ladder and
      // the ladder never learns about boxes (043 rule 1)
      const free = freeOf(Number(h.quantity), (prior.get(h.id) ?? 0) + (claims.get(h.id) ?? 0)).free;
      if (free <= 0) continue;
      const take = Math.min(free, want);
      claims.set(h.id, round3((claims.get(h.id) ?? 0) + take));
      want = round3(want - take);
    }
    // a pledge the holdings can't back claims what it can and no more —
    // the shortfall is the pledger's problem to see in the UI, not the
    // allocator's to invent stock for
  }
  return claims;
}

/** two per-holding claim maps, summed */
export function sumClaims(
  a: Map<number, number>,
  b: Map<number, number>,
): Map<number, number> {
  const out = new Map(a);
  for (const [id, qty] of b) out.set(id, round3((out.get(id) ?? 0) + qty));
  return out;
}
