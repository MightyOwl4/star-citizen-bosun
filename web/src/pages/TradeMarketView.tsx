/**
 * Market view (feature 008, redesigned to the user's sketch): the SAME
 * tier-table layout as Materials — rows per material with element
 * tiles, columns T7→T0 — but each priced cell carries the trade line:
 * kiosk bucket total (accent, left) vs UEX bracket total (right),
 * bold green when it clears the user's worth-the-trip thresholds,
 * muted otherwise. Deliberately its own view, NOT merged into
 * Materials: trade-unique interactions (per-cell actions) land here.
 * Wishlist reservations ride along exactly as on Materials — locked
 * second lines by default, or a free-stock-only view.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { ElementTile } from '@/components/ElementTile/ElementTile';
import { TierTable } from '@/components/TierTable/TierTable';
import { formatAuec, formatAuecShort } from '@/lib/auec';
import { displayMaterialName, elementCodeFor } from '@/lib/elementCodes';
import { usePreferences } from '@/app/settings';
import { minusClaims, type BoxRowsByHolding } from '@/lib/freeOf';
import { resolveScanSignature } from '@/lib/scanSignatures';
import {
  assessHoldings,
  representativeQualities,
  tradeSignal,
  type PriceBook,
} from '@/lib/trade';
import {
  aggregateCraftingMaterials,
  type CraftingMaterialRow,
} from '@/lib/api/materials';
import { TradeCellCard } from './TradeCellCard';
import { WtsDialog } from './WtsDialog';
import type { ItemRow, MaterialRow } from '@/types/crafting';
import type { HoldingRow, QualityTierRow } from '@/types/materials';
import styles from './TradeMarketView.module.scss';

export function TradeMarketView({
  holdings,
  materials,
  items,
  allTiers,
  reserved,
  hard,
  boxes,
  commodityByItem,
  book,
  pool = false,
  lensed = false,
  aside,
  cellCorner,
}: {
  holdings: HoldingRow[];
  materials: MaterialRow[];
  items: ItemRow[];
  allTiers: QualityTierRow[];
  /** wishlist reservations per holding id */
  reserved: Map<number, number>;
  /** the HARD subset of `reserved` (pledges + org custody) — rendered
   * as the loud chip beside the soft lock */
  hard?: Map<number, number>;
  /** box rows per holding (042): with them the lock is asked of the
   * boxes and the surplus they pin shows as bound (043) */
  boxes?: BoxRowsByHolding;
  commodityByItem: Map<string, string>;
  book: PriceBook;
  /** org pool mode (022): the rows are the pool's synthetic holdings —
   * already free stock by construction, so the free-stock switch hides
   * and the copy speaks pool */
  pool?: boolean;
  /** 045 v2: the rows are what a lens exposes — free stock already,
   * so the free-stock switch hides; the copy stays personal */
  lensed?: boolean;
  /** the lens picker, riding the end of the filter bar */
  aside?: ReactNode;
  /** 045 v3: a corner mark for a (material, tier) cell, or null */
  cellCorner?: (materialUuid: string, tier: number) => ReactNode | null;
}) {
  const prefs = usePreferences();
  const [cellCard, setCellCard] = useState<{
    row: CraftingMaterialRow;
    quality: number | null;
    quantity: number;
  } | null>(null);
  const [wtsOpen, setWtsOpen] = useState(false);
  const [qMin, setQMin] = useState('');
  const [qMax, setQMax] = useState('');
  // off (default): reserved amounts ride along as locked second lines;
  // on: quantities and values are free stock only
  const [excludeReserved, setExcludeReserved] = useState(false);
  // 024: every tier cell is priced, held or not; this switch also lists
  // the materials you hold none of (default off — the table stays the
  // size of your stock)
  const [showUnheld, setShowUnheld] = useState(false);
  // off = stock assessment: held buckets show totals, empty cells stay
  // blank (you hold zero — valid math). on = per unit (SCU or piece,
  // by what the good is counted in — 064): every cell, held
  // or not, shows the unit-price pair — the "what does q907 go for?"
  // view people actually ask each other for
  const [perScu, setPerScu] = useState(false);

  const effectiveHoldings = useMemo(() => {
    const min = qMin === '' ? null : Number(qMin);
    const max = qMax === '' ? null : Number(qMax);
    const filtered = holdings.filter((h) => {
      if (min !== null || max !== null) {
        // a quality range never matches quality-less holdings
        if (h.quality === null) return false;
        if (min !== null && h.quality < min) return false;
        if (max !== null && h.quality > max) return false;
      }
      return true;
    });
    return excludeReserved ? minusClaims(filtered, reserved, boxes) : filtered;
  }, [holdings, qMin, qMax, excludeReserved, reserved, boxes]);

  const rows = useMemo(
    () =>
      aggregateCraftingMaterials(
        effectiveHoldings, materials, items, allTiers,
        excludeReserved ? undefined : reserved,
        excludeReserved ? undefined : hard,
        excludeReserved ? undefined : boxes,
      ),
    [effectiveHoldings, materials, items, allTiers, excludeReserved, reserved, hard],
  );

  // the evaluation follows the view: filtered, and net when excluding
  const { rows: assessed, totalValue } = useMemo(
    () => assessHoldings(effectiveHoldings, commodityByItem, book),
    [effectiveHoldings, commodityByItem, book],
  );
  // keyed by the MATERIAL uuid the table rows wear: a gem held as an
  // item row assesses under its item uuid — fold it onto its commodity
  // so the row value finds it (Janalite's "—" bug, 2026-11-02)
  const valueBySubject = useMemo(() => {
    const by = new Map<string, { totalValue: number; hasUnpriced: boolean; hasLowEvidence: boolean }>();
    for (const a of assessed) {
      const key = commodityByItem.get(a.subjectUuid) ?? a.subjectUuid;
      const cur = by.get(key) ?? { totalValue: 0, hasUnpriced: false, hasLowEvidence: false };
      cur.totalValue += a.totalValue;
      cur.hasUnpriced ||= a.hasUnpriced;
      cur.hasLowEvidence ||= a.hasLowEvidence;
      by.set(key, cur);
    }
    return by;
  }, [assessed, commodityByItem]);

  // the Materials split, mirrored: minerals lead, harvestables follow,
  // alphabetical within each — and the WTS post keeps that order
  const held = rows
    .filter((r) => r.total > 0 || (perScu && showUnheld && representativeQualities([r.material.uuid], book).size > 0))
    .sort((a, b) =>
      displayMaterialName(a.material.name).localeCompare(
        displayMaterialName(b.material.name),
      ),
    );
  const groups: Array<{ key: 'mineral' | 'hand'; title: string }> = [
    { key: 'mineral', title: 'Minerals (refined ship-mining output)' },
    { key: 'hand', title: 'Harvestables (hand & ROC)' },
  ];
  const ordered = groups.flatMap((g) => held.filter((r) => r.group === g.key));

  const toTableRow = (r: CraftingMaterialRow) => {
    const value = valueBySubject.get(r.material.uuid);
    const code = elementCodeFor(r.material.name);
    const priced = representativeQualities([r.material.uuid], book);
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
      perTier: r.perTier.map((cell, tier) => {
        if (cell !== null) {
          return {
            ...cell,
            corner: cellCorner?.(r.material.uuid, tier) ?? undefined,
            trade: {
              ...tradeSignal(cell.quantity, cell.qualityValue, [r.material.uuid], book, prefs),
              perScu,
            },
          };
        }
        if (!perScu) return null;
        const rep = priced.get(tier);
        if (!rep) return null;
        const trade = tradeSignal(0, rep.quality, [r.material.uuid], book, prefs);
        if (trade.uexUnit === null && trade.kioskUnit === null) return null;
        return { quantity: 0, qualityValue: rep.fromEstimate ? rep.quality : null, trade: { ...trade, perScu } };
      }),
      total: r.total,
      reservedTotal: r.reservedTotal,
      hardTotal: r.hardTotal,
      boundTotal: r.boundTotal,
      unit: r.unit,
      actions: (
        <span
          className={styles.rowValue}
          title="stock value (best available price per bucket)"
        >
          {value && value.totalValue > 0 ? formatAuecShort(value.totalValue) : '—'}
          {value?.hasLowEvidence && (
            <span
              className={styles.unpricedMark}
              title="includes low-evidence prices — thin listings or stale data"
            >
              ⚠
            </span>
          )}
          {value?.hasUnpriced && (
            <span className={styles.unpricedMark} title="some buckets have no known price">
              *
            </span>
          )}
        </span>
      ),
    };
  };

  return (
    <>
    {/* the filter form sits above the box, the storage pages' pattern;
        the head keeps the title, the WTS action and the grand total */}
    <div className={styles.filterBar}>
      <span className={styles.filterLabel}>filter</span>
        <input
          className={styles.inputQ}
          placeholder="q ≥"
          inputMode="numeric"
          value={qMin}
          onChange={(e) => setQMin(e.target.value.replace(/\D/g, ''))}
        />
        <input
          className={styles.inputQ}
          placeholder="q ≤"
          inputMode="numeric"
          value={qMax}
          onChange={(e) => setQMax(e.target.value.replace(/\D/g, ''))}
        />
        {!pool && !lensed && (
          <label
            className={styles.switchWrap}
            title="Subtract wishlist reservations — show only what is free to sell"
          >
            <input
              type="checkbox"
              className={styles.switchInput}
              checked={excludeReserved}
              onChange={(e) => setExcludeReserved(e.target.checked)}
            />
            <span className={styles.switchTrack}>
              <span className={styles.switchKnob} />
            </span>
            free stock only
          </label>
        )}
        <label
          className={styles.switchWrap}
          title="Off: stock assessment — totals for what you hold, blank where you hold nothing. On: market price per unit in every cell — per SCU, or per piece for gems and other goods counted in pieces"
        >
          <input
            type="checkbox"
            className={styles.switchInput}
            checked={perScu}
            onChange={(e) => setPerScu(e.target.checked)}
          />
          <span className={styles.switchTrack}>
            <span className={styles.switchKnob} />
          </span>
          per unit
        </label>
        {perScu && (
          <label
            className={styles.switchWrap}
            title="Also list materials you hold none of"
          >
            <input
              type="checkbox"
              className={styles.switchInput}
              checked={showUnheld}
              onChange={(e) => setShowUnheld(e.target.checked)}
            />
            <span className={styles.switchTrack}>
              <span className={styles.switchKnob} />
            </span>
            show unheld
          </label>
        )}
        {aside}
    </div>

    <section className={styles.panel}>
      <div className={styles.head}>
        <h3 className={styles.title}>{pool ? 'Pool evaluation' : 'Stock evaluation'}</h3>
        <button
          className={styles.wtsBtn}
          disabled={held.length === 0}
          title="compose a Discord sell post from the visible stock"
          onClick={() => setWtsOpen(true)}
        >
          WTS…
        </button>
        <span className={styles.grandTotal}>{formatAuec(totalValue)} aUEC</span>
      </div>

      {held.length === 0 && (
        <p className={styles.hint}>
          {pool
            ? 'Nothing in the pool — nothing to evaluate.'
            : 'Nothing held — nothing to evaluate.'}
        </p>
      )}

      {groups.map((g) => {
        const groupRows = held.filter((r) => r.group === g.key);
        if (groupRows.length === 0) return null;
        return (
          <section key={g.key} className={styles.group}>
            <h4 className={styles.groupTitle}>{g.title}</h4>
            <TierTable
              headerLabel="Material"
              headerLabelCompact="Mat."
              onCellClick={(tableRow, tier) => {
                const r = held.find((h) => h.material.uuid === tableRow.key);
                if (!r) return;
                const cell = r.perTier[tier];
                if (cell) {
                  setCellCard({ row: r, quality: cell.qualityValue, quantity: cell.quantity });
                  return;
                }
                const rep = representativeQualities([r.material.uuid], book).get(tier);
                if (rep) setCellCard({ row: r, quality: rep.quality, quantity: 0 });
              }}
              rows={groupRows.map(toTableRow)}
            />
          </section>
        );
      })}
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
      {wtsOpen && (
        <WtsDialog
          rows={ordered.map((r) => ({
            name: r.material.name,
            unit: r.unit,
            perTier: r.perTier,
          }))}
          pool={pool}
          onClose={() => setWtsOpen(false)}
        />
      )}
    </section>
    </>
  );
}
