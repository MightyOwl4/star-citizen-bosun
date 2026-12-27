import { useEffect, useRef, useState } from 'react';
import { useGameVersion } from '@/app/gameVersion';
import { useCraftingMeta } from '@/lib/api/crafting';
import { usePuVersions } from '@/lib/api/patch';
import { datasetStatus, shortBuild } from '@/lib/datasetParts';
import styles from './VersionSelector.module.scss';

export { shortBuild };

/**
 * The dataset stamp (FR-005, FR-013; chip form 2026-08-16; 073): Bosun
 * follows the most recent PU only, so there is nothing to switch. The
 * chip shows the LIVE GAME's version; the bar along its bottom edge
 * shows how much of Bosun's game data describes that version — three
 * equal parts: crafting, items and ships, mining. Crafting comes from
 * a faster source and is usually there within hours of a patch; the
 * rest follows when the wiki has described the new build. Clicking
 * opens the drill-down, part by part.
 */
export function VersionSelector() {
  const { selected, isPending } = useGameVersion();
  const { data: meta } = useCraftingMeta(selected?.id ?? null);
  const { data: pu } = usePuVersions();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (isPending) return <span className={styles.stamp}>loading versions…</span>;
  if (!selected) return <span className={styles.stamp}>no dataset synced</span>;

  const status = datasetStatus({
    snapshotBuild: selected.build,
    craftingBuild: meta?.crafting_build ?? null,
    craftingSource: meta?.crafting_source ?? null,
    liveVersion: pu?.current?.version ?? null,
  });
  const all = status.synced === status.parts.length;
  const summary = all
    ? `Bosun's game data describes ${status.live}`
    : `${status.synced} of ${status.parts.length} parts of Bosun's game data describe ${status.live}`;

  return (
    <div className={styles.wrap} ref={rootRef}>
      <button
        className={styles.chip}
        aria-expanded={open}
        title={`the live game is on ${status.live} — ${summary}`}
        onClick={() => setOpen((v) => !v)}
      >
        PU {status.live}
        <span
          className={styles.bar}
          role="img"
          aria-label={summary}
        >
          {status.parts.map((p) => (
            <span key={p.key} className={p.current ? styles.segOn : styles.segOff} />
          ))}
        </span>
      </button>
      {open && (
        <div className={styles.popup} role="note">
          The live game is on <strong>{status.live}</strong>
          {status.liveKnown ? '' : ' (the newest build Bosun holds)'}.{' '}
          {all
            ? 'All of Bosun’s game data describes it.'
            : 'Bosun’s game data catches up part by part: crafting within hours of a patch, the rest when the new build has been described.'}
          <ul className={styles.parts}>
            {status.parts.map((p) => (
              <li key={p.key} className={styles.part}>
                <span className={p.current ? styles.dotOn : styles.dotOff} aria-hidden>
                  {p.current ? '✓' : '…'}
                </span>
                <span className={styles.partName}>{p.label}</span>
                <span className={styles.partBuild} title={`${p.build} — from ${p.from}`}>
                  {shortBuild(p.build)}
                </span>
              </li>
            ))}
          </ul>
          <span className={styles.note}>
            There&rsquo;s nothing to switch: Bosun follows the most recent PU on its own.
          </span>
          <span className={styles.build}>{selected.build}</span>
        </div>
      )}
    </div>
  );
}
