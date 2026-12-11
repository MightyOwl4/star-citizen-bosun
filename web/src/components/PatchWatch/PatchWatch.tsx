/**
 * The patch watch (052): a docked widget saying a patch is on its way.
 * Binoculars in a ring, the patch number on the tab beside it — the
 * fleet's component pill, larger. The ring is a gauge of how far along
 * CIG's own cycle the patch is (Evocati → waves → all waves → release
 * candidate): a stage, never a date. A click opens what the watch
 * knows, with a link to CIG's notes. Absent when nothing is coming and
 * gone the moment the patch is live.
 */
import { useEffect, useRef, useState } from 'react';
import { usePatchCycle, usePuVersions } from '@/lib/api/patch';
import { cigUrl, cycleStage, incomingPatch, incomingText } from '@/lib/patchCycle';
import styles from './PatchWatch.module.scss';

const RING_R = 11.1;
const RING_C = 2 * Math.PI * RING_R;

// drawn for Bosun: two barrels over two lenses, a bridge between
const BINOCULARS = [
  'M7,15.5 m-3.5,0 a3.5,3.5 0 1,0 7,0 a3.5,3.5 0 1,0 -7,0',
  'M17,15.5 m-3.5,0 a3.5,3.5 0 1,0 7,0 a3.5,3.5 0 1,0 -7,0',
  'M3.7,14.2 L6,5.5 H9.4 L10.4,14.4',
  'M20.3,14.2 L18,5.5 H14.6 L13.6,14.4',
  'M10.3,10.5 H13.7',
];

export function PatchWatch() {
  const { data: feed } = usePuVersions();
  const { data: cycle } = usePatchCycle();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  const row = incomingPatch(cycle ?? [], feed?.current?.version.trim() ?? '');
  if (!row) return null;
  const stage = cycleStage(row);
  const url = cigUrl(row.thread_url);

  return (
    <div ref={root} className={`${styles.dock} ${styles[`band_${stage.band}`]}`}>
      {open && (
        <div className={styles.card} role="dialog" aria-label={`Patch ${row.version} is coming`}>
          <strong className={styles.title}>Coming: {row.version}</strong>
          <p>{incomingText(row)}.</p>
          <p className={styles.note}>{stage.note}</p>
          <p className={styles.note}>
            The ring shows how far along CIG’s cycle the patch is — Evocati, the waves, all
            waves, a release candidate. A stage, not a date.
          </p>
          {url && (
            <a href={url} target="_blank" rel="noreferrer">
              CIG’s notes ↗
            </a>
          )}
        </div>
      )}
      <button
        className={styles.pill}
        title={`${row.version} is coming — ${stage.label}`}
        aria-label={`patch watch: ${row.version} is coming, ${stage.label}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <svg
          className={styles.ring}
          viewBox="0 0 24 24"
          aria-hidden
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r={RING_R} strokeWidth={1.5} opacity={0.3} />
          <circle
            cx="12"
            cy="12"
            r={RING_R}
            strokeWidth={1.5}
            strokeDasharray={`${RING_C * stage.progress} ${RING_C}`}
            transform="rotate(-90 12 12)"
          />
          <g transform="translate(12 12) scale(0.6) translate(-12 -12)">
            {BINOCULARS.map((d, i) => (
              <path key={i} d={d} />
            ))}
          </g>
        </svg>
        <span className={styles.tab}>
          <span className={styles.version}>{row.version}</span>
          <span className={styles.stage}>{stage.short}</span>
        </span>
      </button>
    </div>
  );
}
