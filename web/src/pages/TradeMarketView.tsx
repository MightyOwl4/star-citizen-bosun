/**
 * Market view (feature 008, redesigned to the user's sketch): the SAME
 * tier-table layout as Materials — rows per material with element
 * tiles, columns T7→T0 — but each priced cell carries the trade line:
 * kiosk bucket total (accent, left) vs UEX bracket total (right),
 * bold green when it clears the user's worth-the-trip thresholds,
 * muted otherwise. Deliberately its own view, NOT merged into
 * Materials: trade-unique interactions (per-cell actions) land here.
 */
import { useMemo, useState } from 'react';
import { ElementTile } from '@/components/ElementTile/ElementTile';
import { TierTable } from '@/components/TierTable/TierTable';
import { formatAuec, formatAuecShort } from '@/lib/auec';
import { displayMaterialName, elementCodeFor } from '@/lib/elementCodes';
import { loadPreferences } from '@/lib/preferences';
import { resolveScanSignature } from '@/lib/scanSignatures';
import { assessHoldings, tradeSignal, type PriceBook } from '@/lib/trade';
import { TradeCellCard } from './TradeCellCard';
import type { CraftingMaterialRow } from '@/lib/api/materials';
import type { HoldingRow } from '@/types/materials';
import styles from './TradeMarketView.module.scss';

export function TradeMarketView({
  rows,
  holdings,
  commodityByItem,
  book,
}: {
  /** the Materials aggregation — same universe, same tier buckets */
  rows: CraftingMaterialRow[];
  holdings: HoldingRow[];
  commodityByItem: Map<string, string>;
  book: PriceBook;
}) {
  const prefs = loadPreferences();
  const [cellCard, setCellCard] = useState<{
    row: CraftingMaterialRow;
    quality: number | null;
    quantity: number;
  } | null>(null);

  const { rows: assessed, totalValue } = useMemo(
    () => assessHoldings(holdings, commodityByItem, book),
    [holdings, commodityByItem, book],
  );
  const valueBySubject = useMemo(
    () => new Map(assessed.map((a) => [a.subjectUuid, a])),
    [assessed],
  );

  // one flat table -> plain alphabetical (Materials sorts within its
  // two group sections; here the groups merge)
  const held = rows
    .filter((r) => r.total > 0)
    .sort((a, b) =>
      displayMaterialName(a.material.name).localeCompare(
        displayMaterialName(b.material.name),
      ),
    );

  return (
    <section className={styles.panel}>
      <div className={styles.head}>
        <h3 className={styles.title}>Stock evaluation</h3>
        <span className={styles.grandTotal}>{formatAuec(totalValue)} aUEC</span>
      </div>

      {held.length === 0 && (
        <p className={styles.hint}>Nothing held — nothing to evaluate.</p>
      )}

      {held.length > 0 && (
        <TierTable
          headerLabel="Material"
          headerLabelCompact="Mat."
          onCellClick={(tableRow, tier) => {
            const r = held.find((h) => h.material.uuid === tableRow.key);
            const cell = r?.perTier[tier];
            if (r && cell) {
              setCellCard({ row: r, quality: cell.qualityValue, quantity: cell.quantity });
            }
          }}
          rows={held.map((r) => {
            const value = valueBySubject.get(r.material.uuid);
            const code = elementCodeFor(r.material.name);
            return {
              key: r.material.uuid,
              header: (
                <span className={styles.matHead}>
                  {code && (
                    <ElementTile
                      code={code}
                      signature={resolveScanSignature(r.material)}
                    />
                  )}
                  <span className={styles.matName}>
                    {displayMaterialName(r.material.name)}
                  </span>
                </span>
              ),
              perTier: r.perTier.map((cell) =>
                cell === null
                  ? null
                  : {
                      ...cell,
                      trade: tradeSignal(
                        cell.quantity,
                        cell.qualityValue,
                        [r.material.uuid],
                        book,
                        prefs,
                      ),
                    },
              ),
              total: r.total,
              unit: r.unit,
              actions: (
                <span
                  className={styles.rowValue}
                  title="stock value (best confident price per bucket)"
                >
                  {value && value.totalValue > 0 ? formatAuecShort(value.totalValue) : '—'}
                  {value?.hasUnpriced && (
                    <span className={styles.unpricedMark} title="some buckets have no known price">
                      *
                    </span>
                  )}
                </span>
              ),
            };
          })}
        />
      )}
      {cellCard && (
        <TradeCellCard
          material={cellCard.row.material}
          quality={cellCard.quality}
          quantity={cellCard.quantity}
          unit={cellCard.row.unit}
          book={book}
          onClose={() => setCellCard(null)}
        />
      )}
    </section>
  );
}
