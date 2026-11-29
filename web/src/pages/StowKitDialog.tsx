/**
 * Stow dialog (035, in part since 046): tick the worn pieces that go
 * — everything ticked by default, a gun's rails ride with it — and,
 * for a new kit, name it and pick where it lives. Confirming moves
 * the picked pieces there and files them under the kit by point;
 * unticked pieces stay worn.
 */
import { useEffect, useMemo, useState } from 'react';
import { LocationPicker } from '@/components/LocationPicker/LocationPicker';
import type { SlotView } from '@/lib/loadout';
import { railsOf, wornGroups } from '@/lib/locker';
import type { LocationRow } from '@/types/crafting';
import base from './AddShipDialog.module.scss';
import styles from './EquipDialog.module.scss';
import kit from './KitDialogs.module.scss';

export type StowTarget =
  | { kind: 'new'; locations: LocationRow[]; initialName: string }
  | { kind: 'into'; kitId: string; kitName: string; placeName: string };

export function StowKitDialog({
  target,
  views,
  busy,
  onConfirm,
  onClose,
}: {
  target: StowTarget;
  /** the worn views — the checklist is what is worn */
  views: readonly SlotView[];
  busy: boolean;
  onConfirm: (picked: Set<string>, name: string, locationUuid: string | null) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(target.kind === 'new' ? target.initialName : '');
  const [location, setLocation] = useState<LocationRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const groups = useMemo(() => wornGroups(views), [views]);
  const tickable = useMemo(
    () =>
      [...groups.armor, ...groups.weapons.map((w) => w.view), ...groups.utility.map((u) => u.view)]
        .filter((v) => v.equipped !== null)
        .map((v) => v.slot.key),
    [groups],
  );
  const [picked, setPicked] = useState<Set<string>>(() => new Set(tickable));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const toggle = (key: string) =>
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const ready =
    picked.size > 0 && (target.kind === 'into' || (location !== null && name.trim() !== ''));
  const confirm = async () => {
    if (!ready) return;
    setError(null);
    try {
      await onConfirm(picked, name, target.kind === 'new' ? location!.uuid : null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const line = (view: SlotView, label: string) => {
    const eq = view.equipped;
    if (!eq) return null;
    const rails = railsOf(views, view.slot.key).filter((r) => r.equipped !== null);
    return (
      <li key={view.slot.key} className={kit.tickRow}>
        <label className={kit.tick}>
          <input type="checkbox" checked={picked.has(view.slot.key)} onChange={() => toggle(view.slot.key)} />
          <span className={kit.tickLabel}>{label}</span>
          <span className={styles.rowName}>{eq.name}</span>
          {eq.quality !== null && <span className={styles.q}>q{eq.quality}</span>}
          <span className={kit.src}>{eq.source}</span>
        </label>
        {rails.length > 0 && (
          <span className={kit.railsNote}>
            with {rails.map((r) => r.equipped!.name).join(', ')}
          </span>
        )}
      </li>
    );
  };

  return (
    <div className={base.overlay} onClick={onClose}>
      <div className={base.dialog} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className={base.head}>
          <h3 className={base.title}>
            {target.kind === 'new' ? 'Stow worn as a kit' : `Stow worn into “${target.kitName}”`}
          </h3>
          <button className={base.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>
        <p className={styles.guide}>
          {target.kind === 'new'
            ? 'The ticked pieces move to the picked location and the kit lists them — equip it later to dress back up in one step. Unticked pieces stay on you.'
            : `The ticked pieces move to ${target.placeName} and join the kit — a line the kit already has at that point is replaced. Unticked pieces stay on you.`}
        </p>
        {target.kind === 'new' && (
          <>
            <input
              className={styles.search}
              placeholder="kit name — “bunker heavy”…"
              value={name}
              autoFocus
              onChange={(e) => setName(e.target.value)}
            />
            <LocationPicker
              locations={target.locations}
              picked={location}
              onPick={setLocation}
              placeholder="Storage location…"
            />
          </>
        )}
        <div className={styles.section}>
          <span className={styles.sectionTitle}>
            what goes · {picked.size} of {tickable.length}
            <button
              className={kit.linkBtn}
              onClick={() => setPicked(new Set(picked.size === tickable.length ? [] : tickable))}
            >
              {picked.size === tickable.length ? 'none' : 'all'}
            </button>
          </span>
          <ul className={kit.tickList}>
            {groups.armor.map((v) => line(v, v.slot.name))}
            {groups.weapons.map((w) => line(w.view, w.label))}
            {groups.utility.map((u) => line(u.view, u.label))}
          </ul>
        </div>
        <footer className={base.foot}>
          {error && <span className={base.error}>{error}</span>}
          <button className={base.submit} disabled={busy || !ready} onClick={() => void confirm()}>
            {busy ? 'Working…' : 'Stow'}
          </button>
        </footer>
      </div>
    </div>
  );
}
