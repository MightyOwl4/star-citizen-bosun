/**
 * The lens rule subject (039): everything | a category | a set of
 * materials. One of three shapes, never mixed — picking a material
 * clears the category and vice versa. Shared by the personal and the
 * org rule editors so the grammar reads the same everywhere.
 */
import { useMemo, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { fuzzyFilter } from '@/lib/fuzzy';
import { ITEM_CATEGORY_PREFIX, itemCategoryLabel } from '@/lib/stashLens';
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
  // 050: a stash lens names the Stash's own type / subtype
  if (value.startsWith(ITEM_CATEGORY_PREFIX)) return itemCategoryLabel(value);
  return CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

/** a category offered through the search box (050: item types are too
 * many for buttons) */
export interface CategoryCandidate {
  key: string;
  label: string;
}

/** per-rule subject ceiling — keeps the chip row readable and the
 * rule a filter, not an inventory dump (a bigger set wants a category
 * or an everything rule with a quality window). 5: six long names
 * overflow the chip row even on wide screens */
export const MAX_SUBJECTS = 5;

const NO_CATEGORIES: readonly CategoryCandidate[] = [];

export function SubjectPicker({
  subjectUuids,
  subjectCategory,
  candidates,
  nameOf,
  onChange,
  quickCategories = CATEGORIES,
  searchCategories = NO_CATEGORIES,
  noun = 'material',
  placeholder,
  removeTitle = 'remove from this rule',
}: {
  subjectUuids: string[] | null;
  subjectCategory: string | null;
  candidates: SubjectCandidate[];
  nameOf: (uuid: string) => string;
  onChange: (p: { subjectUuids: string[] | null; subjectCategory: string | null }) => void;
  /** one-click category buttons (materials: the two families) */
  quickCategories?: ReadonlyArray<{ value: string; label: string }>;
  /** categories found by typing (stash: types and subtypes held) */
  searchCategories?: readonly CategoryCandidate[];
  /** what a subject is called on this shelf */
  noun?: 'material' | 'item';
  /** the empty box's hint; defaults to "every <noun>…" */
  placeholder?: string;
  /** a chip's tooltip, for callers that are not a rule (053) */
  removeTitle?: string;
}) {
  const [query, setQuery] = useState('');
  const picked = subjectUuids ?? [];
  const pickedSet = useMemo(() => new Set(picked), [picked]);
  type Hit = { uuid: string; name: string; category: boolean };
  const hits = useMemo<Hit[]>(() => {
    if (query.trim() === '') return [];
    // a category replaces the whole subject, so it is offered only
    // while nothing is picked yet
    const cats: Hit[] =
      picked.length === 0
        ? fuzzyFilter(query, [...searchCategories], (c) => c.label, 4).map((c) => ({
            uuid: c.key,
            name: c.label,
            category: true,
          }))
        : [];
    const subjects: Hit[] = fuzzyFilter(
      query,
      candidates.filter((c) => !pickedSet.has(c.uuid)),
      (c) => c.name,
      8,
    ).map((c) => ({ uuid: c.uuid, name: c.name, category: false }));
    return [...cats, ...subjects];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, candidates, pickedSet, searchCategories]);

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
            title={removeTitle}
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
            placeholder={picked.length === 0 ? (placeholder ?? `every ${noun}…`) : 'add…'}
            query={query}
            onQuery={setQuery}
            hits={hits}
            keyOf={(c) => c.uuid}
            renderHit={(c) => c.name}
            onPick={(c) => {
              if (c.category) {
                onChange({ subjectUuids: null, subjectCategory: c.uuid });
                setQuery('');
                return;
              }
              if (picked.length >= MAX_SUBJECTS) return;
              onChange({ subjectUuids: [...picked, c.uuid], subjectCategory: null });
              setQuery('');
            }}
          />
        </span>
      )}
      {subjectCategory === null && picked.length >= MAX_SUBJECTS && (
        <span className={styles.maxNote} title={`a rule targets at most ${MAX_SUBJECTS} ${noun}s — reach for a category or a quality window instead`}>
          {MAX_SUBJECTS} max
        </span>
      )}
      {subjectCategory === null && picked.length === 0 && (
        <span className={styles.catBtns}>
          {quickCategories.map((c) => (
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
