/**
 * Equip dialog (027): two pools for one port — your stash (item
 * holdings that fit, with quality and where they sit) and the game
 * library (catalog items that fit, searchable). Picking from the stash
 * links the unit; picking from the library is loose.
 */
import { useEffect, useMemo, useState } from 'react';
import { fuzzyFilter, WORD_START_SCORE } from '@/lib/fuzzy';
import { catalogCandidates, stashCandidates, type SlotView } from '@/lib/loadout';
import type { ItemRow } from '@/types/crafting';
import type { HoldingRow } from '@/types/materials';
import base from './AddShipDialog.module.scss';
import styles from './EquipDialog.module.scss';

/** "shield generator" or "module slot 1 of Arbor MH2" */
export function slotLabel(view: SlotView): string {
  const raw = view.slot.name.replace(/^hardpoint_/, '').replace(/^BONE_ItemPort_/, '').replace(/_/g, ' ');
  return raw ? raw[0].toUpperCase() + raw.slice(1) : view.slot.name;
}

export interface EquipPick {
  item?: ItemRow;
  /** set when drawn from the stash */
  holding?: HoldingRow;
  /** the unit is already on the ship — link it, move nothing */
  aboard?: boolean;
  /** put the hull's stock part back (030) */
  restoreStock?: boolean;
}

export function EquipDialog({
  shipId,
  view,
  holdings,
  items,
  itemsByUuid,
  locationNames,
  linksByHolding,
  busy,
  onPick,
  onClose,
}: {
  shipId: string;
  view: SlotView;
  holdings: HoldingRow[];
  items: ItemRow[];
  itemsByUuid: Map<string, ItemRow>;
  locationNames: Map<string, string>;
  /** links per holding id across this ship's slots */
  linksByHolding: ReadonlyMap<number, number>;
  busy: boolean;
  onPick: (pick: EquipPick) => Promise<void>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fromStash = useMemo(
    () => stashCandidates(view.slot, holdings, itemsByUuid, shipId, linksByHolding),
    [view.slot, holdings, itemsByUuid, shipId, linksByHolding],
  );
  const library = useMemo(() => catalogCandidates(view.slot, items), [view.slot, items]);
  const hits = useMemo(
    () =>
      query.trim()
        ? fuzzyFilter(query, library, (i) => i.name, 12, WORD_START_SCORE)
        : library.slice(0, 12),
    [query, library],
  );

  const pick = async (p: EquipPick) => {
    setError(null);
    try {
      await onPick(p);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className={base.overlay} onClick={onClose}>
      <div className={base.dialog} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className={base.head}>
          <h3 className={base.title}>
            Equip · {slotLabel(view)}
          </h3>
          <button className={base.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        {(view.slot.stock || view.slot.stockName) && view.equipped?.source !== 'stock' && (
          <section className={styles.section}>
            <h4 className={styles.sectionTitle}>Stock</h4>
            <ul className={styles.list}>
              <li>
                <button className={styles.row} disabled={busy} onClick={() => void pick({ restoreStock: true })}>
                  <span className={styles.rowName}>{view.slot.stock?.name ?? view.slot.stockName}</span>
                  <span className={styles.rowMeta}>
                    <span>the hull&apos;s default part — restore it</span>
                  </span>
                </button>
              </li>
            </ul>
          </section>
        )}

        <section className={styles.section}>
          <h4 className={styles.sectionTitle}>Your stash</h4>
          {fromStash.length === 0 ? (
            <p className={styles.empty}>nothing in your stash fits this port</p>
          ) : (
            <ul className={styles.list}>
              {fromStash.map((c) => (
                <li key={c.holding.id}>
                  <button
                    className={styles.row}
                    disabled={busy}
                    onClick={() => void pick({ item: c.item, holding: c.holding, aboard: c.aboard })}
                  >
                    <span className={styles.rowName}>{c.item.name}</span>
                    <span className={styles.rowMeta}>
                      {c.holding.quality !== null && <span className={styles.q}>q{c.holding.quality}</span>}
                      {Number(c.holding.quantity) > 1 && <span>×{Number(c.holding.quantity)}</span>}
                      <span>{c.aboard ? 'already aboard' : (locationNames.get(c.holding.location_uuid) ?? '(unknown location)')}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={styles.section}>
          <h4 className={styles.sectionTitle}>Game library</h4>
          <input
            className={styles.search}
            placeholder={`search ${library.length} parts…`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {library.length === 0 ? (
            <p className={styles.empty}>no catalog parts fit this port</p>
          ) : (
            <ul className={styles.list}>
              {hits.map((i) => (
                <li key={i.uuid}>
                  <button className={styles.row} disabled={busy} onClick={() => void pick({ item: i })}>
                    <span className={styles.rowName}>{i.name}</span>
                    <span className={styles.rowMeta}>
                      {i.size !== null && <span>S{i.size}</span>}
                      {i.grade && <span>grade {i.grade}</span>}
                      {i.classifier && <span>{i.classifier}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <footer className={base.foot}>
          <span className={base.footLeft}>
            <span className={base.tip}>
              stash picks move the unit aboard and link it; library picks are loose — nothing tracked
            </span>
          </span>
          {error && <span className={base.error}>{error}</span>}
        </footer>
      </div>
    </div>
  );
}
