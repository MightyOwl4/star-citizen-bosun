/**
 * The lens rule subject (039): everything | a category | a set of
 * materials. One of three shapes, never mixed — picking a material
 * clears the category and vice versa. Shared by the personal and the
 * org rule editors so the grammar reads the same everywhere.
 */
import { useMemo, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { fuzzyFilter } from '@/lib/fuzzy';
import styles from './LensRuleControls.module.scss';

export interface SubjectCandidate {
  uuid: string;
  name: string;
  unit: 'scu' | 'count';
}

/** the stored values are the crafting-family keys (craftingFamilyFor's
 * output, the same split behind every shelf view) — never raw catalog
 * category tokens, which cut across the shelves */
export const CATEGORIES = [
  { value: 'mineral', label: 'minerals (ship-mining)' },
  { value: 'hand', label: 'harvestables (hand & ROC)' },
] as const;

export function categoryLabel(value: string): string {
  return CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

/** per-rule subject ceiling — keeps the chip row readable and the
 * rule a filter, not an inventory dump (a bigger set wants a category
 * or an everything rule with a quality window). 5: six long names
 * overflow the chip row even on wide screens */
export const MAX_SUBJECTS = 5;

export function SubjectPicker({
  subjectUuids,
  subjectCategory,
  candidates,
  nameOf,
  onChange,
}: {
  subjectUuids: string[] | null;
  subjectCategory: string | null;
  candidates: SubjectCandidate[];
  nameOf: (uuid: string) => string;
  onChange: (p: { subjectUuids: string[] | null; subjectCategory: string | null }) => void;
}) {
  const [query, setQuery] = useState('');
  const picked = subjectUuids ?? [];
  const pickedSet = useMemo(() => new Set(picked), [picked]);
  const hits = useMemo(
    () =>
      query.trim() === ''
        ? []
        : fuzzyFilter(query, candidates.filter((c) => !pickedSet.has(c.uuid)), (c) => c.name, 8),
    [query, candidates, pickedSet],
  );

  return (
    <div className={styles.subject}>
      {subjectCategory !== null ? (
        <button
          type="button"
          className={styles.chip}
          title="match everything instead"
          onClick={() => onChange({ subjectUuids: null, subjectCategory: null })}
        >
          {categoryLabel(subjectCategory)} ✕
        </button>
      ) : (
        picked.map((uuid) => (
          <button
            key={uuid}
            type="button"
            className={styles.chip}
            title="remove from this rule"
            onClick={() => {
              const rest = picked.filter((u) => u !== uuid);
              onChange({ subjectUuids: rest.length > 0 ? rest : null, subjectCategory: null });
            }}
          >
            {nameOf(uuid)} ✕
          </button>
        ))
      )}
      {subjectCategory === null && picked.length < MAX_SUBJECTS && (
        <span className={styles.addBox}>
          <Autocomplete
            placeholder={picked.length === 0 ? 'every material…' : 'add…'}
            query={query}
            onQuery={setQuery}
            hits={hits}
            keyOf={(c) => c.uuid}
            renderHit={(c) => c.name}
            onPick={(c) => {
              if (picked.length >= MAX_SUBJECTS) return;
              onChange({ subjectUuids: [...picked, c.uuid], subjectCategory: null });
              setQuery('');
            }}
          />
        </span>
      )}
      {subjectCategory === null && picked.length >= MAX_SUBJECTS && (
        <span className={styles.maxNote} title={`a rule targets at most ${MAX_SUBJECTS} materials — reach for a category or a quality window instead`}>
          {MAX_SUBJECTS} max
        </span>
      )}
      {subjectCategory === null && picked.length === 0 && (
        <span className={styles.catBtns}>
          {CATEGORIES.map((c) => (
            <button
              key={c.value}
              type="button"
              className={styles.catBtn}
              title={`match every ${c.label} material — follows the catalog, new ones included`}
              onClick={() => onChange({ subjectUuids: null, subjectCategory: c.value })}
            >
              {c.label.split(' ')[0]}
            </button>
          ))}
        </span>
      )}
    </div>
  );
}
