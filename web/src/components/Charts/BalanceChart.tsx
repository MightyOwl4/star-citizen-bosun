/**
 * The aUEC balance by day (feature 059): one point per calendar day,
 * as a stepped line. A day without readings keeps the last closing
 * balance, so the line runs flat across days the game was not played;
 * a played day carries a dot and its low–high as a bar behind it.
 * Hand-drawn SVG; the crosshair and tooltip follow the nearest day.
 */
import { useRef, useState } from 'react';
import { balanceScales, dailySeries, niceTicks, type BalanceDay } from '@/lib/insights';
import { exactBalance, formatBalance } from '@/lib/logbook';
import styles from './Charts.module.scss';

const W = 760;
const H = 280;
const M = { left: 58, right: 14, top: 12, bottom: 26 };
const DAY_MS = 86_400_000;

const dayWords = (ms: number): string =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function BalanceChart({ days, today = Date.now() }: { days: readonly BalanceDay[]; today?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  if (days.length === 0) return null;

  const { x0, x1, y0, y1 } = balanceScales(days, today);
  const px = (ms: number) => M.left + ((ms - x0) / (x1 - x0 || 1)) * (W - M.left - M.right);
  const py = (v: number) => H - M.bottom - ((v - y0) / (y1 - y0 || 1)) * (H - M.top - M.bottom);
  const series = dailySeries(days, today);
  const xs = series.map((d) => px(d.ms));

  // stepped: hold yesterday's close up to the day, then move to its own
  let path = `M ${xs[0].toFixed(1)} ${py(series[0].closing).toFixed(1)}`;
  for (let i = 1; i < series.length; i += 1) {
    path += ` H ${xs[i].toFixed(1)}`;
    if (series[i].closing !== series[i - 1].closing) path += ` V ${py(series[i].closing).toFixed(1)}`;
  }
  const dotR = series.length > 30 ? 3 : 4;

  const span = Math.round((x1 - x0) / DAY_MS);
  const every = Math.max(1, Math.ceil(span / 6));
  const xTicks: number[] = [];
  for (let d = 0; d <= span; d += every) xTicks.push(x1 - d * DAY_MS);

  const move = (e: React.MouseEvent) => {
    const box = svg.current?.getBoundingClientRect();
    if (!box) return;
    const x = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    for (let i = 1; i < xs.length; i += 1) {
      if (Math.abs(xs[i] - x) < Math.abs(xs[best] - x)) best = i;
    }
    setHover(best);
  };

  const at = hover !== null ? series[hover] : null;
  return (
    <div className={styles.root}>
      <svg
        ref={svg}
        className={styles.lineSvg}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="aUEC balance by day"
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
        {xTicks.map((ms) => (
          <text key={ms} className={styles.axisText} x={px(ms)} y={H - 8} textAnchor="middle">
            {dayWords(ms)}
          </text>
        ))}
        {series.map(
          (d, i) =>
            d.played &&
            d.played.high > d.played.low && (
              <rect
                key={d.ms}
                className={styles.range}
                x={xs[i] - 2}
                width={4}
                rx={2}
                y={py(d.played.high)}
                height={Math.max(1, py(d.played.low) - py(d.played.high))}
              />
            ),
        )}
        <path className={styles.line} d={path} />
        {hover !== null && (
          <line className={styles.cross} x1={xs[hover]} x2={xs[hover]} y1={M.top} y2={H - M.bottom} />
        )}
        {series.map(
          (d, i) =>
            (d.played || hover === i) && (
              <circle
                key={d.ms}
                className={d.played ? styles.dot : styles.dotIdle}
                cx={xs[i]}
                cy={py(d.closing)}
                r={hover === i ? dotR + 1 : dotR}
              />
            ),
        )}
      </svg>
      {at && hover !== null && (
        <div
          className={xs[hover] > W / 2 ? `${styles.tip} ${styles.tipFlip}` : styles.tip}
          style={{ left: `${(xs[hover] / W) * 100}%`, top: `${(py(at.closing) / H) * 100}%` }}
        >
          <div className={styles.tipTitle}>{dayWords(at.ms)}</div>
          <div className={styles.tipLine}>
            <span>{at.played ? 'closed at' : 'unchanged'}</span>
            <span>{exactBalance(at.closing)}</span>
          </div>
          {at.played && at.played.high > at.played.low && (
            <div className={styles.tipLine}>
              <span>low – high</span>
              <span>
                {formatBalance(at.played.low)} – {formatBalance(at.played.high)}
              </span>
            </div>
          )}
          <div className={styles.tipLine}>
            <span>{at.played ? 'readings' : 'no readings'}</span>
            <span>{at.played ? at.played.readings : 'not played'}</span>
          </div>
        </div>
      )}
    </div>
  );
}
