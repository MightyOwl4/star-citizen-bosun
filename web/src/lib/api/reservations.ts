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
import { useAllPresets, useWishlist } from '@/lib/api/wishlist';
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
