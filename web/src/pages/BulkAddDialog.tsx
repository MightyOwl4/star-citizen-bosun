/**
 * Bulk add-holdings dialog: one mandatory storage location, many
 * resource rows — strictly validated (name must resolve, quality must
 * be a legal tier constant for that resource), quantities entered in
 * SCU or cSCU via the header flip switch (materials only; gems and
 * other items always count in pieces). Rows grow on demand.
 */
import { useEffect, useMemo, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { useUpsertHolding } from '@/lib/api/materials';
import { buildBulkPayloads, type BulkEntry, type BulkUnitMode } from '@/lib/bulkAdd';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter, WORD_START_SCORE } from '@/lib/fuzzy';
import { usePreferences } from '@/app/settings';
import { freeQualityValid } from '@/lib/quality';
import { curatedQualityTiers } from '@/lib/qualityTiersVocab';
import type { ItemRow, LocationRow, MaterialRow } from '@/types/crafting';
import type { QualityTierRow } from '@/types/materials';
import styles from './BulkAddDialog.module.scss';

interface Subject {
  kind: 'material' | 'item';
  uuid: string;
  name: string;
  meta: string;
}

interface RowState {
  id: number;
  query: string;
  subject: Subject | null;
  /** '' until chosen; free 0-1000 text when the subject has no synced
   * tiers — always required, unknown quality is never recorded */
  quality: string;
  qty: string;
}

const INITIAL_ROWS = 5;
let nextId = 0;
const blankRow = (): RowState => ({ id: nextId++, query: '', subject: null, quality: '', qty: '' });

export function BulkAddDialog({
  resources,
  materials,
  items = [],
  storageLocations,
  allTiers,
  recordedBuild,
  title = 'Add materials',
  fixedItemQuality,
  onClose,
}: {
  /** The subject pool — exactly the materials the tier table displays. */
  resources: MaterialRow[];
  /** Full material catalog — used to follow refined→raw tier links. */
  materials: MaterialRow[];
  /** Item subjects (the Stash's pool) — counted in pieces. */
  items?: ItemRow[];
  storageLocations: LocationRow[];
  allTiers: QualityTierRow[];
  recordedBuild: string;
  title?: string;
  /**
   * Stamp every ITEM row with this quality instead of asking (the
   * Stash's loot flow: unknown provenance counts as the q500 default
   * by design, feature 012). Material rows keep their tier pickers.
   */
  fixedItemQuality?: number;
  onClose: () => void;
}) {
  const upsert = useUpsertHolding();
  const prefs = usePreferences();
  const [locationQuery, setLocationQuery] = useState('');
  const [location, setLocation] = useState<LocationRow | null>(null);
  const [unitMode, setUnitMode] = useState<BulkUnitMode>(
    () => prefs.preferredUnit,
  );
  const [rows, setRows] = useState<RowState[]>(() =>
    Array.from({ length: INITIAL_ROWS }, blankRow),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const subjects = useMemo<Subject[]>(
    () => [
      ...resources.map((m) => ({
        kind: 'material' as const,
        uuid: m.uuid,
        name: displayMaterialName(m.name),
        meta: m.kind.replace('_', ' '),
      })),
      ...items.map((i) => ({
        kind: 'item' as const,
        uuid: i.uuid,
        name: i.name,
        meta: i.type_label ?? 'item',
      })),
    ],
    [resources, items],
  );

  // legal tier constants per subject, plus q0 — shop/mission-bought
  // stock of any tiered material is quality 0. Tiers are recorded
  // under the RAW ore's uuid — a refined pick (Stileron the metal)
  // must follow its raw form via refines_to, same as the tier table
  // and element cards.
  const tiersFor = useMemo(() => {
    const rawByRefined = new Map(
      materials
        .filter((m) => m.refines_to_uuid !== null)
        .map((m) => [m.refines_to_uuid!, m.uuid]),
    );
    return (s: Subject): number[] => {
      // items have no tier constants — free 0–1000 entry
      if (s.kind === 'item') return [];
      const uuids = new Set([s.uuid, rawByRefined.get(s.uuid)].filter(Boolean));
      let tiers = allTiers
        .filter((t) => uuids.has(t.material_uuid))
        .map((t) => t.quality_value)
        .sort((a, b) => b - a);
      // polyfill: curated constants IFF the sync carries nothing
      if (tiers.length === 0) {
        const curated = curatedQualityTiers(s.name);
        if (curated) tiers = curated.map((t) => t.value).sort((a, b) => b - a);
      }
      return tiers.length > 0 ? [...tiers, 0] : tiers;
    };
  }, [materials, allTiers]);

  const patch = (id: number, part: Partial<RowState>) =>
    setRows((rs) => {
      const out = rs.map((r) => (r.id === id ? { ...r, ...part } : r));
      // grow on demand: keep one untouched row at the tail
      if (out[out.length - 1].subject !== null) out.push(blankRow());
      return out;
    });

  const locationHits = location
    ? []
    : fuzzyFilter(locationQuery, storageLocations, (l) => l.name, 8, WORD_START_SCORE);

  interface Validated {
    entries: BulkEntry[];
    incomplete: number;
  }
  const validated = useMemo<Validated>(() => {
    const entries: BulkEntry[] = [];
    let incomplete = 0;
    for (const r of rows) {
      const touched = r.subject !== null || r.query !== '' || r.qty !== '' || r.quality !== '';
      if (!touched) continue;
      const qty = Number(r.qty);
      const stamped =
        r.subject?.kind === 'item' && fixedItemQuality !== undefined;
      const tiers = r.subject ? tiersFor(r.subject) : [];
      // r.quality '' would coerce to 0 — q0 is legal, empty is not.
      // Subjects without synced tier constants (orphan harvestables
      // like Sadaryx) take a free 0-1000 value. Blank is never valid:
      // unknown-quality stock poisons every downstream computation
      // (user call 2026-07-22 — quality is mandatory for materials).
      const qualityOk =
        stamped ||
        (tiers.length === 0
          ? freeQualityValid(r.quality)
          : r.quality !== '' && tiers.includes(Number(r.quality)));
      if (r.subject === null || !qualityOk || !(qty > 0)) {
        incomplete += 1;
        continue;
      }
      entries.push({
        subject: r.subject,
        quality: stamped ? fixedItemQuality : Number(r.quality),
        qty,
      });
    }
    return { entries, incomplete };
  }, [rows, tiersFor, fixedItemQuality]);

  const canSubmit =
    location !== null && validated.entries.length > 0 && validated.incomplete === 0 && !busy;

  const submit = async () => {
    if (!location) return;
    setBusy(true);
    setError(null);
    try {
      const payloads = buildBulkPayloads(
        validated.entries, unitMode, location.uuid, recordedBuild,
      );
      for (const p of payloads) await upsert.mutateAsync(p);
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
          <h3 className={styles.title}>{title}</h3>
          {resources.length > 0 && (
          <label className={styles.unitSwitch} title="Quantity unit for all material rows">
            <span className={unitMode === 'scu' ? styles.unitActive : styles.unit}>SCU</span>
            <input
              type="checkbox"
              className={styles.switchInput}
              checked={unitMode === 'cscu'}
              onChange={(e) => setUnitMode(e.target.checked ? 'cscu' : 'scu')}
            />
            <span className={styles.switchTrack}>
              <span className={styles.switchKnob} />
            </span>
            <span className={unitMode === 'cscu' ? styles.unitActive : styles.unit}>cSCU</span>
          </label>
          )}
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        <div className={styles.locationRow}>
          <span className={styles.label}>Location</span>
          {location ? (
            <button
              className={styles.picked}
              onClick={() => {
                setLocation(null);
                setLocationQuery('');
              }}
            >
              {location.name} ✕
            </button>
          ) : (
            <Autocomplete
              placeholder="Storage location…"
              query={locationQuery}
              onQuery={setLocationQuery}
              hits={locationHits}
              keyOf={(l) => l.uuid}
              onPick={(l) => {
                setLocation(l);
                requestAnimationFrame(() => {
                  document
                    .querySelector<HTMLInputElement>(`.${styles.rows} input`)
                    ?.focus();
                });
              }}
              renderHit={(l) => (
                <>
                  {l.name}
                  <span className={styles.meta}>
                    {[l.classification, l.parent_name].filter(Boolean).join(' · ')}
                  </span>
                </>
              )}
            />
          )}
        </div>

        <div className={styles.rows}>
          {rows.map((r) => {
            const tiers = r.subject ? tiersFor(r.subject) : [];
            return (
              <div key={r.id} className={styles.row}>
                {r.subject ? (
                  <button
                    className={styles.picked}
                    onClick={() => patch(r.id, { subject: null, query: '', quality: '' })}
                  >
                    {r.subject.name} ✕
                  </button>
                ) : (
                  <Autocomplete
                    placeholder={resources.length === 0 ? 'Item…' : 'Resource…'}
                    query={r.query}
                    onQuery={(q) => patch(r.id, { query: q })}
                    hits={r.query ? fuzzyFilter(r.query, subjects, (s) => s.name, 6) : []}
                    keyOf={(s) => `${s.kind}:${s.uuid}`}
                    onPick={(s) => {
                      patch(r.id, { subject: s, query: '', quality: '' });
                      // the input turns into the picked chip — advance
                      // focus so Tab flow continues instead of landing
                      // back on the chip (stamped loot rows have no
                      // quality control — jump straight to quantity)
                      requestAnimationFrame(() => {
                        (
                          document.querySelector<HTMLElement>(`[data-quality="${r.id}"]`) ??
                          document.querySelector<HTMLElement>(`[data-qty="${r.id}"]`)
                        )?.focus();
                      });
                    }}
                    renderHit={(s) => (
                      <>
                        {s.name}
                        <span className={styles.meta}>{s.meta}</span>
                      </>
                    )}
                  />
                )}
                {r.subject !== null &&
                r.subject.kind === 'item' &&
                fixedItemQuality !== undefined ? (
                  // loot flow: unknown provenance = the q500 default
                  <span
                    className={styles.quality}
                    title="loot of unknown provenance counts as q500"
                  >
                    q{fixedItemQuality}
                  </span>
                ) : r.subject !== null && tiers.length === 0 ? (
                  // no synced tier constants (orphan harvestables have
                  // in-game tiers our source lacks) — free 0-1000
                  // entry, blank = quality-less
                  <input
                    className={
                      r.quality !== '' && !freeQualityValid(r.quality)
                        ? styles.qualityBad
                        : styles.quality
                    }
                    data-quality={r.id}
                    placeholder="q 0-1000"
                    inputMode="numeric"
                    title="tier constants for this material are not synced — enter the observed quality"
                    value={r.quality}
                    onChange={(e) => patch(r.id, { quality: e.target.value })}
                  />
                ) : (
                  <select
                    className={styles.quality}
                    data-quality={r.id}
                    disabled={r.subject === null}
                    value={r.quality}
                    onChange={(e) => patch(r.id, { quality: e.target.value })}
                  >
                    <option value="">q…</option>
                    {tiers.map((t) => (
                      <option key={t} value={t}>
                        {t === 0 ? 'q0 (shop)' : `q${t}`}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  className={styles.qty}
                  data-qty={r.id}
                  placeholder={
                    r.subject?.kind === 'item'
                      ? 'pcs'
                      : unitMode === 'scu' ? 'SCU' : 'cSCU'
                  }
                  inputMode="decimal"
                  value={r.qty}
                  onChange={(e) => patch(r.id, { qty: e.target.value })}
                />
              </div>
            );
          })}
        </div>

        <footer className={styles.foot}>
          {error && <span className={styles.error}>{error}</span>}
          {validated.incomplete > 0 && (
            <span className={styles.warn}>
              {validated.incomplete} row{validated.incomplete > 1 ? 's' : ''} incomplete
            </span>
          )}
          <button className={styles.submit} disabled={!canSubmit} onClick={() => void submit()}>
            {busy
              ? 'Adding…'
              : `Add ${validated.entries.length} holding${validated.entries.length === 1 ? '' : 's'}`}
          </button>
        </footer>
      </div>
    </div>
  );
}
