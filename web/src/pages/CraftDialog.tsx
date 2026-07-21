/**
 * Craft dialog (feature 012): record a fabricator run from the
 * configurator's current per-slot qualities. Tracked inputs are
 * consumed at the fabricator location — tolerating shortfall, never
 * blocking — and the output entry lands in Items at the same place.
 */
import { useEffect, useMemo, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { useLocations } from '@/lib/api/crafting';
import { useHoldings } from '@/lib/api/materials';
import { useRecordCraft } from '@/lib/api/items';
import { planCraftConsumption, type CraftIngredient } from '@/lib/craftConsumption';
import { fuzzyFilter, WORD_START_SCORE } from '@/lib/fuzzy';
import { formatQty } from '@/lib/quantity';
import type { LocationRow } from '@/types/crafting';
import styles from './CraftDialog.module.scss';

export interface CraftDialogIngredient extends CraftIngredient {
  unit: 'scu' | 'count';
}

export function CraftDialog({
  versionId,
  outputName,
  outputItemUuid,
  ingredients,
  defaultQuality,
  recordedBuild,
  onClose,
}: {
  versionId: number | null;
  outputName: string;
  outputItemUuid: string;
  ingredients: CraftDialogIngredient[];
  /** the configurator's blended (plain-mean) quality */
  defaultQuality: number;
  recordedBuild: string;
  onClose: () => void;
}) {
  const { data: locations = [] } = useLocations(versionId);
  const { data: holdings = [] } = useHoldings();
  const craft = useRecordCraft();

  const [units, setUnits] = useState('1');
  // the game's fabricator has the final say — editable prefill
  const [quality, setQuality] = useState(String(defaultQuality));
  const [locQuery, setLocQuery] = useState('');
  const [loc, setLoc] = useState<LocationRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const storageLocations = useMemo(
    () => locations.filter((l) => l.has_storage && !l.name.includes('PLACEHOLDER')),
    [locations],
  );

  const n = Number(units);
  const unitsValid = units !== '' && Number.isInteger(n) && n >= 1;
  const plan = useMemo(
    () =>
      loc === null || !unitsValid
        ? null
        : planCraftConsumption(holdings, ingredients, loc.uuid, n),
    [holdings, ingredients, loc, unitsValid, n],
  );

  const q = quality === '' ? null : Number(quality);
  // why the button is disabled — the form has no mandatory-field marks
  const why = busy
    ? null
    : loc === null
      ? 'pick the fabricator location'
      : !unitsValid
        ? 'units must be at least 1'
        : q === null || q < 0 || q > 1000
          ? 'quality must be 0–1000'
          : null;
  const canSubmit = why === null && !busy;

  const fmt = (qty: number, unit: 'scu' | 'count') =>
    unit === 'scu' ? `${formatQty(qty)} SCU` : `×${qty}`;

  const submit = async () => {
    if (!loc || !plan || q === null) return;
    setBusy(true);
    setError(null);
    try {
      const holdingsById = new Map(holdings.map((h) => [h.id, h]));
      await craft.mutateAsync({
        outputItemUuid,
        quality: q,
        units: n,
        locationUuid: loc.uuid,
        recordedBuild,
        picks: plan.decrements.map((d) => ({
          holding: holdingsById.get(d.holdingId)!,
          take: d.take,
        })),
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
          <h3 className={styles.title}>Craft — {outputName}</h3>
          <button className={styles.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        <div className={styles.fieldRow}>
          <span className={styles.label}>Fabricator</span>
          {loc ? (
            <button
              className={styles.picked}
              onClick={() => {
                setLoc(null);
                setLocQuery('');
              }}
            >
              {loc.name} ✕
            </button>
          ) : (
            <Autocomplete
              placeholder="Where does the run happen?"
              query={locQuery}
              onQuery={setLocQuery}
              hits={fuzzyFilter(locQuery, storageLocations, (l) => l.name, 8, WORD_START_SCORE)}
              keyOf={(l) => l.uuid}
              onPick={setLoc}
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
        <div className={styles.fieldRow}>
          <span className={styles.label}>Units</span>
          <input
            className={styles.numInput}
            inputMode="numeric"
            value={units}
            onChange={(e) => setUnits(e.target.value.replace(/\D/g, ''))}
          />
          <span className={styles.label}>Quality</span>
          <input
            className={styles.numInput}
            inputMode="numeric"
            title="prefilled with the configurator's blended quality — correct it if the in-game fabricator disagrees"
            value={quality}
            onChange={(e) => setQuality(e.target.value.replace(/\D/g, ''))}
          />
        </div>

        {plan !== null && loc !== null && (
          <div className={styles.preview}>
            <div className={styles.previewHead}>
              <span>consumes at {loc.name}</span>
              <span className={styles.previewCols}>required · tracked</span>
            </div>
            {plan.lines.map((l, i) => {
              const ing = ingredients[i];
              const short = l.tracked < l.required;
              return (
                <div key={i} className={styles.previewRow}>
                  <span className={styles.previewName}>
                    {l.name}
                    <span className={styles.previewQ}>q{ing.quality}</span>
                  </span>
                  <span className={styles.previewQty}>{fmt(l.required, ing.unit)}</span>
                  <span className={short ? styles.previewShort : styles.previewOk}>
                    {fmt(l.tracked, ing.unit)}
                  </span>
                </div>
              );
            })}
            {plan.shortfalls.length > 0 && (
              <p className={styles.shortNote}>
                ⚠ not fully tracked — the craft still records; whatever is
                tracked is consumed, the rest is assumed untracked. Only stock
                matching each slot&apos;s quality (or unspecified quality)
                counts.
              </p>
            )}
          </div>
        )}

        <footer className={styles.foot}>
          <span className={styles.footLeft}>
            <span className={styles.tip}>
              output lands in Items at the fabricator location
            </span>
            {why && <span className={styles.why}>{why}</span>}
          </span>
          {error && <span className={styles.error}>{error}</span>}
          <button className={styles.submit} disabled={!canSubmit} onClick={() => void submit()}>
            {busy ? 'Recording…' : `Craft ×${unitsValid ? n : '?'}`}
          </button>
        </footer>
      </div>
    </div>
  );
}
