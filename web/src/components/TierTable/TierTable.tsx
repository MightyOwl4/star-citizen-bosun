import type { ReactNode } from 'react';
import { ApertureIcon, LockIcon } from '@/components/Icons/Icons';
import { formatAuecShort } from '@/lib/auec';
import { QUALITY_BRACKETS, tierTitle } from '@/lib/quality';
import { formatQty, round3 } from '@/lib/quantity';
import styles from './TierTable.module.scss';

// Highest quality first — the tiers players chase lead the table.
const TIERS_DESC = Array.from({ length: 8 }, (_, i) => 7 - i);

export interface TierCell {
  quantity: number;
  qualityValue: number | null;
  /** wishlist-reserved amount inside `quantity` — renders as a locked
   * second line under the primary quantity */
  reserved?: number;
  /** the HARD part of `reserved` (pledged / org custody): rendered as
   * a loud chip beside the soft lock — withdrawing is the only way out */
  hardReserved?: number;
  /** 043: stock sitting in a box the lock pins — neither free nor
   * claimed. Carried, not drawn: the lock line stays the exact number
   * and the claims dialog behind the cell (Materials) shows the boxes */
  bound?: number;
  /** verdict mark (021 lens preview): a solid aperture glyph in the
   * cell's corner — 'full' green, 'none' red, 'part' amber. */
  verdict?: 'full' | 'none' | 'part';
  /** tooltip for the cell (explains the verdict: "exposes 1.2 of 1.7") */
  hint?: string;
  /** 045 v3: a mark pinned to the cell's top-right corner, out of the
   * flow (the UEX wordmark on a cell a listing answers for) */
  corner?: ReactNode;
  /** boxes (042) add up to MORE than the holding (043 v2: over):
   * something left without naming a box — the box mark in the
   * cell's corner, in the warning colour, with this as its tooltip */
  stale?: string;
  /** boxes (042) were never written for a held SCU holding in the
   * cell: the muted box mark with this as its tooltip — a scan is
   * owed, nothing is wrong */
  unknown?: string;
  /** boxes (043 v2) add up to LESS than the holding: the rest is
   * undescribed — the same muted box mark, a scan is owed */
  partial?: string;
  /** kiosk vs UEX bucket totals + the user's worth-the-trip verdict.
   * With `quantity` 0 the cell is a priced, empty bucket: it renders
   * the per-unit pair instead of totals (024; per SCU or per piece
   * by the row's unit, 064). `unreliable` draws the
   * warning glyph with `reason` as its tooltip — never a dimmed cell. */
  trade?: {
    kioskTotal: number | null;
    uexTotal: number | null;
    worth: boolean;
    /** render the per-unit pair even for a held bucket (Market "per unit" switch) */
    perScu?: boolean;
    kioskUnit?: number | null;
    uexUnit?: number | null;
    unreliable?: boolean;
    reason?: string | null;
  };
}

export interface TierTableRow {
  key: string;
  /** first-column content — material tile + name, location name, … */
  header: ReactNode;
  /** indexed by tier 0–7 (the table renders them descending) */
  perTier: ReadonlyArray<TierCell | null>;
  total: number;
  /** wishlist-reserved amount inside `total` */
  reservedTotal?: number;
  /** the HARD part of `reservedTotal` (pledged / org custody) */
  hardTotal?: number;
  /** 043: the box-bound part of `total` */
  boundTotal?: number;
  unit: 'scu' | 'count';
  /** optional trailing actions cell; column appears if any row has one */
  actions?: ReactNode;
}

function WarnIcon() {
  return (
    <svg width={10} height={10} viewBox="0 0 100 100" aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth={11} strokeLinejoin="round" strokeLinecap="round">
        <path d="M50,14 L92,86 L8,86 Z" />
        <path d="M50,40 V60" />
        <path d="M50,72 V73" />
      </g>
    </svg>
  );
}

/** the box description is in question: the hollow frame the box
 * glyphs (042) use for a 1/2 SCU or partial box, a question mark in
 * it — pinned to the cell's corner like the UEX mark, out of the flow */
function BoxQueryIcon() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <rect x={6} y={6} width={88} height={88} rx={4} fill="none" stroke="currentColor" strokeWidth={9} />
      <text x={50} y={76} textAnchor="middle" fontSize={68} fontWeight={800} fill="currentColor">
        ?
      </text>
    </svg>
  );
}

/** The locked second line: the exact reserved number, the hard part
 * as a loud chip. Plain text — the cell around it is the click target
 * (043: the claims dialog behind a Materials cell). */
function LockLine({ reserved, hard }: { reserved: number; hard?: number }) {
  return (
    <span className={styles.reservedLine} title="reserved — your plans mean to use this">
      <LockIcon /> {formatQty(reserved)}
      {hard !== undefined && hard > 0 && (
        <span
          className={styles.hardChip}
          title="pledged or org custody — not yours to spend; withdraw first"
        >
          <LockIcon /> {formatQty(hard)}
        </span>
      )}
    </span>
  );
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
  onTotalClick,
}: {
  rows: TierTableRow[];
  headerLabel: string;
  /** shown below the $compact breakpoint instead of headerLabel */
  headerLabelCompact?: string;
  onCellClick?: (row: TierTableRow, tier: number) => void;
  /** the Total cell of a held row becomes clickable too (043: the
   * claims dialog over every tier) */
  onTotalClick?: (row: TierTableRow) => void;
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
                      title={cell?.hint}
                      onClick={clickable ? () => onCellClick(row, t) : undefined}
                    >
                      {cell ? (
                        <>
                          {(cell.corner || cell.stale || cell.unknown || cell.partial) && (
                            <span className={styles.corner}>
                              {cell.corner}
                              {(cell.stale || cell.unknown || cell.partial) && (
                                <span
                                  className={styles.boxMark}
                                  data-kind={cell.stale ? 'stale' : 'owed'}
                                  data-testid="box-mark"
                                  title={[cell.stale, cell.unknown, cell.partial].filter(Boolean).join('\n')}
                                >
                                  <BoxQueryIcon />
                                </span>
                              )}
                            </span>
                          )}
                          {cell.verdict && (
                            <span className={styles.lensMark} data-verdict={cell.verdict}>
                              <ApertureIcon size={20} />
                            </span>
                          )}
                          {cell.quantity > 0 ? (
                            <span className={styles.qty}>{formatQty(cell.quantity)}</span>
                          ) : (
                            <span
                              className={styles.zero}
                              // the phrasing belongs to 024's priced empty
                              // buckets; elsewhere the cell's own hint speaks
                              title={cell.trade ? 'nothing held — market price only' : undefined}
                            >
                              ·
                            </span>
                          )}
                          {cell.qualityValue !== null && (
                            <span className={styles.q}>q{cell.qualityValue}</span>
                          )}
                          {cell.reserved !== undefined && cell.reserved > 0 && (
                            <LockLine reserved={cell.reserved} hard={cell.hardReserved} />
                          )}
                          {cell.trade && (() => {
                            const t = cell.trade;
                            const perScu = t.perScu === true || cell.quantity <= 0;
                            const kiosk = perScu ? (t.kioskUnit ?? null) : t.kioskTotal;
                            const uex = perScu ? (t.uexUnit ?? null) : t.uexTotal;
                            if (kiosk === null && uex === null) return null;
                            // 064: name the unit the row is counted in
                            const what = perScu
                              ? row.unit === 'scu' ? 'per SCU' : 'per piece'
                              : 'total';
                            return (
                              <span className={styles.tradeLine}>
                                <span
                                  className={styles.kioskPrice}
                                  title={`kiosk ${what} (terminal average)`}
                                >
                                  {kiosk !== null ? formatAuecShort(kiosk) : '·'}
                                </span>
                                <span
                                  className={t.worth ? styles.uexWorth : styles.uexNeutral}
                                  title={
                                    (t.worth
                                      ? `UEX ${what} — clears your worth-the-trip bar`
                                      : `UEX ${what} — below your thresholds`) +
                                    (t.unreliable ? ` · unreliable: ${t.reason ?? 'thin evidence'}` : '')
                                  }
                                >
                                  {uex !== null ? formatAuecShort(uex) : '·'}
                                  {t.unreliable && uex !== null && (
                                    <span
                                      className={styles.warnMark}
                                      title={`unreliable price: ${t.reason ?? 'thin evidence'}`}
                                      data-testid="warn-mark"
                                    >
                                      <WarnIcon />
                                    </span>
                                  )}
                                </span>
                              </span>
                            );
                          })()}
                        </>
                      ) : (
                        <span className={styles.zero}>·</span>
                      )}
                    </td>
                  );
                })}
                <td
                  className={styles.total}
                  data-clickable={(onTotalClick !== undefined && row.total > 0) || undefined}
                  onClick={onTotalClick && row.total > 0 ? () => onTotalClick(row) : undefined}
                >
                  {row.total > 0 ? `${formatQty(row.total)} ${unitLabel}` : '—'}
                  {row.reservedTotal !== undefined && row.reservedTotal > 0 && (
                    <LockLine
                      reserved={round3(row.reservedTotal)}
                      hard={row.hardTotal !== undefined ? round3(row.hardTotal) : undefined}
                    />
                  )}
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
