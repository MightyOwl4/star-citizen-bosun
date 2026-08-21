/**
 * Bulk add-holdings dialog: one mandatory storage location, many
 * resource rows — strictly validated (name must resolve, quality must
 * be a legal tier constant for that resource), quantities entered in
 * SCU or cSCU via the header flip switch (materials only; gems and
 * other items always count in pieces). Rows grow on demand.
 */
import { useEffect, useMemo, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { LocationPicker } from '@/components/LocationPicker/LocationPicker';
import { useUpsertHolding } from '@/lib/api/materials';
import { buildBulkPayloads, type BulkEntry, type BulkUnitMode } from '@/lib/bulkAdd';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter } from '@/lib/fuzzy';
import { usePreferences } from '@/app/settings';
import { freeQualityValid } from '@/lib/quality';
import { makeQualityChoicesFor } from '@/lib/specialTiers';
import type { ItemRow, LocationRow, MaterialRow } from '@/types/crafting';
import type { QualityTierRow } from '@/types/materials';
import styles from './BulkAddDialog.module.scss';

interface Subject {
  kind: 'material' | 'item';
  uuid: string;
  name: string;
  meta: string;
  /** pieces for items and gem materials; SCU otherwise */
  unit: 'scu' | 'count';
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
  pieceMaterials,
  storageLocations,
  allTiers,
  recordedBuild,
  title = 'Add materials',
  fixedItemQuality,
  fixedMaterialQuality,
  onClose,
}: {
  /** The subject pool — exactly the materials the tier table displays. */
  resources: MaterialRow[];
  /** Full material catalog — used to follow refined→raw tier links. */
  materials: MaterialRow[];
  /** Item subjects (the Stash's pool) — counted in pieces. */
  items?: ItemRow[];
  /** Material uuids counted in PIECES (hand-gathered gems): their
   * quantity field asks for pcs and the SCU/cSCU mode skips them. */
  pieceMaterials?: ReadonlySet<string>;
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
  /**
   * Stamp every MATERIAL row instead of asking (the Commodities flow,
   * 023: flat stock has no quality — rows record at the shop quality
   * q0 to honor the mandatory-quality rule). No quality control shows.
   */
  fixedMaterialQuality?: number;
  onClose: () => void;
}) {
  const upsert = useUpsertHolding();
  const prefs = usePreferences();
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
        unit: pieceMaterials?.has(m.uuid) ? ('count' as const) : ('scu' as const),
      })),
      ...items.map((i) => ({
        kind: 'item' as const,
        uuid: i.uuid,
        name: i.name,
        meta: i.type_label ?? 'item',
        unit: 'count' as const,
      })),
    ],
    [resources, items, pieceMaterials],
  );

  // legal quality choices per subject: the gradation ladder (raw-ore
  // linkage, curated polyfill) plus the special tiers — q0 shop stock
  // and q500 shop/loot dismantle output where the catalog says the
  // material can have them (018; pre-018 snapshots fall back to the
  // old ad-hoc q0 append).
  const tiersFor = useMemo(() => {
    // q0 shop stock is the Commodities shelf's business (023b)
    const choicesFor = makeQualityChoicesFor(allTiers, materials, { shop: false });
    return (s: Subject): number[] =>
      // items have no tier constants — free 0–1000 entry
      s.kind === 'item' ? [] : choicesFor(s.uuid, s.name);
  }, [materials, allTiers]);

  const patch = (id: number, part: Partial<RowState>) =>
    setRows((rs) => {
      const out = rs.map((r) => (r.id === id ? { ...r, ...part } : r));
      // grow on demand: keep one untouched row at the tail
      if (out[out.length - 1].subject !== null) out.push(blankRow());
      return out;
    });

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
      // the stamp for this row's kind, when the flow fixes one
      const stamped =
        r.subject === null
          ? undefined
          : r.subject.kind === 'item'
            ? fixedItemQuality
            : fixedMaterialQuality;
      const tiers = r.subject ? tiersFor(r.subject) : [];
      // r.quality '' would coerce to 0 — q0 is legal, empty is not.
      // Subjects without synced tier constants (orphan harvestables
      // like Sadaryx) take a free 0-1000 value. Blank is never valid:
      // unknown-quality stock poisons every downstream computation
      // (user call 2026-07-22 — quality is mandatory for materials).
      const qualityOk =
        stamped !== undefined ||
        (tiers.length === 0
          ? freeQualityValid(r.quality)
          : r.quality !== '' && tiers.includes(Number(r.quality)));
      if (r.subject === null || !qualityOk || !(qty > 0)) {
        incomplete += 1;
        continue;
      }
      entries.push({
        subject: r.subject,
        quality: stamped ?? Number(r.quality),
        qty,
      });
    }
    return { entries, incomplete };
  }, [rows, tiersFor, fixedItemQuality, fixedMaterialQuality]);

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
          <LocationPicker
            locations={storageLocations}
            picked={location}
            placeholder="Storage location…"
            onPick={(l) => {
              setLocation(l);
              if (l === null) return;
              requestAnimationFrame(() => {
                document
                  .querySelector<HTMLInputElement>(`.${styles.rows} input`)
                  ?.focus();
              });
            }}
          />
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
                {fixedMaterialQuality !== undefined && r.subject?.kind !== 'item' ? (
                  // commodities flow (023): flat stock, no quality
                  // asked — no control even on the blank trailing row;
                  // picked rows record at the fixed shop quality
                  null
                ) : r.subject !== null &&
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
                        {`q${t}`}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  className={styles.qty}
                  data-qty={r.id}
                  placeholder={
                    r.subject?.unit === 'count'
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
