/**
 * Market view (feature 008): everything owned, valued. One row per
 * subject, chips per quality bucket showing quantity × resolved unit
 * price; the fleet's assessed total leads the panel. Terminal-sourced
 * and low-evidence prices are visually distinguished from confident
 * marketplace brackets.
 */
import { useMemo } from 'react';
import { formatAuec } from '@/lib/auec';
import { formatQty } from '@/lib/quantity';
import { displayMaterialName } from '@/lib/elementCodes';
import { assessHoldings, type PriceBook } from '@/lib/trade';
import type { HoldingRow } from '@/types/materials';
import type { ItemRow, MaterialRow } from '@/types/crafting';
import styles from './TradeMarketView.module.scss';

const aUEC = (n: number) => `${formatAuec(n)} aUEC`;

export function TradeMarketView({
  holdings,
  materialsByUuid,
  itemsByUuid,
  commodityByItem,
  book,
}: {
  holdings: HoldingRow[];
  materialsByUuid: Map<string, MaterialRow>;
  itemsByUuid: Map<string, ItemRow>;
  commodityByItem: Map<string, string>;
  book: PriceBook;
}) {
  const { rows, totalValue } = useMemo(
    () => assessHoldings(holdings, commodityByItem, book),
    [holdings, commodityByItem, book],
  );

  const name = (row: (typeof rows)[number]): string =>
    row.kind === 'material'
      ? displayMaterialName(materialsByUuid.get(row.subjectUuid)?.name ?? '(unknown)')
      : (itemsByUuid.get(row.subjectUuid)?.name ?? '(unknown)');

  const sorted = useMemo(
    () => [...rows].sort((a, b) => b.totalValue - a.totalValue),
    [rows],
  );

  return (
    <section className={styles.panel}>
      <div className={styles.head}>
        <h3 className={styles.title}>Stock evaluation</h3>
        <span className={styles.grandTotal}>{aUEC(totalValue)}</span>
      </div>

      {sorted.length === 0 && (
        <p className={styles.hint}>Nothing held — nothing to assess.</p>
      )}

      {sorted.map((row) => (
        <div key={row.subjectUuid} className={styles.row}>
          <div className={styles.rowHead}>
            <span className={styles.name}>{name(row)}</span>
            <span className={styles.rowQty}>
              {row.unit === 'scu'
                ? `${formatQty(row.totalQuantity)} SCU`
                : `×${formatQty(row.totalQuantity)}`}
            </span>
            <span className={styles.rowTotal}>
              {row.totalValue > 0 ? aUEC(row.totalValue) : '—'}
              {row.hasUnpriced && (
                <span className={styles.unpricedMark} title="some buckets have no known price">
                  *
                </span>
              )}
            </span>
          </div>
          <div className={styles.buckets}>
            {row.buckets.map((b) => (
              <span
                key={b.quality ?? 'na'}
                className={
                  b.value === null
                    ? styles.bucketUnpriced
                    : b.price.source === 'terminal' || b.price.lowEvidence
                      ? styles.bucketWeak
                      : styles.bucket
                }
                title={
                  b.price.source === null
                    ? 'no known price'
                    : b.price.source === 'terminal'
                      ? 'commodity terminal average (quality-blind)'
                      : b.price.lowEvidence
                        ? 'marketplace average on thin evidence'
                        : 'UEX marketplace 30d average for this quality bracket'
                }
              >
                {b.quality !== null && <span className={styles.q}>q{b.quality}</span>}
                <span className={styles.qty}>
                  {row.unit === 'scu' ? `${formatQty(b.quantity)} SCU` : `×${formatQty(b.quantity)}`}
                </span>
                {b.price.unitPrice !== null && (
                  <span className={styles.unitPrice}>@{formatAuec(b.price.unitPrice)}</span>
                )}
                <span className={styles.value}>
                  {b.value !== null ? formatAuec(b.value) : '·'}
                </span>
              </span>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
