/**
 * New-transit dialog (feature 007): means + free-text carrier +
 * strictly validated origin/destination, then cargo picked from the
 * holdings actually present at the origin — take-quantities validated
 * against stock and subtracted when the transit starts.
 */
import { useEffect, useMemo, useState } from 'react';
import { SetPicks } from '@/components/SetPicks/SetPicks';
import { LocationPicker } from '@/components/LocationPicker/LocationPicker';
import { Segmented } from '@/components/Segmented/Segmented';
import { BoxPicker } from '@/components/BoxSelector/BoxSelector';
import type { BoxesByHolding } from '@/lib/api/boxes';
import { useCreateTransit, useLoadTransit, type Transit } from '@/lib/api/logistics';
import { isStale, sumBoxes, toSpec, type BoxSpec } from '@/lib/boxes';
import { wholeBoxTake } from '@/lib/freeOf';
import { pickValid, type TransitPick } from '@/lib/logistics';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyScore, WORD_START_SCORE } from '@/lib/fuzzy';
import { buildKindContext, holdingKindOf, KIND_LABEL, KINDS, type HoldingKind } from '@/lib/holdingKind';
import { formatQty } from '@/lib/quantity';
import type { HoldingRow } from '@/types/materials';
import type { ItemRow, LocationRow, MaterialRow } from '@/types/crafting';
import styles from './NewTransitDialog.module.scss';

export function NewTransitDialog({
  holdings,
  storageLocations,
  materialsByUuid,
  itemsByUuid,
  initialKind = null,
  boxes,
  into = null,
  currentLocationUuid = null,
  onClose,
}: {
  /** 069: load MORE into this transit under way — the same picker,
   * from any place; no means, carrier or destination to set */
  into?: Transit | null;
  /** 069: where the logbook last saw the player — pre-sets "From" */
  currentLocationUuid?: string | null;
  holdings: HoldingRow[];
  storageLocations: LocationRow[];
  materialsByUuid: Map<string, MaterialRow>;
  itemsByUuid: Map<string, ItemRow>;
  /** the storage section the box was opened from preselects the kind switch */
  initialKind?: HoldingKind | null;
  /** box rows per holding (042): a boxed, non-stale row offers the box
   * icon and loads BY BOX (043) */
  boxes?: BoxesByHolding;
  onClose: () => void;
}) {
  const create = useCreateTransit();
  const load = useLoadTransit();
  /** holding id → the boxes chosen to leave (the row is "by box") */
  const [byBox, setByBox] = useState<Record<number, BoxSpec[]>>({});
  // a holding's boxes when they can be picked: SCU, known, not stale
  const pickable = (h: HoldingRow): BoxSpec[] | null => {
    if (h.unit !== 'scu') return null;
    const rows = boxes?.get(h.id);
    if (!rows || rows.length === 0) return null;
    const specs = rows.map(toSpec);
    return isStale(Number(h.quantity), specs) ? null : specs;
  };
  // a typed take that happens to be whole boxes is by box (3 on 1 SCU
  // boxes); one that is not (2.5) is by quantity and leaves them stale
  const adoptBoxes = (h: HoldingRow, take: string) =>
    setByBox((bb) => {
      const specs = pickable(h);
      const match = specs ? wholeBoxTake(specs, Number(take)) : null;
      const next = { ...bb };
      if (match) next[h.id] = match;
      else delete next[h.id];
      return next;
    });
  const [means, setMeans] = useState<'personal' | 'ship'>('ship');
  const [carrier, setCarrier] = useState('');
  const [origin, setOrigin] = useState<LocationRow | null>(
    () => (into ? (storageLocations.find((l) => l.uuid === currentLocationUuid) ?? null) : null),
  );
  const [dest, setDest] = useState<LocationRow | null>(null);
  /** holding id → take-quantity as typed ('' = not loaded) */
  const [takes, setTakes] = useState<Record<number, string>>({});
  const [kind, setKind] = useState<HoldingKind | null>(initialKind);
  const [nameQuery, setNameQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const atOrigin = useMemo(
    () =>
      origin === null
        ? []
        : holdings
            .filter((h) => h.location_uuid === origin.uuid)
            .sort(
              (a, b) =>
                // name A→Z, then quality ascending (unspecified first)
                subjectName(a).localeCompare(subjectName(b)) ||
                (a.quality ?? -1) - (b.quality ?? -1),
            ),
    [holdings, origin],
  );

  function subjectName(h: HoldingRow): string {
    return h.material_uuid
      ? displayMaterialName(materialsByUuid.get(h.material_uuid)?.name ?? '(unknown)')
      : (itemsByUuid.get(h.item_uuid ?? '')?.name ?? '(unknown)');
  }

  const kindCtx = useMemo(
    () => buildKindContext(materialsByUuid.values(), itemsByUuid.values()),
    [materialsByUuid, itemsByUuid],
  );
  const matches = (h: HoldingRow): boolean =>
    (kind === null || holdingKindOf(h, kindCtx) === kind) &&
    (nameQuery.trim() === '' || fuzzyScore(nameQuery, subjectName(h)) >= WORD_START_SCORE);
  const visible = atOrigin.filter(matches);
  // loaded rows a filter would hide pin above the list instead - a
  // load never goes out of sight (and always submits; picks read takes)
  const pinned = atOrigin.filter((h) => (takes[h.id] ?? '') !== '' && !matches(h));

  const picks: TransitPick[] = useMemo(
    () =>
      atOrigin
        .filter((h) => (takes[h.id] ?? '') !== '')
        .map((h) => ({ holding: h, take: Number(takes[h.id]), boxes: byBox[h.id] })),
    [atOrigin, takes, byBox],
  );
  const invalid = picks.filter((p) => !pickValid(p)).length;

  const canSubmit =
    origin !== null && (into !== null || dest !== null) && picks.length > 0 && invalid === 0 && !busy;
  // why the button is disabled — the form has no mandatory-field marks
  const why = busy
    ? null
    : origin === null
      ? into ? 'pick where you are loading' : 'pick an origin'
      : dest === null && into === null
        ? 'pick a destination'
        : picks.length === 0
          ? 'load at least one stack'
          : null;

  const submit = async () => {
    if (!origin) return;
    setBusy(true);
    setError(null);
    try {
      if (into) {
        await load.mutateAsync({ transitId: into.id, picks });
        onClose();
        return;
      }
      if (!dest) return;
      await create.mutateAsync({
        means,
        carrier: carrier.trim(),
        originUuid: origin.uuid,
        destinationUuid: dest.uuid,
        picks,
      });
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.head}>
          <h3 className={styles.title}>{into ? 'Load more' : 'New transit'}</h3>
          <div className={styles.meansSeg} hidden={into !== null}>
            {(['personal', 'ship'] as const).map((m) => (
              <button
                key={m}
                className={means === m ? styles.segActive : styles.seg}
                onClick={() => setMeans(m)}
              >
                {m === 'personal' ? 'personal storage' : 'ship'}
              </button>
            ))}
          </div>
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        <div className={styles.fieldRow} hidden={into !== null}>
          <span className={styles.label}>Carrier</span>
          <input
            className={styles.carrier}
            placeholder={
              means === 'ship' ? 'which ship? (free text)' : 'who carries it? (free text)'
            }
            value={carrier}
            onChange={(e) => setCarrier(e.target.value)}
          />
        </div>
        <div className={styles.fieldRow}>
          <span className={styles.label}>From</span>
          <LocationPicker
            locations={storageLocations}
            picked={origin}
            onPick={setOrigin}
            placeholder={into ? 'Where are you loading…' : 'Origin…'}
          />
        </div>
        <div className={styles.fieldRow} hidden={into !== null}>
          <span className={styles.label}>To</span>
          <LocationPicker
            locations={storageLocations}
            picked={dest}
            onPick={setDest}
            placeholder="Destination…"
          />
        </div>

        {origin !== null && (
          <>
          <div className={styles.filterRow}>
            <Segmented
              options={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
              value={kind}
              onChange={setKind}
              allowEmpty
              ariaLabel="kind"
            />
            <input
              className={styles.search}
              type="search"
              placeholder="filter by name…"
              aria-label="filter stock by name"
              value={nameQuery}
              onChange={(e) => setNameQuery(e.target.value)}
            />
          </div>
          {/* 051: whole sets load with one click; a piece loaded alone says what it breaks */}
          <SetPicks
            rows={atOrigin.map((h) => ({
              id: h.id, itemUuid: h.item_uuid, quality: h.quality, available: Number(h.quantity),
              take: Number(takes[h.id] ?? '') || 0,
            }))}
            verb="load"
            onAdd={(ids) =>
              setTakes((ts) => {
                const next = { ...ts };
                for (const id of ids) next[id] = String((Number(ts[id] ?? '') || 0) + 1);
                return next;
              })
            }
          />
          <div className={styles.stock}>
            {atOrigin.length === 0 && (
              <p className={styles.hint}>nothing held at {origin.name}</p>
            )}
            {atOrigin.length > 0 && pinned.length === 0 && visible.length === 0 && (
              <p className={styles.hint}>nothing matches the filter</p>
            )}
            {[...pinned, ...visible].map((h, i) => {
              const take = takes[h.id] ?? '';
              const bad = take !== '' && !pickValid({ holding: h, take: Number(take) });
              const lastPinned = pinned.length > 0 && visible.length > 0 && i === pinned.length - 1;
              const specs = pickable(h);
              return (
                <div key={h.id} className={styles.stockRow}>
                  <span className={styles.stockName}>
                    {subjectName(h)}
                    {h.quality !== null && <span className={styles.q}>q{h.quality}</span>}
                  </span>
                  <button
                    type="button"
                    className={styles.availBtn}
                    title="load all of it"
                    onClick={() => {
                      const all =
                        h.unit === 'scu' ? formatQty(Number(h.quantity)) : String(Number(h.quantity));
                      setTakes((ts) => ({ ...ts, [h.id]: all }));
                      // by box only when the boxes ARE the whole row; a partial
                      // row's full load goes by quantity (BOSUN-K)
                      adoptBoxes(h, all);
                    }}
                  >
                    {h.unit === 'scu'
                      ? `${formatQty(Number(h.quantity))} SCU`
                      : `×${Number(h.quantity)}`}
                  </button>
                  {/* 043: the one door — a boxed row loads whole boxes through the icon;
                      the column is always there so the inputs line up across rows */}
                  {specs ? (
                    <BoxPicker
                      boxes={specs}
                      subject={
                        <>
                          {subjectName(h)}
                          {h.quality !== null && ` q${h.quality}`}
                        </>
                      }
                      value={byBox[h.id] ?? []}
                      onChange={(next) => {
                        setByBox((bb) => {
                          const n = { ...bb };
                          if (next.length > 0) n[h.id] = next;
                          else delete n[h.id];
                          return n;
                        });
                        setTakes((ts) => ({
                          ...ts,
                          [h.id]: next.length > 0 ? formatQty(sumBoxes(next)) : '',
                        }));
                      }}
                    />
                  ) : (
                    <span aria-hidden />
                  )}
                  <input
                    className={bad ? styles.takeBad : styles.take}
                    placeholder="load…"
                    inputMode="decimal"
                    value={take}
                    onChange={(e) => {
                      setTakes((ts) => ({ ...ts, [h.id]: e.target.value }));
                      adoptBoxes(h, e.target.value);
                    }}
                  />
                  {lastPinned && <div className={styles.pinnedSep} aria-hidden />}
                </div>
              );
            })}
          </div>
          </>
        )}

        <footer className={styles.foot}>
          <span className={styles.footLeft}>
            <span className={styles.tip}>tip: click a stock number to load all of it</span>
            {why && <span className={styles.why}>{why}</span>}
          </span>
          {error && <span className={styles.error}>{error}</span>}
          {invalid > 0 && (
            <span className={styles.warn}>
              {invalid} load quantit{invalid > 1 ? 'ies' : 'y'} invalid (0 &lt; load ≤ held)
            </span>
          )}
          <button className={styles.submit} disabled={!canSubmit} onClick={() => void submit()}>
            {into
              ? busy ? 'Loading…' : `Load ${picks.length} cargo`
              : busy ? 'Starting…' : `Start transit (${picks.length} cargo)`}
          </button>
        </footer>
      </div>
    </div>
  );
}
