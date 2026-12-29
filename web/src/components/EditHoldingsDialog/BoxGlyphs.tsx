/**
 * Box glyphs (042): a holding's boxes drawn at letter height instead
 * of spelled out. The square is the 4 SCU footprint: 1 SCU fills one
 * quadrant, 2 SCU the bottom two, 4 SCU the whole square; the
 * eighth-SCU box is the square with a pick and crystals in it, after
 * the mark the game paints on that crate (our own drawing); 8 SCU and up
 * are a longer solid box with the size knocked out of it. The display
 * rule (spec 042 §3) is `{box icon} {qty}`: the glyph is followed by
 * the SCU inside the box, except a full 8+ box whose glyph already
 * says its size; a stack takes `{count}×` in front; two or more
 * partials collapse into one "small pieces" glyph with the box count
 * and their volume.
 * The exact text (describeBox) stays as the strip's label and hover.
 */
import { useId } from 'react';
import { describeBox, groupBoxes, type BoxGroup, type BoxSpec } from '@/lib/boxes';
import { formatQty } from '@/lib/quantity';
import styles from './EditHoldingsDialog.module.scss';

const STROKE = 9;

/** one box of the given capacity, 1em tall */
export function BoxGlyph({ capacity }: { capacity: number }) {
  const id = useId();
  if (capacity < 1) {
    return (
      <svg className={styles.glyph} viewBox="0 0 100 100" aria-hidden>
        <rect x={6} y={6} width={88} height={88} rx={4} fill="none" stroke="currentColor" strokeWidth={STROKE} />
        <path d="M22 70 L40 38" stroke="currentColor" strokeWidth={8} strokeLinecap="round" fill="none" />
        <path d="M24 34 Q40 22 54 38" stroke="currentColor" strokeWidth={8} strokeLinecap="round" fill="none" />
        <path
          d="M58 84 L55 60 L63 46 L71 60 L68 84 Z M72 84 L74 70 L82 62 L86 72 L82 84 Z M54 84 L52 72 L44 64 L40 74 L44 84 Z"
          fill="currentColor"
        />
      </svg>
    );
  }
  if (capacity >= 8) {
    // solid, 1.6em wide, the size cut out of it (theme-safe: no second colour)
    return (
      <svg className={styles.glyphWide} viewBox="0 0 160 100" aria-hidden>
        <mask id={id}>
          <rect x={0} y={0} width={160} height={100} fill="#fff" />
          <text
            x={80}
            y={74}
            textAnchor="middle"
            fontSize={66}
            fontWeight={700}
            style={{ fontFamily: "var(--font-mono), monospace" }}
            fill="#000"
          >
            {capacity}
          </text>
        </mask>
        <rect x={4} y={6} width={152} height={88} rx={6} fill="currentColor" mask={`url(#${id})`} />
      </svg>
    );
  }
  return (
    <svg className={styles.glyph} viewBox="0 0 100 100" aria-hidden>
      {capacity >= 4 ? (
        <rect x={6} y={6} width={88} height={88} rx={4} fill="currentColor" />
      ) : (
        <>
          <rect x={6} y={6} width={88} height={88} rx={4} fill="none" stroke="currentColor" strokeWidth={STROKE} />
          {capacity >= 2 && <rect x={15} y={52} width={33} height={33} fill="currentColor" />}
          <rect x={52} y={52} width={33} height={33} fill="currentColor" />
        </>
      )}
    </svg>
  );
}

/** "small pieces": a square holding a few odd-filled bits */
export function ChurnGlyph() {
  return (
    <svg className={styles.glyph} viewBox="0 0 100 100" aria-hidden>
      <rect x={6} y={6} width={88} height={88} rx={4} fill="none" stroke="currentColor" strokeWidth={STROKE} />
      <g fill="currentColor">
        <rect x={16} y={62} width={22} height={22} />
        <rect x={44} y={70} width={14} height={14} />
        <rect x={64} y={56} width={20} height={28} />
        <rect x={24} y={34} width={14} height={14} />
        <rect x={54} y={26} width={18} height={18} />
      </g>
    </svg>
  );
}

const describeGroup = (g: BoxGroup): string =>
  g.kind === 'box'
    ? describeBox({ capacity: g.capacity, fill: g.fill, count: g.count })
    : `${g.boxes} boxes · ${formatQty(g.volume)} SCU: ${g.lines.map(describeBox).join(', ')}`;

/** the strip of glyphs for a holding's boxes; `unboxed` when there are none */
export function BoxesStrip({ boxes }: { boxes: readonly BoxSpec[] }) {
  if (boxes.length === 0) return <span className={styles.boxesText}>unboxed</span>;
  const groups = groupBoxes(boxes);
  const label = boxes.map(describeBox).join(', ');
  return (
    <span className={styles.boxesStrip} role="img" aria-label={label}>
      {groups.map((g, i) => (
        <span key={i} className={styles.boxGroup} title={describeGroup(g)}>
          {g.kind === 'box' ? (
            <>
              {g.count > 1 && <span className={styles.boxCount}>{g.count}×</span>}
              <BoxGlyph capacity={g.capacity} />
              {/* a big box already carries its size; its fill follows only when it is not full */}
              {(g.capacity < 8 || g.fill !== g.capacity) && (
                <span className={styles.boxFill}>{formatQty(g.fill)}</span>
              )}
            </>
          ) : (
            <>
              <ChurnGlyph />
              <span className={styles.boxFill}>
                {g.boxes} boxes · {formatQty(g.volume)} SCU
              </span>
            </>
          )}
        </span>
      ))}
    </span>
  );
}
