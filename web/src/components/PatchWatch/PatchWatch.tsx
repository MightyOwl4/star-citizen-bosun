/**
 * The patch watch (052): a docked widget saying a patch is on its way.
 * A ship's bell hanging in a ring — the bell that warns the crew to
 * make ready — with the patch number on the tab beside it: the fleet's
 * component pill, larger. The ring is a gauge of how far along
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

// drawn for Bosun, in the ring's own 24-box: the bell hangs from the
// top of the ring; a separate lip band and a lanyard make it a ship's
// bell rather than the notification bell every app has
const BELL_BODY = 'M9.6,6.4 Q12,3.6 14.4,6.4 C14.7,9.8 15.4,11.6 17.2,13.2 H6.8 C8.6,11.6 9.3,9.8 9.6,6.4 Z';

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
          strokeWidth={1.6}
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
          <path d="M12,1 V4.4" />
          <path d={BELL_BODY} fill="currentColor" />
          <path d="M5.4,15.4 H18.6" strokeWidth={2.2} />
          <path d="M12,16.4 V19.6" />
          <circle cx="12" cy="20" r="1" fill="currentColor" stroke="none" />
        </svg>
        <span className={styles.tab}>
          <span className={styles.version}>{row.version}</span>
          <span className={styles.stage}>{stage.short}</span>
        </span>
      </button>
    </div>
  );
}
