import type { ReactNode } from 'react';
import { formatAuecShort } from '@/lib/auec';
import { QUALITY_BRACKETS, tierTitle } from '@/lib/quality';
import { formatQty } from '@/lib/quantity';
import styles from './TierTable.module.scss';

// Highest quality first — the tiers players chase lead the table.
const TIERS_DESC = Array.from({ length: 8 }, (_, i) => 7 - i);

export interface TierCell {
  quantity: number;
  qualityValue: number | null;
  /** kiosk vs UEX bucket totals + the user's worth-the-trip verdict */
  trade?: { kioskTotal: number | null; uexTotal: number | null; worth: boolean };
}

export interface TierTableRow {
  key: string;
  /** first-column content — material tile + name, location name, … */
  header: ReactNode;
  /** indexed by tier 0–7 (the table renders them descending) */
  perTier: ReadonlyArray<TierCell | null>;
  total: number;
  unit: 'scu' | 'count';
  /** optional trailing actions cell; column appears if any row has one */
  actions?: ReactNode;
}

/**
 * Quality-tier grid (T7→T0 with bracket ranges, crosshair hover,
 * per-row totals). The first column and the actions column are the
 * caller's; populated cells become clickable when onCellClick is given.
 */
export function TierTable({
  rows,
  headerLabel,
  headerLabelCompact,
  onCellClick,
}: {
  rows: TierTableRow[];
  headerLabel: string;
  /** shown below the $compact breakpoint instead of headerLabel */
  headerLabelCompact?: string;
  onCellClick?: (row: TierTableRow, tier: number) => void;
}) {
  const hasActions = rows.some((r) => r.actions !== undefined);
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th className={styles.headCol}>
              <span className={styles.headFull}>{headerLabel}</span>
              {headerLabelCompact && (
                <span className={styles.headAbbr}>{headerLabelCompact}</span>
              )}
            </th>
            {TIERS_DESC.map((t) => (
              <th key={t} className={styles.tierCol} title={tierTitle(t)}>
                T{t}
                <small className={styles.range}>
                  ({QUALITY_BRACKETS[t][0]}–{QUALITY_BRACKETS[t][1]})
                </small>
              </th>
            ))}
            <th className={styles.totalCol}>Total</th>
            {hasActions && <th className={styles.actionsCol} />}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const unitLabel = row.unit === 'scu' ? 'SCU' : '×';
            return (
              <tr key={row.key} className={row.total > 0 ? styles.row : styles.rowEmpty}>
                <td className={styles.headCol}>{row.header}</td>
                {TIERS_DESC.map((t) => {
                  const cell = row.perTier[t] ?? null;
                  const clickable = cell !== null && onCellClick !== undefined;
                  return (
                    <td
                      key={t}
                      className={styles.cell}
                      data-clickable={clickable || undefined}
                      onClick={clickable ? () => onCellClick(row, t) : undefined}
                    >
                      {cell ? (
                        <>
                          <span className={styles.qty}>{formatQty(cell.quantity)}</span>
                          {cell.qualityValue !== null && (
                            <span className={styles.q}>q{cell.qualityValue}</span>
                          )}
                          {cell.trade &&
                            (cell.trade.kioskTotal !== null || cell.trade.uexTotal !== null) && (
                              <span className={styles.tradeLine}>
                                <span
                                  className={styles.kioskPrice}
                                  title="kiosk total (terminal average)"
                                >
                                  {cell.trade.kioskTotal !== null
                                    ? formatAuecShort(cell.trade.kioskTotal)
                                    : '·'}
                                </span>
                                <span
                                  className={
                                    cell.trade.worth ? styles.uexWorth : styles.uexMuted
                                  }
                                  title={
                                    cell.trade.worth
                                      ? 'UEX offers total — clears your worth-the-trip bar'
                                      : 'UEX offers total — below your thresholds (or thin evidence)'
                                  }
                                >
                                  {cell.trade.uexTotal !== null
                                    ? formatAuecShort(cell.trade.uexTotal)
                                    : '·'}
                                </span>
                              </span>
                            )}
                        </>
                      ) : (
                        <span className={styles.zero}>·</span>
                      )}
                    </td>
                  );
                })}
                <td className={styles.total}>
                  {row.total > 0 ? `${formatQty(row.total)} ${unitLabel}` : '—'}
                </td>
                {hasActions && <td className={styles.actions}>{row.actions}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
