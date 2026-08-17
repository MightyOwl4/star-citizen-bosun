/**
 * The site-wide location picker (019): an Autocomplete whose dropdown
 * opens on focus with the user's recent picks leading (MRU, capped at
 * 5, synced preference), a divider, then the whole pool. While typing,
 * matching recents stay pinned above the other matches. Never
 * preselects — explicit picks only (user call 2026-08-16: an
 * unnoticed wrong default gets saved) — and every pick records the
 * location as a recent. Picked state renders as the usual clear-chip.
 */
import { useMemo, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { useSettings } from '@/app/settings';
import {
  buildLocationHits,
  parseRecentLocations,
  pushRecentLocation,
} from '@/lib/locationPicker';
import type { LocationRow } from '@/types/crafting';
import styles from './LocationPicker.module.scss';

export function LocationPicker({
  locations,
  picked,
  onPick,
  placeholder,
  disabled = false,
}: {
  /** the candidate pool (callers pass their storageLocations) */
  locations: LocationRow[];
  picked: LocationRow | null;
  /** null = the chip was cleared */
  onPick: (location: LocationRow | null) => void;
  placeholder: string;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState('');
  const { prefs, setPref } = useSettings();

  const { hits, dividerAfter } = useMemo(
    () =>
      picked
        ? { hits: [], dividerAfter: null }
        : buildLocationHits(locations, parseRecentLocations(prefs.recentLocations), query),
    [picked, locations, prefs.recentLocations, query],
  );

  if (picked) {
    return (
      <button
        className={styles.picked}
        disabled={disabled}
        onClick={() => {
          onPick(null);
          setQuery('');
        }}
      >
        {picked.name} ✕
      </button>
    );
  }

  return (
    <Autocomplete
      placeholder={placeholder}
      query={query}
      onQuery={setQuery}
      hits={hits}
      keyOf={(l) => l.uuid}
      dividerAfter={dividerAfter}
      onPick={(l) => {
        setPref('recentLocations', pushRecentLocation(prefs.recentLocations, l.uuid));
        onPick(l);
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
  );
}
