/**
 * The org Trade tab (022): the pool priced exactly as the personal
 * Market view — same tier grid, same price book, same WTS draft — but
 * over the org's contributions instead of own holdings. Advisory like
 * the rest of the pool: the goods are the members', the numbers say
 * what a run could fetch, and the free-stock switch is gone because
 * contributions are free stock by construction (the claim ladder
 * already spoke before the lens exposed them).
 */
import { useMemo } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useItems, useMaterials } from '@/lib/api/crafting';
import { useAllQualityTiers } from '@/lib/api/materials';
import type { OrgContributionRow } from '@/lib/api/orgs';
import { useCommodityAverages, useMarketAverages, useMarketEstimates } from '@/lib/api/prices';
import { poolAsHoldings } from '@/lib/orgPool';
import { buildPriceBook } from '@/lib/trade';
import { TradeMarketView } from './TradeMarketView';
import styles from './OrgInventory.module.scss';

const EMPTY_RESERVED = new Map<number, number>();

export function OrgTrade({ contributions }: { contributions: OrgContributionRow[] }) {
  const { selected: version } = useGameVersion();
  const versionId = version?.id ?? null;
  const { data: materials = [] } = useMaterials(versionId);
  const { data: items = [] } = useItems(versionId);
  const { data: allTiers = [] } = useAllQualityTiers(versionId);
  const { data: marketPrices = [] } = useMarketAverages();
  const { data: commodityPrices = [] } = useCommodityAverages();
  const { data: estimates = [] } = useMarketEstimates();

  const materialsByUuid = useMemo(() => new Map(materials.map((m) => [m.uuid, m])), [materials]);
  const commodityByItem = useMemo(
    () =>
      new Map(items.filter((i) => i.commodity_uuid).map((i) => [i.uuid, i.commodity_uuid!])),
    [items],
  );
  const holdings = useMemo(
    () => poolAsHoldings(contributions, (u) => materialsByUuid.has(u)),
    [contributions, materialsByUuid],
  );
  const book = useMemo(
    () => buildPriceBook(marketPrices, commodityPrices, estimates),
    [marketPrices, commodityPrices, estimates],
  );

  if (contributions.length === 0) {
    return (
      <p className={styles.hint}>
        Nothing in the pool yet — it fills as contributing members' lenses
        expose stock. Prices land here the moment it does.
      </p>
    );
  }

  const pricesSynced = marketPrices.length > 0 || commodityPrices.length > 0;

  return (
    <section className={styles.section}>
      {!pricesSynced && (
        <p className={styles.hint}>
          No price data synced yet — the UEX price sync hasn&rsquo;t run.
          Assessment shows quantities only until it does.
        </p>
      )}
      <TradeMarketView
        holdings={holdings}
        materials={materials}
        items={items}
        allTiers={allTiers}
        reserved={EMPTY_RESERVED}
        commodityByItem={commodityByItem}
        book={book}
        pool
      />
    </section>
  );
}
