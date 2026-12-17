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
import { CONFIDENT_LISTINGS_MIN, estimatePrice, nearestEstimate, type PriceBook } from '@/lib/trade';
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
  const estimate = nearestEstimate(book.estimateSell.get(material.uuid), quality);
  const kioskUnit = book.terminalSell.get(material.uuid) ?? null;
  const uexUnit = estimate
    ? estimatePrice(estimate)
    : marketRow
      ? Number(marketRow.price_avg_month ?? marketRow.price_avg)
      : null;
  const listings = marketRow?.listings_count ?? 0;
  // 024: the estimate's evidence line — "n listings · m storefront · k sold-out ignored"
  const evidence = estimate
    ? [
        `${estimate.n_reliable + estimate.n_unclassified} listing${
          estimate.n_reliable + estimate.n_unclassified === 1 ? '' : 's'
        }${estimate.n_reliable ? ` (${estimate.n_reliable} reliable)` : ''}`,
        estimate.n_storefront ? `${estimate.n_storefront} storefront` : null,
        estimate.n_sold_out ? `${estimate.n_sold_out} sold-out` : null,
        estimate.n_excluded - estimate.n_storefront - estimate.n_sold_out > 0
          ? `${estimate.n_excluded - estimate.n_storefront - estimate.n_sold_out} other`
          : null,
      ]
        .filter(Boolean)
        .join(' · ') + (estimate.n_excluded ? ' ignored' : '')
    : null;
  const windowLabel = estimate
    ? {
        week: 'this patch, last week',
        month: 'this patch, last month',
        previous_patch: 'PREVIOUS patch, first week',
        benchmark: `long-term benchmark: ${estimate.benchmark_days} day${estimate.benchmark_days === 1 ? '' : 's'} across ${estimate.benchmark_patches} patch${estimate.benchmark_patches === 1 ? '' : 'es'}`,
      }[estimate.blend_window]
    : null;
  // 064: the estimate names its own unit; the holding's is the fallback
  const priceUnit = estimate?.unit ?? (unit === 'scu' ? 'scu' : 'piece');
  const perUnit = priceUnit === 'scu' ? '/SCU' : '/piece';
  const qtyLabel = unit === 'scu' ? `${formatQty(quantity)} SCU` : `×${formatQty(quantity)}`;
  const tier = quality !== null ? tierIndexFor(quality) : -1;

  // grid flows two per visual row: averages up top, totals below
  const rows: Array<[string, string, string?]> = [
    [
      'Kiosk avg',
      kioskUnit !== null ? `${formatAuec(kioskUnit)} ${perUnit}` : '—',
      'commodity terminal average (quality-blind)',
    ],
    estimate
      ? [
          `UEX q${estimate.quality}${estimate.unreliable ? ' ⚠' : ''}`,
          `${formatAuec(uexUnit!)} ${perUnit}`,
          `Bosun's own estimate: weighted median of cleaned listings (${windowLabel})${
            estimate.unreliable ? ` — unreliable: ${estimate.reason ?? 'thin evidence'}` : ''
          }`,
        ]
      : [
          `UEX avg${marketRow ? ` (${listings} offer${listings === 1 ? '' : 's'})` : ''}`,
          uexUnit !== null ? `${formatAuec(uexUnit)} ${perUnit}` : '—',
          `UEX marketplace 30d average for ${UEX_BRACKETS[bracket]} — ASKING prices across the active listings counted, not settled deals; below ${CONFIDENT_LISTINGS_MIN} offers it is flagged`,
        ],
    [
      `Kiosk payout (${qtyLabel})`,
      kioskUnit !== null ? `${formatAuec(Math.round(quantity * kioskUnit))} aUEC` : '—',
    ],
    [
      'UEX payout',
      uexUnit !== null ? `${formatAuec(Math.round(quantity * uexUnit))} aUEC` : '—',
      'what the owned amount would fetch IF the asking prices held',
    ],
  ];
  if (estimate?.benchmark !== null && estimate?.benchmark !== undefined && estimate.blend_window !== 'benchmark') {
    rows.push([
      'Long-term',
      `${formatAuec(estimate.benchmark)} ${perUnit}`,
      `Bosun's own daily medians across ${estimate.benchmark_patches} patch${estimate.benchmark_patches === 1 ? '' : 'es'} (${estimate.benchmark_days} days) — the benchmark a thin month would lean on`,
    ]);
  }
  if (estimate && evidence) {
    rows.push([
      'Evidence',
      evidence,
      estimate.unreliable
        ? `flagged: ${estimate.reason ?? 'thin evidence'}`
        : 'listings behind the estimate after the storefront / sold-out / lot rules',
    ]);
  }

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
