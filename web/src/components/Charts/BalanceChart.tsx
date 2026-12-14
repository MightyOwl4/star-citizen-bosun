/**
 * The aUEC balance by day (feature 059): each day's closing balance
 * as a stepped line — a balance holds until the next reading, it does
 * not drift — with the day's low–high as a bar behind it. Hand-drawn
 * SVG; the crosshair and tooltip follow the nearest day.
 */
import { useRef, useState } from 'react';
import { balanceScales, dayMs, niceTicks, type BalanceDay } from '@/lib/insights';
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
  const xs = days.map((d) => px(dayMs(d.day)));

  // stepped: hold the close until the next reading's day, then move
  let path = `M ${xs[0].toFixed(1)} ${py(days[0].closing).toFixed(1)}`;
  for (let i = 1; i < days.length; i += 1) {
    path += ` H ${xs[i].toFixed(1)} V ${py(days[i].closing).toFixed(1)}`;
  }
  // …and on to today, where the last reading still stands
  path += ` H ${px(x1).toFixed(1)}`;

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

  const at = hover !== null ? days[hover] : null;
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
        {days.map(
          (d, i) =>
            d.high > d.low && (
              <rect
                key={d.day}
                className={styles.range}
                x={xs[i] - 2}
                width={4}
                rx={2}
                y={py(d.high)}
                height={Math.max(1, py(d.low) - py(d.high))}
              />
            ),
        )}
        <path className={styles.line} d={path} />
        {hover !== null && (
          <line className={styles.cross} x1={xs[hover]} x2={xs[hover]} y1={M.top} y2={H - M.bottom} />
        )}
        {days.map((d, i) => (
          <circle key={d.day} className={styles.dot} cx={xs[i]} cy={py(d.closing)} r={hover === i ? 5 : 4} />
        ))}
      </svg>
      {at && hover !== null && (
        <div
          className={xs[hover] > W / 2 ? `${styles.tip} ${styles.tipFlip}` : styles.tip}
          style={{ left: `${(xs[hover] / W) * 100}%`, top: `${(py(at.closing) / H) * 100}%` }}
        >
          <div className={styles.tipTitle}>{dayWords(dayMs(at.day))}</div>
          <div className={styles.tipLine}>
            <span>closed at</span>
            <span>{exactBalance(at.closing)}</span>
          </div>
          {at.high > at.low && (
            <div className={styles.tipLine}>
              <span>low – high</span>
              <span>
                {formatBalance(at.low)} – {formatBalance(at.high)}
              </span>
            </div>
          )}
          <div className={styles.tipLine}>
            <span>readings</span>
            <span>{at.readings}</span>
          </div>
        </div>
      )}
    </div>
  );
}
