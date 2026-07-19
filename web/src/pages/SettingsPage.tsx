/**
 * Settings — Account section (feature 006 follow-up): the signed-in
 * identity, linked provider logins, and self-service account deletion
 * (RPC delete_account, confirmed by typing the handle).
 */
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { supabase } from '@/lib/supabase/client';
import { displayHandle, useAuth } from '@/lib/auth';
import styles from './SettingsPage.module.scss';

const PROVIDER_LABEL: Record<string, string> = {
  discord: 'Discord',
  google: 'Google',
  email: 'E-mail',
};

export function SettingsPage() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!session) return null; // route is gated; belt and braces
  const handle = displayHandle(session);
  const identities = session.user.identities ?? [];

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

      <section className={styles.card}>
        <h2 className={styles.section}>Account</h2>
        <div className={styles.row}>
          <span className={styles.label}>Signed in as</span>
          <span className={styles.value}>{handle}</span>
          <span className={styles.meta} title={session.user.id}>
            {session.user.email}
          </span>
        </div>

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

      <section className={styles.dangerCard}>
        <h2 className={styles.section}>Danger zone</h2>
        {!confirming ? (
          <div className={styles.row}>
            <span className={styles.dangerText}>
              Delete this account and everything under it — holdings,
              refinery orders, presets. There is no undo.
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
    </div>
  );
}
