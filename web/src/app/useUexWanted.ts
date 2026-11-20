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
import { toRuleSpecs, useLenses, useLensExposure } from '@/lib/api/lenses';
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
  const { data: lensData } = useLenses();
  const prefs = usePreferences();
  const { data: holdings } = useHoldings();
  const { data: locations } = useLocations(versionId);
  const specs = useMemo(
    () => (lensData && lensId !== null ? toRuleSpecs(lensData.rules, lensId) : null),
    [lensData, lensId],
  );
  const exposure = useLensExposure(specs, versionId);
  const places = useMemo(() => placeChainBuilder(locations ?? [], holdings ?? []), [locations, holdings]);
  const ready = !!lensData && !!holdings && !!locations && lensId !== null;
  const wanted = useMemo(
    () =>
      ready
        ? feedWantedList(feeds, exposure, places, {
            rounding: prefs.uexStockRounding,
            locationOnly: prefs.uexLocationOnly,
            minValueAuec: prefs.uexMinListingAuec,
          })
        : null,
    [ready, feeds, exposure, places, prefs.uexStockRounding, prefs.uexLocationOnly, prefs.uexMinListingAuec],
  );
  return { wanted, exposure, ready };
}
