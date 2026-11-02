/**
 * Wishlist reservations as a hook: what the plans have spoken for,
 * per holding row. Composes the same cached queries the Wishlist page
 * uses and runs the shared resolver — Materials and Trade both
 * annotate their tier tables from this one source.
 *
 * The claim ladder (022, revised 2026-11-01): LEAD CUSTODY first
 * (org deliveries I confirmed — a lead's personal plans must never
 * absorb what members handed over), then the personal wishlist, then
 * open pledges, then lenses.
 */
import { useMemo } from 'react';
import {
  useBlueprints,
  useBlueprintSlots,
  useItems,
  useMaterials,
  useSlotOptions,
} from '@/lib/api/crafting';
import { useAllQualityTiers, useHoldings } from '@/lib/api/materials';
import { useMyCustodyPledges, useMyOpenPledges } from '@/lib/api/orgs';
import { useAllPresets, useWishlist } from '@/lib/api/wishlist';
import { pledgeClaims, sumClaims } from '@/lib/orgPledges';
import { round3 } from '@/lib/quantity';
import type { HoldingRow } from '@/types/materials';
import { allocateWishlist } from '@/lib/wishlistAllocation';
import {
  buildAllocEntries,
  holdingsToStock,
  makeStopsFor,
  reservedByHolding,
} from '@/lib/wishlistResolve';

/** holdings with a claim map already taken out of them */
export function minusClaims(
  holdings: HoldingRow[],
  claims: Map<number, number>,
): HoldingRow[] {
  if (claims.size === 0) return holdings;
  return holdings
    .map((h) => ({ ...h, quantity: round3(Number(h.quantity) - (claims.get(h.id) ?? 0)) }))
    .filter((h) => h.quantity > 0);
}

/**
 * Lead custody: org deliveries whose receipt I confirmed, claimed
 * against my holdings at exact subject+quality. Top of the ladder —
 * computed with no prior. Releases when the fulfilled goal is removed
 * (its pledges cascade away).
 */
export function useLeadCustody(versionId: number | null): Map<number, number> {
  const { data: custody = [] } = useMyCustodyPledges();
  const { data: items = [] } = useItems(versionId);
  const { data: holdings = [] } = useHoldings();
  return useMemo(() => {
    if (custody.length === 0) return new Map<number, number>();
    const itemCommodity = new Map(
      items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!]),
    );
    return pledgeClaims(custody, holdings, new Map(), itemCommodity);
  }, [custody, items, holdings]);
}

export function useWishlistReservations(versionId: number | null): Map<number, number> {
  const { data: wishlist } = useWishlist();
  const { data: presets = [] } = useAllPresets();
  const { data: blueprints = [] } = useBlueprints(versionId);
  const { data: slots = [] } = useBlueprintSlots(versionId);
  const { data: options = [] } = useSlotOptions(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: materials = [] } = useMaterials(versionId);
  const { data: allTiers = [] } = useAllQualityTiers(versionId);
  // global on purpose: the allocator sees ALL holdings, never a
  // filtered view — reservations must match the Wishlist page's claims
  const { data: holdings = [] } = useHoldings();
  // ...minus lead custody, which outranks even the personal wishlist
  const custody = useLeadCustody(versionId);

  return useMemo(() => {
    if (!wishlist) return new Map<number, number>();
    const entries = buildAllocEntries(
      wishlist, presets, blueprints, slots, options, items, materials,
      makeStopsFor(allTiers, materials, items),
    );
    const allocations = allocateWishlist(
      entries.map((e) => e.alloc),
      holdingsToStock(minusClaims(holdings, custody), items),
    );
    return reservedByHolding(allocations);
  }, [wishlist, presets, blueprints, slots, options, items, materials, allTiers, holdings, custody]);
}

/**
 * The HARD rungs of the ladder per holding: lead custody + open
 * pledges — stock that is either no longer mine (delivered org goods)
 * or promised away (a pledge must be withdrawn to free it). Inventory
 * and trade surfaces render these more aggressively than the
 * wishlist's soft holds, which are the owner's own plans to override.
 */
export function useHardClaims(versionId: number | null): Map<number, number> {
  const custody = useLeadCustody(versionId);
  const wishlistReserved = useWishlistReservations(versionId);
  const { data: pledges = [] } = useMyOpenPledges();
  const { data: items = [] } = useItems(versionId);
  const { data: holdings = [] } = useHoldings();
  return useMemo(() => {
    if (pledges.length === 0) return custody;
    const itemCommodity = new Map(
      items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!]),
    );
    // open pledges claim BELOW the wishlist: their rows are what is
    // left after custody and the personal plans have both spoken
    const prior = sumClaims(custody, wishlistReserved);
    return sumClaims(custody, pledgeClaims(pledges, holdings, prior, itemCommodity));
  }, [custody, wishlistReserved, pledges, items, holdings]);
}

/**
 * The full claim ladder per holding (022): lead custody first, then
 * the personal wishlist, then OPEN pledges — a promise made outranks
 * passive exposure. This is what lenses, the org reconciler and the
 * "free stock" views subtract; the Wishlist page itself keeps using
 * the wishlist-only map (its claims must not see pledges, which rank
 * BELOW it — custody it respects via its reduced stock).
 */
export function useAllReservations(versionId: number | null): Map<number, number> {
  const wishlistReserved = useWishlistReservations(versionId);
  const hard = useHardClaims(versionId);
  return useMemo(() => sumClaims(wishlistReserved, hard), [wishlistReserved, hard]);
}
