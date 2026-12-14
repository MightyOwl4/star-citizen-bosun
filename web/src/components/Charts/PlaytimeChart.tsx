/**
 * Hours played per day (feature 060): one bar per day, the day a
 * session started on. A day the game was not started has no bar.
 * Hand-drawn SVG, the same frame as the balance candles.
 */
import { useRef, useState } from 'react';
import { durationWords, niceTicks, playSeries, type PlayDay } from '@/lib/insights';
import styles from './Charts.module.scss';

const W = 760;
const H = 260;
const M = { left: 58, right: 14, top: 12, bottom: 26 };
const MIN_SLOTS = 7;

const dayWords = (ms: number): string =>
  new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const shortDay = (ms: number): string =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function PlaytimeChart({ days, span = 90, today = Date.now() }: { days: readonly PlayDay[]; span?: number; today?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  if (days.length === 0) return null;

  const shown = playSeries(days, today).slice(-span);
  const top = Math.max(1, ...shown.map((d) => (d.played ? d.played.seconds / 3600 : 0)));
  const ticks = niceTicks(0, top, 4);
  const y1 = Math.max(top, ticks[ticks.length - 1] ?? top);
  const slots = Math.max(shown.length, MIN_SLOTS);
  const slot = (W - M.left - M.right) / slots;
  const cx = (i: number) => W - M.right - (shown.length - i - 0.5) * slot;
  const base = H - M.bottom;
  const py = (hours: number) => base - (hours / y1) * (base - M.top);
  const bar = Math.min(22, Math.max(3, slot - 2));

  const every = Math.max(1, Math.ceil(shown.length / 7));
  const xTicks = shown.map((_, i) => i).filter((i) => (shown.length - 1 - i) % every === 0);

  const move = (e: React.MouseEvent) => {
    const box = svg.current?.getBoundingClientRect();
    if (!box) return;
    const x = ((e.clientX - box.left) / box.width) * W;
    setHover(Math.min(shown.length - 1, Math.max(0, Math.round((x - cx(0)) / slot))));
  };

  const at = hover !== null ? shown[hover] : null;
  return (
    <div className={styles.root}>
      <svg
        ref={svg}
        className={styles.lineSvg}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Hours played per day"
        onMouseMove={move}
        onMouseLeave={() => setHover(null)}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line className={styles.grid} x1={M.left} x2={W - M.right} y1={py(v)} y2={py(v)} />
            <text className={styles.axisText} x={M.left - 8} y={py(v) + 4} textAnchor="end">
              {`${v} h`}
            </text>
          </g>
        ))}
        {xTicks.map((i) => (
          <text key={shown[i].ms} className={styles.axisText} x={cx(i)} y={H - 8} textAnchor="middle">
            {shortDay(shown[i].ms)}
          </text>
        ))}
        {hover !== null && <rect className={styles.slotOn} x={cx(hover) - slot / 2} width={slot} y={M.top} height={base - M.top} />}
        {shown.map((d, i) => {
          if (!d.played || d.played.seconds <= 0) return null;
          const y = Math.min(py(d.played.seconds / 3600), base - 2);
          const r = Math.min(4, bar / 2, (base - y) / 2);
          const x = cx(i) - bar / 2;
          // rounded at the top, square on the baseline
          const path = `M ${x} ${base} V ${y + r} Q ${x} ${y} ${x + r} ${y} H ${x + bar - r} Q ${x + bar} ${y} ${x + bar} ${y + r} V ${base} Z`;
          return <path key={d.ms} className={styles.bar} d={path} />;
        })}
      </svg>
      {at && hover !== null && (
        <div
          className={cx(hover) > W / 2 ? `${styles.tip} ${styles.tipFlip}` : styles.tip}
          style={{ left: `${(cx(hover) / W) * 100}%`, top: `${(py(at.played ? at.played.seconds / 3600 : 0) / H) * 100}%` }}
        >
          <div className={styles.tipTitle}>{dayWords(at.ms)}</div>
          {at.played ? (
            <>
              <div className={styles.tipLine}>
                <span>played</span>
                <span>{durationWords(at.played.seconds)}</span>
              </div>
              <div className={styles.tipLine}>
                <span>sessions</span>
                <span>{at.played.sessions}</span>
              </div>
              {at.played.sessions > 1 && (
                <div className={styles.tipLine}>
                  <span>longest</span>
                  <span>{durationWords(at.played.longest)}</span>
                </div>
              )}
            </>
          ) : (
            <div className={styles.tipLine}>
              <span>not played</span>
              <span>—</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
