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
   * and the claims dialog behind it (onLockClick) shows the boxes */
  bound?: number;
  /** verdict mark (021 lens preview): a solid aperture glyph in the
   * cell's corner — 'full' green, 'none' red, 'part' amber. */
  verdict?: 'full' | 'none' | 'part';
  /** tooltip for the cell (explains the verdict: "exposes 1.2 of 1.7") */
  hint?: string;
  /** boxes (042) no longer add up to the holding: the warn glyph with
   * this as its tooltip — the cell stays as it is, the description is
   * what went stale */
  stale?: string;
  /** boxes (042) were never written for a held SCU holding in the
   * cell: the muted hollow-box glyph with this as its tooltip — a
   * rescan is owed, nothing is wrong */
  unknown?: string;
  /** kiosk vs UEX bucket totals + the user's worth-the-trip verdict.
   * With `quantity` 0 the cell is a priced, empty bucket: it renders
   * the per-SCU pair instead of totals (024). `unreliable` draws the
   * warning glyph with `reason` as its tooltip — never a dimmed cell. */
  trade?: {
    kioskTotal: number | null;
    uexTotal: number | null;
    worth: boolean;
    /** render the per-SCU pair even for a held bucket (Market "per SCU" switch) */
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

/** a hollow, dashed box: the description is missing, not wrong */
function UnknownBoxIcon() {
  return (
    <svg width={10} height={10} viewBox="0 0 100 100" aria-hidden>
      <rect
        x={10}
        y={10}
        width={80}
        height={80}
        rx={8}
        fill="none"
        stroke="currentColor"
        strokeWidth={11}
        strokeDasharray="22 14"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * The locked second line: the exact reserved number, the hard part as
 * a loud chip. With `onClick` it is a button — the one door to the
 * claims dialog (boxes and what the plans pin) — and its click never
 * reaches the cell's own handler.
 */
function LockLine({
  reserved,
  hard,
  onClick,
}: {
  reserved: number;
  hard?: number;
  onClick?: () => void;
}) {
  const body = (
    <>
      <LockIcon /> {formatQty(reserved)}
      {hard !== undefined && hard > 0 && (
        <span
          className={styles.hardChip}
          title="pledged or org custody — not yours to spend; withdraw first"
        >
          <LockIcon /> {formatQty(hard)}
        </span>
      )}
    </>
  );
  if (!onClick) {
    return (
      <span className={styles.reservedLine} title="reserved — your plans mean to use this">
        {body}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={styles.reservedLine}
      title="reserved — your plans mean to use this · click: boxes and claims"
      aria-label="reserved — boxes and claims"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {body}
    </button>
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
  onLockClick,
}: {
  rows: TierTableRow[];
  headerLabel: string;
  /** shown below the $compact breakpoint instead of headerLabel */
  headerLabelCompact?: string;
  onCellClick?: (row: TierTableRow, tier: number) => void;
  /** 043: the lock line becomes a button opening the row's claims —
   * boxes and what the plans pin; `tier` null from the Total column */
  onLockClick?: (row: TierTableRow, tier: number | null) => void;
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
                          {cell.verdict && (
                            <span className={styles.lensMark} data-verdict={cell.verdict}>
                              <ApertureIcon size={20} />
                            </span>
                          )}
                          {cell.quantity > 0 ? (
                            <span className={styles.qty}>
                              {formatQty(cell.quantity)}
                              {cell.stale && (
                                <span className={styles.warnMark} title={cell.stale} data-testid="stale-mark">
                                  <WarnIcon />
                                </span>
                              )}
                              {cell.unknown && (
                                <span className={styles.unknownMark} title={cell.unknown} data-testid="unknown-mark">
                                  <UnknownBoxIcon />
                                </span>
                              )}
                            </span>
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
                            <LockLine
                              reserved={cell.reserved}
                              hard={cell.hardReserved}
                              onClick={onLockClick ? () => onLockClick(row, t) : undefined}
                            />
                          )}
                          {cell.trade && (() => {
                            const t = cell.trade;
                            const perScu = t.perScu === true || cell.quantity <= 0;
                            const kiosk = perScu ? (t.kioskUnit ?? null) : t.kioskTotal;
                            const uex = perScu ? (t.uexUnit ?? null) : t.uexTotal;
                            if (kiosk === null && uex === null) return null;
                            const what = perScu ? 'per SCU' : 'total';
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
                <td className={styles.total}>
                  {row.total > 0 ? `${formatQty(row.total)} ${unitLabel}` : '—'}
                  {row.reservedTotal !== undefined && row.reservedTotal > 0 && (
                    <LockLine
                      reserved={round3(row.reservedTotal)}
                      hard={row.hardTotal !== undefined ? round3(row.hardTotal) : undefined}
                      onClick={onLockClick ? () => onLockClick(row, null) : undefined}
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
