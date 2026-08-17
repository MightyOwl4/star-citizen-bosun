import { useEffect } from 'react';
import type { MaterialRow } from '@/types/crafting';
import type { QualityTierRow } from '@/types/materials';
import { displayMaterialName, elementCodeFor } from '@/lib/elementCodes';
import { tierTitle } from '@/lib/quality';
import { curatedQualityTiers } from '@/lib/qualityTiersVocab';
import { scanSignatureFor } from '@/lib/scanSignatures';
import { ElementTile } from './ElementTile';
import styles from './ElementTile.module.scss';

const TIERS_DESC = Array.from({ length: 8 }, (_, i) => 7 - i);

// Rocks don't stack rarer ores as deep — the highest quantity seen in
// the 'verse caps by rarity (matches scmdb's scan-code table).
const MAX_QUANTITY_BY_RARITY: Record<string, number> = {
  legendary: 2,
  epic: 3,
  rare: 4,
  uncommon: 5,
  common: 6,
};

/**
 * Full element card (the Strata-style ore reference): mining/handling
 * props and scan signature from the 00011 sync, plus the per-tier
 * quality constants. Scalars mostly live on the RAW form — pass it as
 * `raw` and its values win over the refined row's.
 */
export function ElementCard({
  material,
  raw,
  tiers,
  onClose,
}: {
  material: MaterialRow;
  raw?: MaterialRow | null;
  tiers: QualityTierRow[];
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pick = (f: (m: MaterialRow) => number | null): number | null =>
    (raw ? f(raw) : null) ?? f(material);
  const fmt = (x: number | null, unit = ''): string =>
    x === null ? '—' : `${x.toLocaleString('en-US')}${unit}`;

  const code = elementCodeFor(material.name) ?? '?';
  const rarity = raw?.tier ?? material.tier;
  const decay = pick((m) => m.volatility_health_decay);
  // Curated vocabulary first (the synced signature is a shared CLASS
  // value for ship ores); synced fallback is correct for gems/orphans.
  const signature = scanSignatureFor(material.name) ?? pick((m) => m.signature);
  // gradation only: special tiers (018, sentinel indices) must neither
  // render as phantom T-cells nor suppress the polyfill below
  const byIndex = new Map(
    tiers.filter((t) => t.kind === 'gradation').map((t) => [t.tier_index, t.quality_value]),
  );
  // polyfill: curated constants IFF the sync carries no gradation
  // (orphan harvestables like Sadaryx have in-game tiers the wiki lacks)
  const curated = byIndex.size === 0 ? curatedQualityTiers(material.name) : null;
  if (curated) curated.forEach((t) => byIndex.set(t.index, t.value));

  const props: Array<[string, string]> = [
    ['Scan signature', fmt(signature)],
    ['Density', fmt(pick((m) => m.density_g_per_cc), ' g/cc')],
    ['Instability', fmt(pick((m) => m.instability))],
    ['Resistance', fmt(pick((m) => m.resistance))],
    ['Volatility', fmt(pick((m) => m.volatility)) + (decay !== null ? ` (${decay} hp/s)` : '')],
    ['Rarity', rarity ?? '—'],
  ];

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div
        className={styles.card}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.cardHeader}>
          <ElementTile code={code} signature={signature} size="4.4em" fontSize="1.5rem" />
          <div className={styles.cardId}>
            <h4 className={styles.cardName}>{displayMaterialName(material.name)}</h4>
            <p className={styles.cardMeta}>
              {[material.category, raw && `mined as ${displayMaterialName(raw.name)} (raw)`]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <button className={styles.cardClose} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        <dl className={styles.props}>
          {props.map(([label, value]) => (
            <div key={label} className={styles.prop}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>

        {signature !== null && (
          <>
            {/* ship scanners return quantity × base signature — the
                multiples are what you actually read off a rock */}
            <p className={styles.stripCaption}>Signature × quantity</p>
            <div className={styles.tierStrip}>
              {Array.from(
                { length: MAX_QUANTITY_BY_RARITY[rarity ?? ''] ?? 6 },
                (_, i) => i + 1,
              ).map((n) => (
                <span key={n} className={styles.tierCell}>
                  <span className={styles.tierLabel}>×{n}</span>
                  <span className={styles.tierValue}>
                    {(signature * n).toLocaleString('en-US')}
                  </span>
                </span>
              ))}
            </div>
          </>
        )}

        {byIndex.size > 0 && (
          <>
            <p className={styles.stripCaption}>Quality tiers</p>
            <div className={styles.tierStrip}>
              {TIERS_DESC.map((t) => (
                <span key={t} className={styles.tierCell} title={tierTitle(t)}>
                  <span className={styles.tierLabel}>T{t}</span>
                  <span className={styles.tierValue}>
                    {byIndex.has(t) ? `q${byIndex.get(t)}` : '·'}
                  </span>
                </span>
              ))}
            </div>
          </>
        )}

      </div>
    </div>
  );
}
