/**
 * The header chip (feature 056): where you are and what you hold, as
 * the desktop app last read them from the game. Absent until the
 * logbook has sent something — no desktop app, no chip.
 */
import { useEffect, useState } from 'react';
import { NavLink } from 'react-router';
import { useLogbookState, usePlaceNames } from '@/lib/api/logbook';
import { ageWords, exactBalance, formatBalance, placeName } from '@/lib/logbook';
import styles from './LogbookChip.module.scss';

/** re-render once a minute so the ages stay true between fetches */
function useMinute(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

export function LogbookChip() {
  const { data: state } = useLogbookState();
  const has = !!state && (state.location_code !== null || state.balance !== null);
  const { data: names = {} } = usePlaceNames(has);
  const now = useMinute();
  if (!has || !state) return null;

  const place = placeName(state.location_code, names);
  const left = state.location_left_at !== null;
  const placeAt = left ? state.location_left_at : state.location_at;
  const placeTitle = left
    ? `Left ${place} ${ageWords(placeAt, now)} ago — as your game's log last said`
    : `At ${place} for ${ageWords(placeAt, now)} — as your game's log last said`;

  return (
    <NavLink to="/settings/logbook" className={styles.chip} aria-label="Logbook">
      {place && (
        <span className={left ? styles.placeLeft : styles.place} title={placeTitle}>
          {left ? `left ${place}` : place}
          <span className={styles.age}> · {ageWords(placeAt, now)}</span>
        </span>
      )}
      {state.balance !== null && (
        <span
          className={styles.balance}
          title={`${exactBalance(state.balance)} — read ${ageWords(state.balance_at, now)} ago`}
        >
          {formatBalance(state.balance)}
        </span>
      )}
    </NavLink>
  );
}
