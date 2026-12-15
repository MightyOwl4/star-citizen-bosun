/**
 * The aUEC balance as daily candles (feature 059), the way a trading
 * chart draws a price: a played day is a candle — the body from the
 * day's opening to its closing balance, the wick from its low to its
 * high. A day that ended higher is hollow and green, one that ended
 * lower is filled and red, so direction never rests on colour alone.
 * A day without readings has no candle: a dashed line carries the
 * last close across it. Hand-drawn SVG; the crosshair and tooltip
 * follow the nearest day. A day that was estimated (061) carries a
 * small dot under its lane.
 */
import { useRef, useState } from 'react';
import { dailySeries, niceTicks, seriesWindow, type BalanceDay } from '@/lib/insights';
import { exactBalance, formatBalance } from '@/lib/logbook';
import styles from './Charts.module.scss';

const W = 760;
const H = 300;
const M = { left: 58, right: 14, top: 12, bottom: 32 };
/** the plot is never narrower than this many day slots */
const MIN_SLOTS = 7;

const dayWords = (ms: number): string =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const signed = (n: number): string => `${n > 0 ? '▲ +' : n < 0 ? '▼ −' : ''}${formatBalance(Math.abs(n))}`;

export function BalanceChart({
  days,
  span = 90,
  today = Date.now(),
}: {
  days: readonly BalanceDay[];
  /** how many days back from today the plot shows */
  span?: number;
  today?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  if (days.length === 0) return null;

  const { shown, y0, y1 } = seriesWindow(dailySeries(days, today), span);
  const slots = Math.max(shown.length, MIN_SLOTS);
  const slot = (W - M.left - M.right) / slots;
  // right-aligned: today sits at the right edge whatever the count
  const cx = (i: number) => W - M.right - (shown.length - i - 0.5) * slot;
  const py = (v: number) => H - M.bottom - ((v - y0) / (y1 - y0 || 1)) * (H - M.top - M.bottom);
  const body = Math.min(16, Math.max(3, slot * 0.62));

  const every = Math.max(1, Math.ceil(shown.length / 7));
  const xTicks = shown.map((_, i) => i).filter((i) => (shown.length - 1 - i) % every === 0);

  const move = (e: React.MouseEvent) => {
    const box = svg.current?.getBoundingClientRect();
    if (!box) return;
    const x = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round((x - cx(0)) / slot);
    setHover(Math.min(shown.length - 1, Math.max(0, i)));
  };

  const at = hover !== null ? shown[hover] : null;
  return (
    <div className={styles.root}>
      <svg
        ref={svg}
        className={styles.lineSvg}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="aUEC balance, daily candles"
        onMouseMove={move}
        onMouseLeave={() => setHover(null)}
      >
        {niceTicks(y0, y1).map((v) => (
          <g key={v}>
            <line className={styles.grid} x1={M.left} x2={W - M.right} y1={py(v)} y2={py(v)} />
            <text className={styles.axisText} x={M.left - 8} y={py(v) + 4} textAnchor="end">
              {formatBalance(v)}
            </text>
          </g>
        ))}
        {xTicks.map((i) => (
          <text key={shown[i].ms} className={styles.axisText} x={cx(i)} y={H - 8} textAnchor="middle">
            {dayWords(shown[i].ms)}
          </text>
        ))}
        {hover !== null && <rect className={styles.slotOn} x={cx(hover) - slot / 2} width={slot} y={M.top} height={H - M.top - M.bottom} />}
        {shown.map((d, i) => {
          const x = cx(i);
          if (!d.played) {
            return <line key={d.ms} className={styles.idle} x1={x - slot / 2} x2={x + slot / 2} y1={py(d.closing)} y2={py(d.closing)} />;
          }
          const { opening, closing, low, high } = d.played;
          const up = closing >= opening;
          const top = py(Math.max(opening, closing));
          const height = Math.max(2, py(Math.min(opening, closing)) - top);
          return (
            <g key={d.ms} className={up ? styles.candleUp : styles.candleDown}>
              <line className={styles.wick} x1={x} x2={x} y1={py(high)} y2={py(low)} />
              <rect className={styles.candleBody} x={x - body / 2} width={body} y={top} height={height} rx={1} />
              {d.played.estimated && (
                <circle className={styles.estimated} data-estimated cx={x} cy={H - M.bottom + 6} r={Math.min(2.5, Math.max(1.5, slot / 4))} />
              )}
            </g>
          );
        })}
      </svg>
      {at && hover !== null && (
        <div
          className={cx(hover) > W / 2 ? `${styles.tip} ${styles.tipFlip}` : styles.tip}
          style={{ left: `${(cx(hover) / W) * 100}%`, top: `${(py(at.played ? at.played.high : at.closing) / H) * 100}%` }}
        >
          <div className={styles.tipTitle}>
            {dayWords(at.ms)}
            {at.played && at.played.closing !== at.played.opening && ` · ${signed(at.played.closing - at.played.opening)}`}
          </div>
          {at.played ? (
            <>
              {(
                [
                  ['opened', at.played.opening],
                  ['high', at.played.high],
                  ['low', at.played.low],
                  ['closed', at.played.closing],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className={styles.tipLine}>
                  <span>{label}</span>
                  <span>{exactBalance(value)}</span>
                </div>
              ))}
              <div className={styles.tipLine}>
                <span>{at.played.estimated ? 'estimated' : 'readings'}</span>
                <span>{at.played.estimated ? 'from your logbook' : at.played.readings}</span>
              </div>
            </>
          ) : (
            <>
              <div className={styles.tipLine}>
                <span>unchanged</span>
                <span>{exactBalance(at.closing)}</span>
              </div>
              <div className={styles.tipLine}>
                <span>no readings</span>
                <span>not played</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
