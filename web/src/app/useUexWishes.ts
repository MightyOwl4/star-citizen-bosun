/**
 * The wishes made for UEX (071), computed once for their three
 * readers: the feed's wanted numbers (craftable counts as available),
 * the site-wide restock notice, and the Wishlist cards.
 *
 * It runs the wishlist's own allocation — the same inputs as the
 * Wishlist page and the Materials reservations — so the craftable
 * count is the page's count. A session with no UEX wish mounts none of
 * the heavy catalog reads.
 *
 * `ready` matters: a report computed before every input arrived has no
 * craftable items in it, and a feed that believed it would push a
 * listing down. Never write on `ready: false`.
 */
import { useMemo } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useBlueprintFlags } from '@/lib/api/blueprintFlags';
import {
  useBlueprintSlots,
  useBlueprints,
  useItems,
  useMaterials,
  useSlotOptions,
} from '@/lib/api/crafting';
import { useAllQualityTiers, useHoldings } from '@/lib/api/materials';
import { minusClaims, useLeadCustody } from '@/lib/api/reservations';
import { useStashLensInputs } from '@/lib/api/stashLens';
import { useAllPresets, useWishlist } from '@/lib/api/wishlist';
import { isSignedIn } from '@/lib/session';
import { qualityWindow, uexWishReport, type UexWish, type UexWishReport } from '@/lib/uexWishes';
import { allocateWishlist } from '@/lib/wishlistAllocation';
import { buildAllocEntries, holdingsToStock, makeStopsFor } from '@/lib/wishlistResolve';
import { liveSetGroups } from '@/lib/wishlistSet';

const EMPTY: UexWishReport = {
  extra: new Map(),
  lines: [],
  byEntry: new Map(),
  bySet: new Map(),
  shortfalls: [],
};

export function useUexWishes(): { report: UexWishReport; ready: boolean; any: boolean } {
  const { selected: version } = useGameVersion();
  const signedIn = isSignedIn();
  const wishlistQ = useWishlist();
  const wishlist = wishlistQ.data;
  const any = signedIn && (wishlist?.entries.some((e) => e.uex) ?? false);
  // null switches the catalog reads off: no UEX wish, nothing to fetch
  const v = any ? (version?.id ?? null) : null;
  const presets = useAllPresets();
  const blueprints = useBlueprints(v);
  const slots = useBlueprintSlots(v);
  const options = useSlotOptions(v);
  const items = useItems(v);
  const materials = useMaterials(v);
  const tiers = useAllQualityTiers(v);
  const holdings = useHoldings();
  const flags = useBlueprintFlags(any);
  const custody = useLeadCustody(v);
  const stash = useStashLensInputs(version?.id ?? null, any);

  const inputs = [presets, blueprints, slots, options, items, materials, tiers, holdings, flags];
  const loaded = any && v !== null && stash.ready && inputs.every((q) => q.data !== undefined);

  const report = useMemo(() => {
    if (!loaded || !wishlist) return EMPTY;
    const stopsFor = makeStopsFor(tiers.data!, materials.data!, items.data!);
    const resolve = (w: typeof wishlist) =>
      buildAllocEntries(w, presets.data!, blueprints.data!, slots.data!, options.data!, items.data!, materials.data!, stopsFor);
    const open = resolve(wishlist);
    const allocations = new Map(
      allocateWishlist(
        open.map((e) => e.alloc),
        holdingsToStock(minusClaims(holdings.data!, custody), items.data!),
      ).map((a) => [a.entryId, a]),
    );
    const openById = new Map(open.map((e) => [e.alloc.id, e]));
    // a fulfilled wish has no allocation, but its minimum still stands:
    // resolve every wish as if nothing were crafted, for the item and
    // the quality window only
    const whole = resolve({ ...wishlist, entries: wishlist.entries.map((e) => ({ ...e, crafted_count: 0 })) });
    const rowById = new Map(wishlist.entries.map((e) => [e.id, e]));
    const live = liveSetGroups(open.map((e) => rowById.get(e.alloc.id)!));
    const itemName = new Map(items.data!.map((i) => [i.uuid, i.name]));
    // a set is named after the preset it was wished under (the header's rule)
    const setName = new Map<string, string>();
    for (const e of whole) {
      const g = rowById.get(e.alloc.id)!.set_group;
      if (g !== null && e.preset && !setName.has(g)) setName.set(g, e.preset.name);
    }
    const wishes: UexWish[] = whole.map((e) => {
      const row = rowById.get(e.alloc.id)!;
      const o = openById.get(row.id);
      const group = row.set_group !== null && live.has(row.set_group) ? row.set_group : null;
      return {
        entryId: row.id,
        itemUuid: e.outputItemUuid,
        itemName: itemName.get(e.outputItemUuid) ?? '(unknown item)',
        setGroup: group,
        setName: group !== null ? (setName.get(group) ?? '') : '',
        uex: row.uex,
        minStock: row.uex ? row.uex_min_stock : null,
        owned: flags.data!.get(row.blueprint_uuid)?.owned === true,
        window: qualityWindow(e.alloc.slots),
        open: o ? { entry: o.alloc, alloc: allocations.get(row.id)! } : null,
      };
    });
    return uexWishReport(wishes, { stock: stash.stock, standings: stash.standings });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    loaded, wishlist, presets.data, blueprints.data, slots.data, options.data, items.data, materials.data,
    tiers.data, holdings.data, flags.data, custody, stash.stock, stash.standings,
  ]);

  // no UEX wish at all is a settled answer too (nothing to add)
  const settled = signedIn && wishlistQ.data !== undefined && !any;
  return { report, ready: loaded || settled, any };
}
