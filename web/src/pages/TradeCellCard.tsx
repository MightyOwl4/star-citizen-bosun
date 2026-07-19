/**
 * Cell-click popup on the Market tier table (feature 008): element-
 * card styling, but for ONE (material, quality) bucket — everything
 * Bosun knows about its pricing: kiosk and player-market averages,
 * evidence behind them, and what the owned quantity is worth at each.
 */
import { useEffect } from 'react';
import { ElementTile } from '@/components/ElementTile/ElementTile';
import { formatAuec } from '@/lib/auec';
import { displayMaterialName, elementCodeFor } from '@/lib/elementCodes';
import { formatQty } from '@/lib/quantity';
import { tierIndexFor, tierTitle, uexBracketFor } from '@/lib/quality';
import { resolveScanSignature } from '@/lib/scanSignatures';
import { CONFIDENT_LISTINGS_MIN, type PriceBook } from '@/lib/trade';
import type { MaterialRow } from '@/types/crafting';
import styles from './TradeCellCard.module.scss';

const UEX_BRACKETS = ['Q0', 'Q1–499', 'Q500–599', 'Q600–699', 'Q700–799', 'Q800–899', 'Q900–949', 'Q950–1000'];

export function TradeCellCard({
  material,
  quality,
  quantity,
  unit,
  book,
  onClose,
}: {
  material: MaterialRow;
  quality: number | null;
  quantity: number;
  unit: 'scu' | 'count';
  book: PriceBook;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const code = elementCodeFor(material.name) ?? '?';
  const bracket = quality === null ? 0 : uexBracketFor(quality);
  const marketRow = book.marketSell.get(`${material.uuid}|${bracket}`);
  const kioskUnit = book.terminalSell.get(material.uuid) ?? null;
  const uexUnit = marketRow ? Number(marketRow.price_avg_month ?? marketRow.price_avg) : null;
  const listings = marketRow?.listings_count ?? 0;
  const perUnit = unit === 'scu' ? '/SCU' : '/unit';
  const qtyLabel = unit === 'scu' ? `${formatQty(quantity)} SCU` : `×${formatQty(quantity)}`;
  const tier = quality !== null ? tierIndexFor(quality) : -1;

  const rows: Array<[string, string, string?]> = [
    [
      'Kiosk average',
      kioskUnit !== null ? `${formatAuec(kioskUnit)} ${perUnit}` : '—',
      'commodity terminal average (quality-blind)',
    ],
    [
      `UEX offers avg (30d, ${UEX_BRACKETS[bracket]})`,
      uexUnit !== null ? `${formatAuec(uexUnit)} ${perUnit}` : '—',
      'average ASKING price across active listings — what sellers want, not necessarily what buyers paid',
    ],
    [
      'Active listings',
      marketRow ? String(listings) : '—',
      `the evidence behind the average — below ${CONFIDENT_LISTINGS_MIN} it never lights up`,
    ],
    [
      `Kiosk total (${qtyLabel})`,
      kioskUnit !== null ? `${formatAuec(Math.round(quantity * kioskUnit))} aUEC` : '—',
    ],
    [
      `At offers avg (${qtyLabel})`,
      uexUnit !== null ? `${formatAuec(Math.round(quantity * uexUnit))} aUEC` : '—',
      'what the owned amount would fetch IF the asking prices held',
    ],
  ];

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.card}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.cardHeader}>
          <ElementTile code={code} signature={resolveScanSignature(material)} size="4.4em" fontSize="1.5rem" />
          <div className={styles.cardId}>
            <h4 className={styles.cardName}>
              {displayMaterialName(material.name)}
              {quality !== null && <span className={styles.cardQ}>q{quality}</span>}
            </h4>
            <p className={styles.cardMeta} title={tier >= 0 ? tierTitle(tier) : undefined}>
              {tier >= 0 ? `T${tier}` : 'quality-less'} · {qtyLabel} held
            </p>
          </div>
          <button className={styles.cardClose} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        <dl className={styles.props}>
          {rows.map(([label, value, hint]) => (
            <div key={label} className={styles.prop} title={hint}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
