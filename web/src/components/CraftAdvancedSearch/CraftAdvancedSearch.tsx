/**
 * The Crafting library's advanced search (053): start from the
 * material. Presentational — every value lives in the URL, owned by
 * the page; this form only draws them and reports clicks.
 */
import { Segmented } from '@/components/Segmented/Segmented';
import { SubjectPicker, type SubjectCandidate } from '@/components/LensRuleControls/SubjectPicker';
import { TierMark } from '@/components/TierMark/TierMark';
import type { RankFilter } from '@/lib/craftUses';
import type { StatTier } from '@/lib/statPriority';
import styles from './CraftAdvancedSearch.module.scss';

export type SourceKind = 'pick' | 'mine' | 'lens';
export type PropState = 'off' | 'include' | 'exclude';

export interface PropChip {
  key: string;
  name: string;
  /** best rank the property has among the offered uses */
  tier: StatTier;
}

const SOURCES: ReadonlyArray<{ value: SourceKind; label: string }> = [
  { value: 'pick', label: 'Picked' },
  { value: 'mine', label: 'My Materials' },
  { value: 'lens', label: 'A lens' },
];

const RANKS: ReadonlyArray<{ value: RankFilter; label: string }> = [
  { value: 'any', label: 'any use' },
  { value: 'primary', label: 'primary stat' },
  { value: 'secondary', label: 'secondary stat' },
];

/** off → include → exclude → off */
export function nextPropState(s: PropState): PropState {
  return s === 'off' ? 'include' : s === 'include' ? 'exclude' : 'off';
}

const PROP_TITLE: Record<PropState, string> = {
  off: 'click: only uses that move this',
  include: 'only uses that move this — click again to hide them instead',
  exclude: 'uses that move nothing else are hidden — click to clear',
};

export function CraftAdvancedSearch({
  signedIn,
  source,
  onSource,
  lenses,
  lensId,
  onLens,
  picked,
  candidates,
  nameOf,
  onPicked,
  rank,
  onRank,
  props,
  propState,
  onProp,
  coveredOnly,
  onCoveredOnly,
}: {
  signedIn: boolean;
  source: SourceKind;
  onSource: (s: SourceKind) => void;
  /** the user's Materials lenses */
  lenses: ReadonlyArray<{ id: number; name: string }>;
  lensId: number | null;
  onLens: (id: number) => void;
  picked: string[];
  candidates: SubjectCandidate[];
  nameOf: (uuid: string) => string;
  onPicked: (uuids: string[]) => void;
  rank: RankFilter;
  onRank: (r: RankFilter) => void;
  props: PropChip[];
  propState: (key: string) => PropState;
  onProp: (key: string, next: PropState) => void;
  coveredOnly: boolean;
  onCoveredOnly: (on: boolean) => void;
}) {
  const stockSource = source !== 'pick';
  return (
    <section className={styles.form} aria-label="Advanced search">
      <div className={styles.row}>
        <span className={styles.label}>Materials</span>
        {signedIn ? (
          <Segmented
            options={SOURCES}
            value={source}
            onChange={(v) => v && onSource(v)}
            ariaLabel="Material source"
          />
        ) : (
          <span className={styles.hint}>sign in to search from your own stock or a lens</span>
        )}
        {source === 'pick' && (
          <SubjectPicker
            subjectUuids={picked.length > 0 ? picked : null}
            subjectCategory={null}
            candidates={candidates}
            nameOf={nameOf}
            onChange={(p) => onPicked(p.subjectUuids ?? [])}
            quickCategories={[]}
            placeholder="any material — type to pick…"
            removeTitle="remove from the search"
          />
        )}
        {source === 'mine' && (
          <span className={styles.hint}>everything you hold that is free to use</span>
        )}
        {source === 'lens' &&
          (lenses.length > 0 ? (
            <select
              className={styles.select}
              aria-label="Lens"
              value={lensId ?? ''}
              onChange={(e) => onLens(Number(e.target.value))}
            >
              {lenses.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          ) : (
            <span className={styles.hint}>you have no Materials lens yet</span>
          ))}
        {stockSource && (
          <button
            type="button"
            className={coveredOnly ? styles.pillOn : styles.pill}
            aria-pressed={coveredOnly}
            title="only recipes this stock can craft outright"
            onClick={() => onCoveredOnly(!coveredOnly)}
          >
            {coveredOnly ? '✓ ' : ''}Fully covered
          </button>
        )}
      </div>
      <div className={styles.row}>
        <span className={styles.label}>Used for</span>
        <Segmented
          options={RANKS}
          value={rank}
          onChange={(v) => onRank(v ?? 'any')}
          ariaLabel="Rank of the use"
        />
      </div>
      <div className={styles.row}>
        <span className={styles.label}>Moves</span>
        {props.length === 0 ? (
          <span className={styles.hint}>nothing to offer under the current filters</span>
        ) : (
          <span className={styles.chips}>
            {props.map((p) => {
              const state = propState(p.key);
              return (
                <button
                  key={p.key}
                  type="button"
                  className={styles[`prop_${state}`]}
                  title={PROP_TITLE[state]}
                  aria-label={`${p.name}: ${state}`}
                  onClick={() => onProp(p.key, nextPropState(state))}
                >
                  <TierMark tier={p.tier} />
                  {state === 'exclude' ? 'not ' : ''}
                  {p.name}
                </button>
              );
            })}
          </span>
        )}
      </div>
    </section>
  );
}
