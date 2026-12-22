/**
 * Unload a transit under way at a stop (069): pick the place — any
 * place, pre-set to where the logbook last saw you — and what to leave
 * there. Everything, some lines, or part of a line; a boxed line
 * leaves whole boxes through the box icon (or a typed quantity that
 * happens to be whole boxes). What stays aboard stays in transit; a
 * transit unloaded to nothing closes as delivered at that place.
 */
import { useEffect, useMemo, useState } from 'react';
import { LocationPicker } from '@/components/LocationPicker/LocationPicker';
import { BoxPicker } from '@/components/BoxSelector/BoxSelector';
import { useUnloadTransit, type Transit } from '@/lib/api/logistics';
import { sumBoxes, type BoxSpec } from '@/lib/boxes';
import { wholeBoxTake } from '@/lib/freeOf';
import { unloadValid, type UnloadPick } from '@/lib/logistics';
import { formatQty } from '@/lib/quantity';
import type { LocationRow } from '@/types/crafting';
import type { TransitCargoRow } from '@/types/materials';
import styles from './NewTransitDialog.module.scss';

export function TransitUnloadDialog({
  transit,
  storageLocations,
  currentLocationUuid,
  cargoName,
  onClose,
}: {
  transit: Transit;
  storageLocations: LocationRow[];
  /** where the logbook last saw the player, when it knows */
  currentLocationUuid: string | null;
  cargoName: (c: TransitCargoRow) => string;
  onClose: () => void;
}) {
  const unload = useUnloadTransit();
  const [place, setPlace] = useState<LocationRow | null>(
    () => storageLocations.find((l) => l.uuid === currentLocationUuid) ?? null,
  );
  /** cargo id → quantity to leave, as typed ('' = stays aboard) */
  const [takes, setTakes] = useState<Record<number, string>>({});
  const [byBox, setByBox] = useState<Record<number, BoxSpec[]>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const specsOf = (c: Transit['cargo'][number]): BoxSpec[] | null =>
    c.unit === 'scu' && c.boxes.length > 0 ? c.boxes : null;
  const allOf = (c: Transit['cargo'][number]) =>
    c.unit === 'scu' ? formatQty(Number(c.quantity)) : String(Number(c.quantity));
  const adoptBoxes = (c: Transit['cargo'][number], take: string) =>
    setByBox((bb) => {
      const specs = specsOf(c);
      const match = specs ? wholeBoxTake(specs, Number(take)) : null;
      const next = { ...bb };
      if (match) next[c.id] = match;
      else delete next[c.id];
      return next;
    });

  const picks: UnloadPick[] = useMemo(
    () =>
      transit.cargo
        .filter((c) => (takes[c.id] ?? '') !== '')
        .map((c) => ({ cargoId: c.id, aboard: Number(c.quantity), take: Number(takes[c.id]), boxes: byBox[c.id] })),
    [transit.cargo, takes, byBox],
  );
  const invalid = picks.filter((p) => !unloadValid(p)).length;
  const everything =
    picks.length === transit.cargo.length && picks.every((p) => Math.abs(p.take - p.aboard) <= 0.005);
  const canSubmit = place !== null && picks.length > 0 && invalid === 0 && !busy;
  const why = busy ? null : place === null ? 'pick where you are unloading' : picks.length === 0 ? 'say what to leave here' : null;

  const submit = async () => {
    if (!place) return;
    setBusy(true);
    setError(null);
    try {
      // everything aboard goes as "all": the server reads the cargo itself
      await unload.mutateAsync({ transitId: transit.id, locationUuid: place.uuid, picks: everything ? null : picks });
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.dialog} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className={styles.head}>
          <h3 className={styles.title}>Unload here</h3>
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        <div className={styles.fieldRow}>
          <span className={styles.label}>At</span>
          <LocationPicker locations={storageLocations} picked={place} onPick={setPlace} placeholder="Where are you unloading…" />
        </div>
        <div className={styles.filterRow}>
          <button
            type="button"
            className={styles.seg}
            title="leave all of it here — the transit closes as delivered at this place"
            onClick={() => {
              setTakes(Object.fromEntries(transit.cargo.map((c) => [c.id, allOf(c)])));
              setByBox({});
            }}
          >
            Everything
          </button>
          <button
            type="button"
            className={styles.seg}
            onClick={() => {
              setTakes({});
              setByBox({});
            }}
          >
            Clear
          </button>
        </div>

        <div className={styles.stock}>
          {transit.cargo.map((c) => {
            const take = takes[c.id] ?? '';
            const bad = take !== '' && !unloadValid({ cargoId: c.id, aboard: Number(c.quantity), take: Number(take) });
            const specs = specsOf(c);
            return (
              <div key={c.id} className={styles.stockRow}>
                <span className={styles.stockName}>
                  {cargoName(c)}
                  {c.quality !== null && <span className={styles.q}>q{c.quality}</span>}
                </span>
                <button
                  type="button"
                  className={styles.availBtn}
                  title="leave all of this line"
                  onClick={() => {
                    setTakes((ts) => ({ ...ts, [c.id]: allOf(c) }));
                    setByBox((bb) => {
                      const n = { ...bb };
                      delete n[c.id];
                      return n;
                    });
                  }}
                >
                  {c.unit === 'scu' ? `${formatQty(Number(c.quantity))} SCU` : `×${Number(c.quantity)}`}
                </button>
                {specs ? (
                  <BoxPicker
                    boxes={specs}
                    subject={
                      <>
                        {cargoName(c)}
                        {c.quality !== null && ` q${c.quality}`}
                      </>
                    }
                    value={byBox[c.id] ?? []}
                    onChange={(next) => {
                      setByBox((bb) => {
                        const n = { ...bb };
                        if (next.length > 0) n[c.id] = next;
                        else delete n[c.id];
                        return n;
                      });
                      setTakes((ts) => ({ ...ts, [c.id]: next.length > 0 ? formatQty(sumBoxes(next)) : '' }));
                    }}
                  />
                ) : (
                  <span aria-hidden />
                )}
                <input
                  className={bad ? styles.takeBad : styles.take}
                  placeholder="leave…"
                  aria-label={`leave of ${cargoName(c)}`}
                  inputMode="decimal"
                  value={take}
                  onChange={(e) => {
                    setTakes((ts) => ({ ...ts, [c.id]: e.target.value }));
                    adoptBoxes(c, e.target.value);
                  }}
                />
              </div>
            );
          })}
        </div>

        <footer className={styles.foot}>
          <span className={styles.footLeft}>
            <span className={styles.tip}>
              {everything
                ? 'nothing stays aboard: the transit closes as delivered here'
                : 'what you leave lands in your stock here; the rest stays in transit'}
            </span>
            {why && <span className={styles.why}>{why}</span>}
          </span>
          {error && <span className={styles.error}>{error}</span>}
          {invalid > 0 && (
            <span className={styles.warn}>
              {invalid} quantit{invalid > 1 ? 'ies' : 'y'} invalid (0 &lt; leave ≤ aboard)
            </span>
          )}
          <button className={styles.submit} disabled={!canSubmit} onClick={() => void submit()}>
            {busy ? 'Unloading…' : everything ? 'Unload everything' : `Unload ${picks.length} line${picks.length === 1 ? '' : 's'}`}
          </button>
        </footer>
      </div>
    </div>
  );
}
