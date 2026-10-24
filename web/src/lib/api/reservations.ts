/**
 * Wishlist reservations as a hook: what the plans have spoken for,
 * per holding row. Composes the same cached queries the Wishlist page
 * uses and runs the shared resolver — Materials and Trade both
 * annotate their tier tables from this one source.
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
import { useMyOpenPledges } from '@/lib/api/orgs';
import { useAllPresets, useWishlist } from '@/lib/api/wishlist';
import { pledgeClaims, sumClaims } from '@/lib/orgPledges';
import { allocateWishlist } from '@/lib/wishlistAllocation';
import {
  buildAllocEntries,
  holdingsToStock,
  makeStopsFor,
  reservedByHolding,
} from '@/lib/wishlistResolve';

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

  return useMemo(() => {
    if (!wishlist) return new Map<number, number>();
    const entries = buildAllocEntries(
      wishlist, presets, blueprints, slots, options, items, materials,
      makeStopsFor(allTiers, materials, items),
    );
    const allocations = allocateWishlist(
      entries.map((e) => e.alloc),
      holdingsToStock(holdings, items),
    );
    return reservedByHolding(allocations);
  }, [wishlist, presets, blueprints, slots, options, items, materials, allTiers, holdings]);
}

/**
 * The full claim ladder per holding (022): personal wishlist first,
 * then OPEN pledges — a promise made outranks passive exposure. This
 * is what lenses, the org reconciler and the "free stock" views
 * subtract; the Wishlist page itself keeps using the wishlist-only map
 * (its claims must not see pledges, which rank BELOW it).
 */
export function useAllReservations(versionId: number | null): Map<number, number> {
  const wishlistReserved = useWishlistReservations(versionId);
  const { data: pledges = [] } = useMyOpenPledges();
  const { data: items = [] } = useItems(versionId);
  const { data: holdings = [] } = useHoldings();
  return useMemo(() => {
    if (pledges.length === 0) return wishlistReserved;
    const itemCommodity = new Map(
      items.filter((i) => i.commodity_uuid !== null).map((i) => [i.uuid, i.commodity_uuid!]),
    );
    return sumClaims(wishlistReserved, pledgeClaims(pledges, holdings, wishlistReserved, itemCommodity));
  }, [wishlistReserved, pledges, items, holdings]);
}
