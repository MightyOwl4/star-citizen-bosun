/**
 * Boxes disclosure (042) under a material SCU line of the edit dialog:
 * the holding's container rows — count × capacity at a fill, full
 * toggle, remove, add — and "Set total from boxes", which writes the
 * rows and the summed quantity in one go (set_holding_boxes). A stale
 * chip appears when the holding's quantity no longer matches the
 * boxes: the description is what went stale, never the holding.
 * "Copy" puts the boxes on the clipboard as chat text (boxesAsText),
 * no dialog — the label says "Copied ✓" for a moment.
 */
import { useEffect, useMemo, useState } from 'react';
import { useHoldingBoxes, useSetHoldingBoxes } from '@/lib/api/boxes';
import {
  CAPACITIES,
  boxesAsText,
  fillIsFull,
  isStale,
  undescribedOf,
  staleSince,
  sumBoxes,
  toSpec,
  validateBox,
  type BoxSpec,
} from '@/lib/boxes';
import { formatQty, round3 } from '@/lib/quantity';
import type { HoldingBoxRow } from '@/types/materials';
import { BoxesStrip } from './BoxGlyphs';
import styles from './EditHoldingsDialog.module.scss';

interface Line {
  capacity: number;
  fill: string;
  count: string;
}

const NONE: HoldingBoxRow[] = [];

const lineOf = (b: BoxSpec): Line => ({ capacity: b.capacity, fill: String(b.fill), count: String(b.count) });
const specOf = (l: Line): BoxSpec => ({ capacity: l.capacity, fill: Number(l.fill), count: Number(l.count) });
const sameLines = (a: Line[], b: Line[]) =>
  a.length === b.length && a.every((x, i) => x.capacity === b[i].capacity && x.fill === b[i].fill && x.count === b[i].count);

export function BoxesPanel({
  holdingId,
  place,
  quantity,
  disabled,
  onError,
}: {
  holdingId: number;
  place: string;
  /** the holding's quantity as the ledger has it (stale = differs from the boxes) */
  quantity: number;
  disabled: boolean;
  onError: (message: string | null) => void;
}) {
  const boxes = useHoldingBoxes();
  const setBoxes = useSetHoldingBoxes();
  const rows: HoldingBoxRow[] = useMemo(() => boxes.data?.get(holdingId) ?? NONE, [boxes.data, holdingId]);
  const stored = rows.map(toSpec);

  const [lines, setLines] = useState<Line[]>(() => stored.map(lineOf));
  const [seeded, setSeeded] = useState<Line[]>(() => stored.map(lineOf));
  // the rows change under us (a save, a scan): re-seed an untouched editor
  useEffect(() => {
    const fresh = rows.map(toSpec).map(lineOf);
    if (sameLines(fresh, seeded)) return;
    setLines((prev) => (sameLines(prev, seeded) ? fresh : prev));
    setSeeded(fresh);
  }, [rows, seeded]);

  const specs = lines.map(specOf);
  const problems = specs.map(validateBox);
  const valid = problems.every((p) => p === null);
  const dirty = !sameLines(lines, seeded);
  const total = valid ? sumBoxes(specs) : null;
  const stale = isStale(quantity, stored);
  const undescribed = undescribedOf(quantity, stored);
  const since = staleSince(rows);
  const busy = disabled || setBoxes.isPending;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(boxesAsText(specs));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const patch = (i: number, p: Partial<Line>) =>
    setLines((prev) => prev.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const add = () => setLines((prev) => [...prev, { capacity: 1, fill: '1', count: '1' }]);
  const remove = (i: number) => setLines((prev) => prev.filter((_, j) => j !== i));

  const apply = async (next: BoxSpec[]) => {
    onError(null);
    try {
      await setBoxes.mutateAsync({ holdingId, boxes: next });
    } catch (e) {
      onError((e as Error).message);
    }
  };

  return (
    <details className={styles.boxes}>
      <summary className={styles.boxesSummary}>
        <span className={styles.boxesLabel}>Boxes</span>
        <BoxesStrip boxes={stored} />
        {stale && (
          <span
            className={styles.staleChip}
            title="the boxes add up to more than the holding — something left or was consumed without naming boxes (a craft, a typed take, a sale); rescan or edit them"
          >
            over by {formatQty(round3(sumBoxes(stored) - quantity))} since {since ? since.slice(0, 10) : '?'} · total {formatQty(quantity)}, boxes {formatQty(sumBoxes(stored))}
          </span>
        )}
        {undescribed > 0 && (
          <span
            className={styles.partialChip}
            title="stock was added with unknown boxing (refinery output, a trade in, a transit landing) — the boxes listed still hold; scan to describe the rest"
          >
            + {formatQty(undescribed)} undescribed
          </span>
        )}
      </summary>
      <div className={styles.boxesBody}>
        {lines.length === 0 ? (
          <span className={styles.boxesHint}>No boxes described at {place}.</span>
        ) : (
          <ul className={styles.boxLines}>
            {lines.map((l, i) => (
              <li key={i} className={styles.boxLine}>
                <input
                  className={styles.fieldQ}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  value={l.count}
                  aria-label={`box count ${i + 1} at ${place}`}
                  disabled={busy}
                  onChange={(e) => patch(i, { count: e.target.value })}
                />
                <span className={styles.unit}>×</span>
                <select
                  className={styles.fieldQ}
                  value={String(l.capacity)}
                  aria-label={`box size ${i + 1} at ${place}`}
                  disabled={busy}
                  onChange={(e) => {
                    const capacity = Number(e.target.value);
                    // a full box stays full across a size change
                    const wasFull = fillIsFull(specOf(l));
                    patch(i, { capacity, fill: wasFull ? String(capacity) : l.fill });
                  }}
                >
                  {CAPACITIES.map((c) => (
                    <option key={c} value={String(c)}>
                      {c} SCU
                    </option>
                  ))}
                </select>
                <span className={styles.unit}>at</span>
                <input
                  className={styles.field}
                  type="number"
                  inputMode="decimal"
                  min={0.001}
                  max={l.capacity}
                  step={0.001}
                  value={l.fill}
                  aria-label={`box fill ${i + 1} at ${place}`}
                  disabled={busy}
                  onChange={(e) => patch(i, { fill: e.target.value })}
                />
                <span className={styles.unit}>SCU</span>
                <button
                  type="button"
                  className={styles.boxFull}
                  disabled={busy || fillIsFull(specOf(l))}
                  title="fill to capacity"
                  onClick={() => patch(i, { fill: String(l.capacity) })}
                >
                  full
                </button>
                <button
                  type="button"
                  className={styles.del}
                  title="remove this box line"
                  aria-label={`remove box ${i + 1} at ${place}`}
                  disabled={busy}
                  onClick={() => remove(i)}
                >
                  ✕
                </button>
                {problems[i] && <span className={styles.boxProblem}>{problems[i]}</span>}
              </li>
            ))}
          </ul>
        )}
        <div className={styles.boxesFoot}>
          <button type="button" className={styles.boxAdd} disabled={busy} onClick={add}>
            + box
          </button>
          {lines.length > 0 && (
            <button
              type="button"
              className={styles.boxAdd}
              disabled={!valid}
              title="copy the boxes as text — one line per content, biggest first"
              aria-label={`copy boxes at ${place} as text`}
              onClick={() => void copy()}
            >
              {copied ? 'Copied ✓' : 'Copy'}
            </button>
          )}
          <span className={styles.boxesTotal}>
            {lines.length > 0 && (total !== null ? `= ${formatQty(total)} SCU` : '—')}
          </span>
          {stored.length > 0 && lines.length === 0 && (
            <button type="button" className={styles.boxClear} disabled={busy} onClick={() => void apply([])}>
              Clear boxes
            </button>
          )}
          {lines.length > 0 && (
            <button
              type="button"
              className={styles.save}
              disabled={busy || !valid || (!dirty && !stale)}
              title="replace the box rows and set the holding to their sum"
              onClick={() => void apply(specs)}
            >
              Set total from boxes
            </button>
          )}
        </div>
      </div>
    </details>
  );
}
