/**
 * Settings — Account section (feature 006 follow-up): the signed-in
 * identity, linked provider logins, and self-service account deletion
 * (RPC delete_account, confirmed by typing the handle).
 */
import { useState } from 'react';
import { Navigate, NavLink, useNavigate, useParams } from 'react-router';
import { formatAuec, parseAuec } from '@/lib/auec';
import { useIntegration } from '@/lib/api/integrations';
import { useUexAccount } from '@/lib/api/uex';
import { usePuVersions } from '@/lib/api/patch';
import { useProfile, useSetHandle } from '@/lib/api/profile';
import { useSavedTimeZone } from '@/lib/api/timezone';
import { HANDLE_ADVICE, HANDLE_MAX, handleProblem, tidyHandle } from '@/lib/handle';
import { exportFileName, fetchMyData, saveAsFile } from '@/lib/exportData';
import { buildNewer } from '@/lib/patch';
import { supabase } from '@/lib/supabase/client';
import { displayHandle, useAuth } from '@/lib/auth';
import { useSettings } from '@/app/settings';
import { type FontScale } from '@/lib/preferences';
import { PatchCycleLine } from '@/components/PatchCycleLine/PatchCycleLine';
import { PatchRollDialog } from '@/pages/PatchRollDialog';
import { ConnectionsSection } from '@/pages/ConnectionsSection';
import { LogbookSection } from '@/pages/LogbookSection';
import styles from './SettingsPage.module.scss';

const PROVIDER_LABEL: Record<string, string> = {
  discord: 'Discord',
  google: 'Google',
  email: 'E-mail',
};

const TABS = ['account', 'preferences', 'integrations', 'connections', 'logbook'] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = {
  account: 'Account',
  preferences: 'Preferences',
  integrations: 'Integrations',
  connections: 'Connections',
  logbook: 'Logbook',
};

/** the handle, editable (066): the one name of the account that other
 * players see. Re-keyed on the saved handle, so a save resets the field. */
function HandleRow({ current }: { current: string }) {
  const setHandle = useSetHandle();
  const [text, setText] = useState(current);
  const changed = tidyHandle(text) !== current;
  const problem = changed ? handleProblem(text) : null;
  const message = problem ?? setHandle.error?.message ?? null;
  return (
    <form
      className={styles.row}
      onSubmit={(e) => {
        e.preventDefault();
        if (changed && problem === null) setHandle.mutate(text);
      }}
    >
      <label className={styles.label} htmlFor="settings-handle">
        Handle
      </label>
      <input
        id="settings-handle"
        className={styles.handleInput}
        value={text}
        maxLength={HANDLE_MAX}
        disabled={setHandle.isPending}
        onChange={(e) => setText(e.target.value)}
      />
      <button className={styles.handleSave} disabled={!changed || problem !== null || setHandle.isPending}>
        {setHandle.isPending ? 'Saving…' : 'Save'}
      </button>
      <span className={message ? styles.error : styles.hint}>
        {message ?? `Other players see it on your share links and in organisations. ${HANDLE_ADVICE}`}
      </span>
    </form>
  );
}

/** Everything kept under the account, as one file (066 T43). */
function ExportRow() {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [problem, setProblem] = useState<string | null>(null);
  const download = async () => {
    setState('busy');
    setProblem(null);
    try {
      saveAsFile(await fetchMyData(), exportFileName());
      setState('done');
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'The export failed.');
      setState('idle');
    }
  };
  return (
    <div className={styles.row}>
      <span className={styles.label}>Your data</span>
      <span className={styles.value}>
        <button className={styles.handleSave} onClick={() => void download()} disabled={state === 'busy'}>
          {state === 'busy' ? 'Gathering…' : 'Download my data'}
        </button>
      </span>
      <span className={problem ? styles.error : styles.meta}>
        {problem ??
          (state === 'done'
            ? 'Saved to your downloads.'
            : 'everything Bosun keeps under this account, as one JSON file — made in your browser, sent nowhere')}
      </span>
    </div>
  );
}

export function SettingsPage() {
  const { session } = useAuth();
  const navigate = useNavigate();
  // second-tier navigation lives in the URL (/settings/<tab>) so a
  // refresh or shared link lands on the same tab
  const { tab: tabParam } = useParams();
  // account-backed when signed in, localStorage otherwise (014)
  const { prefs, setPref } = useSettings();
  // free-typed M/k amount ("2.5M") — committed when it parses
  const [gainText, setGainText] = useState(() => formatAuec(prefs.uexMinGainAuec));
  const { data: scmdb } = useIntegration('scmdb');
  const { data: uex } = useUexAccount();
  const { data: feed } = usePuVersions();
  const { data: timeZone } = useSavedTimeZone();
  const { data: profile } = useProfile();
  const [rolling, setRolling] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!TABS.includes(tabParam as Tab)) {
    return <Navigate to="/settings/account" replace />;
  }
  const tab = tabParam as Tab;

  if (!session) return null; // route is gated; belt and braces
  // the handle the player chose (00118); the sign-in's name only while
  // that row is on its way
  const handle = profile?.handle ?? displayHandle(session);
  const identities = session.user.identities ?? [];

  // the roll's fixed target: the feed's LIVE version when it's ahead,
  // the tracked one otherwise (a re-run after "Leave as is" or a
  // mid-patch surprise wipe rolls in place)
  const liveVersion = feed?.current?.version.trim() ?? '';
  const rollTarget = buildNewer(liveVersion, prefs.currentPatch)
    ? liveVersion
    : prefs.currentPatch || liveVersion;

  const deleteAccount = async () => {
    setBusy(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc('delete_account');
    if (rpcError) {
      setError(rpcError.message);
      setBusy(false);
      return;
    }
    await supabase.auth.signOut();
    navigate('/', { replace: true });
  };

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Settings</h1>

      <nav className={styles.tabs}>
        {TABS.map((t) => (
          <NavLink
            key={t}
            to={`/settings/${t}`}
            className={({ isActive }) => (isActive ? styles.tabActive : styles.tab)}
            data-label={TAB_LABEL[t]}
          >
            {TAB_LABEL[t]}
          </NavLink>
        ))}
      </nav>

      {tab === 'preferences' && (
        <section className={styles.card}>
          <h2 className={styles.section}>Preferences</h2>
          <label className={styles.prefRow}>
            <span className={styles.prefText}>
              <span className={styles.prefName}>Meaningful rows by default</span>
              <span className={styles.prefHint}>
                Storage&rsquo;s Materials and Commodities tables open with &ldquo;meaningful rows only&rdquo; already on.
              </span>
            </span>
            <input
              type="checkbox"
              className={styles.switchInput}
              checked={prefs.meaningfulRowsDefault}
              onChange={(e) => setPref('meaningfulRowsDefault', e.target.checked)}
            />
            <span className={styles.switchTrack}>
              <span className={styles.switchKnob} />
            </span>
          </label>
          <div className={styles.prefRow}>
            <span className={styles.prefText}>
              <span className={styles.prefName}>Preferred quantity unit</span>
              <span className={styles.prefHint}>
                What the bulk-add dialog starts in — cSCU matches the
                in-game refinery/inventory readouts.
              </span>
            </span>
            <span className={styles.segment}>
              {(['scu', 'cscu'] as const).map((u) => (
                <button
                  key={u}
                  className={prefs.preferredUnit === u ? styles.segmentActive : styles.segmentBtn}
                  onClick={() => setPref('preferredUnit', u)}
                >
                  {u === 'scu' ? 'SCU' : 'cSCU'}
                </button>
              ))}
            </span>
          </div>
          <div className={styles.prefRow}>
            <span className={styles.prefText}>
              <span className={styles.prefName}>Worth-the-trip premium</span>
              <span className={styles.prefHint}>
                UEX price lights up green in the tier table when it beats
                the kiosk by at least this percentage&hellip;
              </span>
            </span>
            <span className={styles.numWrap}>
              <input
                className={styles.numInput}
                inputMode="numeric"
                value={prefs.uexMinPremiumPct}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n) && n >= 0) setPref('uexMinPremiumPct', n);
                }}
              />
              <span className={styles.numUnit}>%</span>
            </span>
          </div>
          <div className={styles.prefRow}>
            <span className={styles.prefText}>
              <span className={styles.prefName}>Worth-the-trip gain</span>
              <span className={styles.prefHint}>
                &hellip;OR when the absolute extra profit clears this bar
                (big stock at a small premium can still be millions).
                Accepts M/k.
              </span>
            </span>
            <span className={styles.numWrap}>
              <input
                className={styles.numInput}
                inputMode="numeric"
                value={gainText}
                onChange={(e) => {
                  setGainText(e.target.value);
                  const n = parseAuec(e.target.value);
                  if (n !== null) setPref('uexMinGainAuec', n);
                }}
              />
              <span className={styles.numUnit}>aUEC</span>
            </span>
          </div>
          <div className={styles.prefRow}>
            <span className={styles.prefText}>
              <span className={styles.prefName}>Font size</span>
              <span className={styles.prefHint}>
                Everything scales with it — text, spacing, controls.
              </span>
            </span>
            <span className={styles.segment}>
              {(
                [
                  ['compact', '−20%'],
                  ['normal', 'normal'],
                  ['large', '+20%'],
                ] as Array<[FontScale, string]>
              ).map(([scale, label]) => (
                <button
                  key={scale}
                  className={prefs.fontScale === scale ? styles.segmentActive : styles.segmentBtn}
                  onClick={() => setPref('fontScale', scale)}
                >
                  {label}
                </button>
              ))}
            </span>
          </div>
        </section>
      )}

      {tab === 'integrations' && (
        <section className={styles.card}>
          <h2 className={styles.section}>Integrations</h2>
          <p className={styles.prefHint}>
            Connections to external tools you use. Each one explains itself on its
            own page — with pictures.
          </p>
          <div className={styles.integRow}>
            <span className={styles.integName}>SCMDB blueprint sync</span>
            <span className={scmdb?.enabled ? styles.integOn : styles.integOff}>
              {scmdb?.enabled ? 'enabled' : 'disabled'}
            </span>
            <NavLink to="/settings/integrations/scmdb" className={styles.integLink}>
              {scmdb ? 'Manage ›' : 'Set up ›'}
            </NavLink>
          </div>
          <div className={styles.integRow}>
            <span className={styles.integName}>UEX marketplace</span>
            <span className={uex?.status === 'ok' ? styles.integOn : styles.integOff}>
              {uex ? (uex.status === 'ok' ? (uex.uex_username ?? 'connected') : 'paused') : 'not connected'}
            </span>
            <NavLink to="/settings/integrations/uex" className={styles.integLink}>
              {uex ? 'Manage ›' : 'Set up ›'}
            </NavLink>
          </div>
        </section>
      )}

      {tab === 'connections' && <ConnectionsSection />}

      {tab === 'logbook' && <LogbookSection />}

      {tab === 'account' && (
      <>
      <section className={styles.card}>
        <h2 className={styles.section}>Account</h2>
        <div className={styles.row}>
          <span className={styles.label}>Signed in as</span>
          <span className={styles.value}>{handle}</span>
          <span className={styles.meta} title={session.user.id}>
            {session.user.email}
          </span>
        </div>

        {profile && <HandleRow key={profile.handle} current={profile.handle} />}

        <div className={styles.row}>
          <span className={styles.label}>Time zone</span>
          <span className={styles.value}>{timeZone ?? 'not set'}</span>
          <span className={styles.meta}>
            from your browser, saved at sign-in — it decides which day a late-night session counts for in
            the Logbook
          </span>
        </div>

        <div className={styles.row}>
          <span className={styles.label}>Error reporting</span>
          <span className={styles.value}>on</span>
          <span className={styles.meta}>
            crashes and failed requests go to Sentry — release, browser, page path, row ids; never who you are
          </span>
        </div>

        <ExportRow />

        <h3 className={styles.subsection}>Linked logins</h3>
        <ul className={styles.identities}>
          {identities.map((idn) => {
            const data = (idn.identity_data ?? {}) as Record<string, unknown>;
            const custom = (data.custom_claims ?? {}) as Record<string, unknown>;
            const who =
              (typeof custom.global_name === 'string' && custom.global_name) ||
              (typeof data.full_name === 'string' && data.full_name) ||
              (typeof data.name === 'string' && data.name) ||
              (typeof data.email === 'string' && data.email) ||
              '';
            return (
              <li key={idn.identity_id ?? idn.provider} className={styles.identity}>
                <span className={styles.provider}>
                  {PROVIDER_LABEL[idn.provider] ?? idn.provider}
                </span>
                <span className={styles.value}>{who}</span>
                {typeof data.email === 'string' && who !== data.email && (
                  <span className={styles.meta}>{data.email}</span>
                )}
              </li>
            );
          })}
        </ul>
        <p className={styles.hint}>
          Signing in with the other provider under the same e-mail links it
          to this account automatically.
        </p>
      </section>

      <section className={styles.card}>
        <h2 className={styles.section}>Patch day</h2>
        <div className={styles.row}>
          <span className={styles.prefText}>
            <span className={styles.prefName}>
              Tracked version{' '}
              <span className={styles.meta}>{prefs.currentPatch || 'not set'}</span>
            </span>
            <span className={styles.prefHint}>
              The game wiped or moved things and Bosun missed it — or you clicked
              the banner away? Re-run the wizard: pick a home location, tick only
              what actually happened.
            </span>
          </span>
          <button
            className={styles.rollBtn}
            disabled={!rollTarget}
            onClick={() => setRolling(true)}
          >
            Roll the patch…
          </button>
        </div>
        <PatchCycleLine className={styles.cycle} />
      </section>
      {rolling && (
        <PatchRollDialog
          fromPatch={prefs.currentPatch || rollTarget}
          toPatch={rollTarget}
          onClose={() => setRolling(false)}
        />
      )}

      <section className={styles.dangerCard}>
        <h2 className={styles.section}>Danger zone</h2>
        {!confirming ? (
          <div className={styles.row}>
            <span className={styles.dangerText}>
              Delete this account and everything under it — holdings,
              orders, presets, ships, trades, the logbook, lenses, share
              links, connections and your place in any organisation.
              There is no undo; &ldquo;Download my data&rdquo; above
              gives you a copy first.
            </span>
            <button className={styles.dangerBtn} onClick={() => setConfirming(true)}>
              Delete account…
            </button>
          </div>
        ) : (
          <div className={styles.confirmBlock}>
            <p className={styles.dangerText}>
              Type <strong className={styles.mono}>{handle}</strong> to
              confirm permanent deletion.
            </p>
            <div className={styles.row}>
              <input
                className={styles.confirmInput}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={handle}
                autoFocus
              />
              <button
                className={styles.dangerBtn}
                disabled={typed !== handle || busy}
                onClick={() => void deleteAccount()}
              >
                {busy ? 'Deleting…' : 'Delete forever'}
              </button>
              <button
                className={styles.cancelBtn}
                onClick={() => {
                  setConfirming(false);
                  setTyped('');
                  setError(null);
                }}
              >
                Cancel
              </button>
            </div>
            {error && <p className={styles.error}>{error}</p>}
          </div>
        )}
      </section>
      </>
      )}
    </div>
  );
}
