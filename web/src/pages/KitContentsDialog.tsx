/**
 * Kit contents (046): what a stowed kit lists, grouped like the worn
 * panel — Armor, Weapons (rails under their gun), Utility — each line
 * the piece, its quality, source, and for stash lines whether the
 * unit sits at the kit's location or has left. Read-only.
 */
import { useEffect } from 'react';
import { ComponentIcon } from '@/components/ComponentIcon/ComponentIcon';
import type { KitLine } from '@/lib/kits';
import base from './AddShipDialog.module.scss';
import styles from './EquipDialog.module.scss';
import kit from './KitDialogs.module.scss';

export function KitContentsDialog({
  name,
  placeName,
  lines,
  onClose,
}: {
  name: string;
  placeName: string;
  lines: readonly KitLine[];
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const away = lines.flatMap((l) => [l, ...l.rails]).filter((l) => l.where === 'away').length;
  const line = (l: KitLine, rail = false) => (
    <li key={l.key} className={rail ? kit.railLine : kit.line}>
      <span className={kit.linePhoto}>
        {l.item?.image_url ? (
          <img src={l.item.image_url} alt="" loading="lazy" />
        ) : (
          <ComponentIcon kind={rail ? 'module' : l.group === 'Armor' ? 'armor' : 'gun'} size={18} />
        )}
      </span>
      <span className={kit.tickLabel}>{rail ? 'rail' : l.label}</span>
      <span className={`${styles.rowName} ${kit.lineName}`}>{l.name}</span>
      {l.quality !== null && <span className={styles.q}>q{l.quality}</span>}
      <span className={kit.src}>{l.source}</span>
      {l.where && (
        <span
          className={l.where === 'here' ? kit.here : kit.away}
          title={
            l.where === 'here'
              ? `the unit sits at ${placeName}`
              : 'the unit has left — worn, moved or gone; equipping takes any matching unit at the kit’s place'
          }
        >
          {l.where}
        </span>
      )}
    </li>
  );
  const group = (title: KitLine['group']) => {
    const of = lines.filter((l) => l.group === title);
    if (of.length === 0) return null;
    return (
      <div key={title} className={styles.section}>
        <span className={styles.sectionTitle}>{title}</span>
        <ul className={kit.tickList}>
          {of.flatMap((l) => [line(l), ...l.rails.map((r) => line(r, true))])}
        </ul>
      </div>
    );
  };

  return (
    <div className={base.overlay} onClick={onClose}>
      <div className={`${base.dialog} ${kit.wide}`} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className={base.head}>
          <h3 className={base.title}>“{name || '(unnamed kit)'}”</h3>
          <button className={base.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>
        <p className={styles.guide}>
          {placeName} · {lines.length} piece{lines.length === 1 ? '' : 's'}
          {away > 0 && ` · ${away} away`}. A kit is a list, not a box: equipping takes a matching unit at
          its place for every line, and tells you what it could not find.
        </p>
        {lines.length === 0 && <p className={styles.empty}>nothing listed — stow worn pieces here</p>}
        <div className={kit.contents}>
          {group('Armor')}
          {group('Weapons')}
          {group('Utility')}
        </div>
      </div>
    </div>
  );
}
