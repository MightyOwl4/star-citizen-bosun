/**
 * What each feed of a lens WANTS the listing to show (045): the lens's
 * release per line, split by place when the location preference is
 * on, as the integer the listing counts. One hook for the three
 * readers — the reconciler (UexFeedSync), the Trade page's "Update
 * stock" button and its cell marks — so they never disagree.
 */
import { useMemo } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { usePreferences } from '@/app/settings';
import { useLocations } from '@/lib/api/crafting';
import { useUexWishes } from '@/app/useUexWishes';
import { useLensView } from '@/lib/api/lensView';
import { useHoldings } from '@/lib/api/materials';
import type { UexFeedRow } from '@/lib/api/uex';
import { feedWantedList, placeChainBuilder, type FeedWanted } from '@/lib/uex';
import type { LensExposure } from '@/lib/lensExposure';

export function useLensFeedWanted(
  lensId: number | null,
  feeds: UexFeedRow[],
): { wanted: FeedWanted[] | null; exposure: LensExposure; ready: boolean } {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const prefs = usePreferences();
  const { data: holdings } = useHoldings();
  const { data: locations } = useLocations(versionId);
  // 050: whichever shelf the lens is over; not ready = no numbers
  const view = useLensView(lensId, versionId);
  const exposure = view.exposure;
  const places = useMemo(() => placeChainBuilder(locations ?? [], holdings ?? []), [locations, holdings]);
  // 071: a stash lens's listings also count what a UEX wish can craft
  // — and wait for that count, or a half-loaded page would push less
  const wishes = useUexWishes();
  const craftable = view.kind === 'items' ? wishes.report.extra : undefined;
  const ready =
    view.ready && !!holdings && !!locations && lensId !== null && (view.kind !== 'items' || wishes.ready);
  const wanted = useMemo(
    () =>
      ready
        ? feedWantedList(feeds, exposure, places, {
            rounding: prefs.uexStockRounding,
            locationOnly: prefs.uexLocationOnly,
            minValueAuec: prefs.uexMinListingAuec,
            craftable,
          })
        : null,
    [ready, feeds, exposure, places, prefs.uexStockRounding, prefs.uexLocationOnly, prefs.uexMinListingAuec, craftable],
  );
  return { wanted, exposure, ready };
}
