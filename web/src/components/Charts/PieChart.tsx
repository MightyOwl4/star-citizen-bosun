/**
 * A donut with its legend (feature 059). Hand-drawn SVG, no chart
 * library. Slices arrive already ranked and folded (`topSlices`);
 * colours are taken in slot order, "Other" is a neutral. The legend
 * names every slice with its value and share, so colour is never the
 * only way to tell them apart.
 */
import { useRef, useState } from 'react';
import { OTHER_KEY, shareWords, type Slice } from '@/lib/insights';
import styles from './Charts.module.scss';

const R = 100;
const R_IN = 60;

const colorOf = (slice: Slice, index: number): string =>
  slice.key === OTHER_KEY ? 'var(--chart-other)' : `var(--chart-${(index % 8) + 1})`;

const point = (r: number, angle: number): string =>
  `${(r * Math.sin(angle)).toFixed(3)} ${(-r * Math.cos(angle)).toFixed(3)}`;

/** A ring segment from angle a to b (radians, clockwise from 12 o'clock). */
function segment(a: number, b: number): string {
  // a full ring cannot be one arc: split it in two
  if (b - a >= Math.PI * 2 - 1e-6) {
    const mid = a + Math.PI;
    return `${segment(a, mid)} ${segment(mid, b - 1e-4)}`;
  }
  const large = b - a > Math.PI ? 1 : 0;
  return `M ${point(R, a)} A ${R} ${R} 0 ${large} 1 ${point(R, b)} L ${point(R_IN, b)} A ${R_IN} ${R_IN} 0 ${large} 0 ${point(R_IN, a)} Z`;
}

export function PieChart({
  slices,
  format,
  centerLabel,
  ariaLabel,
}: {
  slices: readonly Slice[];
  format: (value: number) => string;
  /** what the total in the middle counts: "boardings", "SCU" */
  centerLabel: string;
  ariaLabel: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; flip: boolean } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  if (total <= 0) return null;

  let angle = 0;
  const arcs = slices.map((s) => {
    const from = angle;
    angle += (s.value / total) * Math.PI * 2;
    return { from, to: angle };
  });

  const move = (e: React.MouseEvent, index: number) => {
    const box = wrap.current?.getBoundingClientRect();
    if (!box) return;
    setHover(index);
    setTip({ x: e.clientX - box.left, y: e.clientY - box.top, flip: e.clientX - box.left > box.width / 2 });
  };
  const leave = () => {
    setHover(null);
    setTip(null);
  };

  return (
    <div className={`${styles.root} ${styles.pie}`} ref={wrap}>
      <svg className={styles.pieSvg} viewBox="-104 -104 208 208" role="img" aria-label={ariaLabel}>
        {slices.map((s, i) => (
          <path
            key={s.key}
            d={segment(arcs[i].from, arcs[i].to)}
            fillRule="evenodd"
            className={hover !== null && hover !== i ? `${styles.slice} ${styles.sliceDim}` : styles.slice}
            style={{ fill: colorOf(s, i) }}
            onMouseMove={(e) => move(e, i)}
            onMouseLeave={leave}
          />
        ))}
        <text className={styles.centerValue} y="2">
          {format(total)}
        </text>
        <text className={styles.centerLabel} y="20">
          {centerLabel}
        </text>
      </svg>
      <ul className={styles.legend}>
        {slices.map((s, i) => (
          <li
            key={s.key}
            className={hover === i ? `${styles.legendRow} ${styles.legendRowOn}` : styles.legendRow}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <span className={styles.swatch} style={{ background: colorOf(s, i) }} />
            <span className={styles.legendName} title={s.label}>
              {s.label}
            </span>
            <span className={styles.legendValue}>{format(s.value)}</span>
            <span className={styles.legendShare}>{shareWords(s.value, total)}</span>
          </li>
        ))}
      </ul>
      {tip && hover !== null && (
        <div className={tip.flip ? `${styles.tip} ${styles.tipFlip}` : styles.tip} style={{ left: tip.x, top: tip.y }}>
          <div className={styles.tipTitle}>{slices[hover].label}</div>
          <div className={styles.tipLine}>
            <span>{centerLabel}</span>
            <span>
              {format(slices[hover].value)} · {shareWords(slices[hover].value, total)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
