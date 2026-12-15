/**
 * Settings → Logbook (feature 056): what the desktop app read from
 * the game's own log and telemetry and sent here, with your consent.
 * Read-only on the web; the one action is deleting it. The events
 * themselves, and what they add up to, are the Logbook section (059).
 */
import { useState } from 'react';
import { NavLink } from 'react-router';
import { useClearLogbook, useLogbookCounts, useLogbookState, usePlaceNames } from '@/lib/api/logbook';
import { KIND_LABEL, LOGBOOK_DAYS, LOGBOOK_KINDS, exactBalance, placeName } from '@/lib/logbook';
import styles from './LogbookSection.module.scss';

const when = (iso: string): string => `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;

export function LogbookSection() {
  const { data: state, isLoading } = useLogbookState();
  const { data: names = {} } = usePlaceNames();
  const { data: counts } = useLogbookCounts();
  const clear = useClearLogbook();
  const [confirming, setConfirming] = useState(false);

  const total = counts ? LOGBOOK_KINDS.reduce((sum, k) => sum + counts[k], 0) : 0;
  const empty = !isLoading && !state && total === 0;

  return (
    <section className={styles.card}>
      <h2 className={styles.title}>Logbook</h2>
      <p className={styles.lead}>
        The <NavLink to="/capture">desktop app</NavLink> can read the game&rsquo;s own log file and
        local telemetry — only after you agree there — and keep a logbook here: where you are,
        your aUEC balance, and what moved through your inventory and the shops.
      </p>

      <ul className={styles.terms}>
        <li>
          <strong>What is sent:</strong> location changes, your balance when it changes, ships
          boarded and called, items and cargo moved, purchases, sales, commodity trades, ore sold at
          a refinery, aUEC you sent or received, when the game was started and closed, and when you
          entered and left the universe.
        </li>
        <li>
          <strong>Never sent:</strong> anything about other players — with two exceptions: the
          other side of an aUEC transfer, and the owner of a ship you board. Not the log itself,
          not what you type into a kiosk, not your health, position or flight data.
        </li>
        <li>
          <strong>Who sees it:</strong> you. It is not part of any lens, organisation, share link
          or AI connection.
        </li>
        <li>
          <strong>What Bosun does with it:</strong> a commodity trade it saw, or aUEC moving
          between you and another player, is offered to you as a pending action — a trade form
          with what is known filled in. Nothing is added to your trade log or taken from Materials
          until you save it. The Logbook section adds your own events up for you — balance by day,
          the ships and places you return to. A trade you save from a transfer keeps the other player&rsquo;s
          in-game name in your trade log, where it stays after the logbook&rsquo;s{' '}
          {LOGBOOK_DAYS} days.
        </li>
        <li>
          <strong>Your days:</strong> the Logbook section counts a session, and the balance read during
          it, for the day it started in your time zone. The zone is your browser&rsquo;s, saved in your
          account at sign-in; <NavLink to="/settings/account">Settings → Account</NavLink> shows it.
        </li>
        <li>
          <strong>How long:</strong> Bosun keeps {LOGBOOK_DAYS} days of history; the desktop app
          keeps its own copy on your machine until you clear it there.
        </li>
        <li>
          <strong>Turning it off:</strong> in the desktop app&rsquo;s Settings. Deleting what is
          already here is the button below.
        </li>
      </ul>

      {empty && (
        <p className={styles.empty}>
          Nothing here yet — the logbook starts when you agree to it in the desktop app.
        </p>
      )}

      {state && (
        <dl className={styles.now}>
          <dt>Location</dt>
          <dd>
            {state.location_code
              ? `${state.location_left_at ? 'left ' : ''}${placeName(state.location_code, names)} · ${when(
                  state.location_left_at ?? state.location_at ?? '',
                )}`
              : '—'}
          </dd>
          <dt>Balance</dt>
          <dd>
            {state.balance !== null
              ? `${exactBalance(state.balance)} · ${when(state.balance_at ?? '')}`
              : '— (the game’s telemetry is not enabled, or has not been read yet)'}
          </dd>
          <dt>Ship</dt>
          <dd>
            {state.ship_name
              ? `${state.ship_name}${state.ship_owner ? ` (${state.ship_owner}’s)` : ''}`
              : '—'}
          </dd>
        </dl>
      )}

      {counts && total > 0 && (
        <>
          <h3 className={styles.sub}>Kept in your account</h3>
          <ul className={styles.counts}>
            {LOGBOOK_KINDS.filter((k) => counts[k] > 0).map((k) => (
              <li key={k}>
                <span>{KIND_LABEL[k]}</span>
                <span className={styles.count}>{counts[k].toLocaleString('en-US')}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {counts && total > 0 && (
        <p className={styles.pointer}>
          If you want to see what all of this adds up to — your balance over time, the ships and places you
          keep coming back to, and every event with filters — it is in{' '}
          <NavLink to="/logbook">the Logbook section</NavLink>.
        </p>
      )}

      {!empty && (
        <div className={styles.danger}>
          {confirming ? (
            <>
              <span className={styles.hint}>
                Deletes the history and the current location and balance from your account. The
                desktop app&rsquo;s own copy is not touched, and it will send new events unless you
                turn the logbook off there.
              </span>
              <button
                type="button"
                className={styles.dangerBtn}
                disabled={clear.isPending}
                onClick={() => clear.mutate(undefined, { onSettled: () => setConfirming(false) })}
              >
                Delete it
              </button>
              <button type="button" className={styles.ghostBtn} onClick={() => setConfirming(false)}>
                Keep
              </button>
            </>
          ) : (
            <button type="button" className={styles.ghostBtn} onClick={() => setConfirming(true)}>
              Delete logbook…
            </button>
          )}
        </div>
      )}
      {clear.error && <p className={styles.error}>{clear.error.message}</p>}
    </section>
  );
}
