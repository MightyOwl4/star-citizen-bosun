/**
 * UEX marketplace setup (045): the player's UEX secret key, checked
 * on paste and kept encrypted by the relay; the UEX lens and its
 * place switch; the whole-SCU rounding the feeds use; the value floor
 * (v4); forget with a confirm. The ties themselves live under "UEX
 * listings…" on the Lenses page and the Trade tab bar.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { useSettings } from '@/app/settings';
import { lensesOfKind, useLenses } from '@/lib/api/lenses';
import { formatAuec, parseAuec } from '@/lib/auec';
import { isRelayStatus, statusText, useCheckUexKey, useForgetUexKey, useRelayPing, useUexAccount } from '@/lib/api/uex';
import base from './IntegrationScmdbPage.module.scss';
import settings from './SettingsPage.module.scss';
import styles from './IntegrationUexPage.module.scss';

const ROUNDINGS = [
  { id: 'cut', label: 'cut off', hint: '7.4 SCU → 7: never promise what the box cannot hold' },
  { id: 'round', label: 'round', hint: '7.6 SCU → 8' },
] as const;

export function IntegrationUexPage() {
  const { data: account, isPending } = useUexAccount();
  const check = useCheckUexKey();
  const forget = useForgetUexKey();
  const { prefs, setPref } = useSettings();
  const ping = useRelayPing();
  const { data: lensData } = useLenses();
  // 050: the materials UEX lens is a materials lens
  const lenses = lensesOfKind(lensData?.lenses, 'materials');
  const stashLenses = lensesOfKind(lensData?.lenses, 'items');
  const [key, setKey] = useState('');
  const [confirmForget, setConfirmForget] = useState(false);
  // free-typed M/k amount ("1M") — committed when it parses
  const [floorText, setFloorText] = useState(() => (prefs.uexMinListingAuec > 0 ? formatAuec(prefs.uexMinListingAuec) : ''));

  const connected = account !== null && account !== undefined && account.status === 'ok';
  const trimmed = key.trim();
  const answer = check.data;
  const checkedAt = account
    ? new Date(account.checked_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
    : null;

  return (
    <div className={base.page}>
      <Link to="/settings/integrations" className={base.back}>
        ‹ Integrations
      </Link>
      <h1 className={base.title}>
        UEX marketplace
        <span className={connected ? base.statusOn : base.statusOff}>
          {connected ? 'connected' : account ? 'paused' : 'not connected'}
        </span>
      </h1>

      <section className={base.card}>
        <p>
          A listing on the{' '}
          <a href="https://uexcorp.space/marketplace" target="_blank" rel="noreferrer noopener">
            UEX marketplace
          </a>{' '}
          can be <strong>fed</strong> by a line of one of your lenses: Bosun keeps the
          listing&apos;s in-stock number equal to what the lens releases, and marks it
          sold out when nothing is left. Title, price and description are never
          touched. Ties are made on the Lenses page, per lens, under{' '}
          <strong>UEX listings…</strong>
        </p>
        <p className={base.hint}>
          Bosun needs your UEX <strong>secret key</strong> for that — the 40-character
          key from your UEX profile. It is checked once on paste, stored encrypted, and
          used only to set the stock of listings you tie. Treat it like a password: it
          also lets its holder delete your listings. Forget it here any time.
        </p>
      </section>

      {!isPending && (
        <section className={base.card}>
          <h2 className={base.section}>{connected ? 'Your key' : 'Paste your key'}</h2>
          <p className={styles.meta} data-testid="relay-state">
            {ping.isPending
              ? 'relay: checking…'
              : ping.isError
                ? `relay: unreachable (${ping.error.message})`
                : ping.data?.ok
                  ? `relay: ok${ping.data.dry_run ? ' · sandbox (dry runs)' : ' · production'}`
                  : `relay: not wired — ${
                      ping.data?.token_ok === false
                        ? `Bosun's app token is refused by UEX (${ping.data.status})`
                        : 'the at-rest key is missing'
                    }`}
          </p>
          {account && (
            <p>
              Connected as <strong>{account.uex_username ?? 'a UEX account'}</strong>
              {account.status !== 'ok' && (
                <>
                  {' '}
                  — <span className={base.error}>paused: {statusText(account.status)}</span>
                </>
              )}
              <span className={styles.meta}> · checked {checkedAt}</span>
            </p>
          )}
          <div className={styles.keyRow}>
            <input
              className={styles.keyInput}
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={account ? 'paste a new key to replace it' : '40-character secret key'}
              aria-label="UEX secret key"
              value={key}
              onChange={(e) => {
                setKey(e.target.value);
                check.reset();
              }}
            />
            <button
              className={base.primaryBtn}
              disabled={trimmed.length !== 40 || check.isPending}
              onClick={() => check.mutate(trimmed, { onSuccess: (a) => a.ok && setKey('') })}
            >
              {check.isPending ? 'Checking…' : 'Check and save'}
            </button>
          </div>
          {trimmed.length > 0 && trimmed.length !== 40 && (
            <p className={base.hint}>a UEX secret key is exactly 40 characters ({trimmed.length} so far)</p>
          )}
          {answer && answer.ok && (
            <p className={styles.ok}>
              Key accepted — UEX knows you as <strong>{answer.username}</strong>
              {answer.rsi_verified === false && ', not RSI-verified yet (UEX requires that for marketplace writes)'}
              {answer.dry_run && ' · this Bosun runs against the UEX sandbox: pushes are dry runs'}
            </p>
          )}
          {answer && !answer.ok && (
            <p className={base.error}>
              {isRelayStatus(answer.status) ? 'Could not check the key' : 'UEX refused the key'}: {statusText(answer.status)}
            </p>
          )}
          {check.isError && <p className={base.error}>{check.error.message}</p>}
        </section>
      )}

      {account && (
        <section className={base.card}>
          <h2 className={base.section}>The UEX lens</h2>
          <p className={base.hint}>
            One lens feeds your listings: every live sell listing whose item and quality
            match a line the lens releases is tied by itself, and untied when it goes.
            A generic trade lens works; a lens made for UEX works too.
          </p>
          <select
            className={styles.lensSelect}
            aria-label="UEX lens"
            value={prefs.uexLensId ?? ''}
            onChange={(e) => setPref('uexLensId', e.target.value === '' ? null : Number(e.target.value))}
          >
            <option value="">no UEX lens — nothing is fed</option>
            {lenses.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <p className={base.hint}>
            Gear has its own: a <strong>stash lens</strong> feeds the listings of crafted
            and looted items, in whole pieces. A listing for a whole set is tied by hand
            to one of its pieces and follows that piece&apos;s count.
          </p>
          <select
            className={styles.lensSelect}
            aria-label="UEX stash lens"
            value={prefs.uexStashLensId ?? ''}
            onChange={(e) => setPref('uexStashLensId', e.target.value === '' ? null : Number(e.target.value))}
          >
            <option value="">no UEX stash lens — no gear listing is fed</option>
            {stashLenses.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <label
            className={styles.switchRow}
            title="800 Stileron split between Lorville and Ruin Station must not advertise 800 at Lorville"
          >
            <input
              type="checkbox"
              checked={prefs.uexLocationOnly}
              onChange={(e) => setPref('uexLocationOnly', e.target.checked)}
            />
            only the stock at the listing&apos;s own location (the place named in the ad; a
            place Bosun does not know gets the whole release)
          </label>
        </section>
      )}

      {account && (
        <section className={base.card}>
          <h2 className={base.section}>Whole SCU</h2>
          <p className={base.hint}>
            Bosun holds fractions; UEX shows whole SCU. How a fed listing&apos;s number is
            made from the release:
          </p>
          <span className={settings.segment}>
            {ROUNDINGS.map((r) => (
              <button
                key={r.id}
                type="button"
                title={r.hint}
                className={prefs.uexStockRounding === r.id ? settings.segmentActive : settings.segmentBtn}
                onClick={() => setPref('uexStockRounding', r.id)}
              >
                {r.label}
              </button>
            ))}
          </span>
        </section>
      )}

      {account && (
        <section className={base.card}>
          <h2 className={base.section}>Minimum listing value</h2>
          <p className={base.hint}>
            Your &ldquo;minimum trade 1M&rdquo; disclaimer, enforced: a fed listing whose
            number times its own UEX price falls under this is held at <strong>sold out</strong>,
            and comes back by itself once the stock clears the bar. Empty = no floor. A
            listing can carry its own minimum in SCU, boxes or pieces under{' '}
            <strong>UEX listings…</strong> — that one wins. Accepts M/k.
          </p>
          <span className={settings.numWrap}>
            <input
              className={settings.numInput}
              inputMode="numeric"
              aria-label="minimum listing value"
              placeholder="none"
              value={floorText}
              onChange={(e) => {
                setFloorText(e.target.value);
                const t = e.target.value.trim();
                if (t === '') {
                  setPref('uexMinListingAuec', 0);
                  return;
                }
                const n = parseAuec(t);
                if (n !== null && n >= 0) setPref('uexMinListingAuec', n);
              }}
            />
            <span className={settings.numUnit}>aUEC</span>
          </span>
        </section>
      )}

      {account && (
        <section className={base.dangerCard}>
          <h2 className={base.section}>Forget the key</h2>
          <p className={base.hint}>
            Stops every feed at once and unsets the UEX lens; the ties stay, paused,
            until a key is pasted and a lens is chosen again.
          </p>
          {!confirmForget ? (
            <button className={base.dangerBtn} onClick={() => setConfirmForget(true)}>
              Forget key
            </button>
          ) : (
            <div className={base.btnRow}>
              <button
                className={base.dangerBtn}
                disabled={forget.isPending}
                onClick={() =>
                  forget.mutate(undefined, {
                    onSuccess: () => {
                      setConfirmForget(false);
                      // no key, no UEX lens: the mark and the sync offer
                      // go with it (the ties stay, paused, for a new key)
                      setPref('uexLensId', null);
                      setPref('uexStashLensId', null);
                    },
                  })
                }
              >
                Yes, forget it
              </button>
              <button className={base.ghostBtn} onClick={() => setConfirmForget(false)}>
                Cancel
              </button>
            </div>
          )}
          {forget.isError && <p className={base.error}>{forget.error.message}</p>}
        </section>
      )}
    </div>
  );
}
