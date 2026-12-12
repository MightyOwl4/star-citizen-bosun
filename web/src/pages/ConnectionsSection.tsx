/**
 * Settings → Connections (feature 055): let an AI chat read your
 * Bosun ledger through the MCP server. A connection is one named,
 * revocable read grant; its token is shown once.
 */
import { useState } from 'react';
import { NavLink } from 'react-router';
import {
  CONNECTION_CAP,
  MCP_URL,
  useConnections,
  useCreateConnection,
  useRevokeConnection,
} from '@/lib/api/connections';
import styles from './ConnectionsSection.module.scss';

const day = (iso: string | null): string => (iso ? iso.slice(0, 10) : 'never');

export function ConnectionsSection() {
  const { data: connections = [], isLoading } = useConnections();
  const create = useCreateConnection();
  const revoke = useRevokeConnection();
  const [name, setName] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState<number | null>(null);

  const full = connections.length >= CONNECTION_CAP;
  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      setToken(await create.mutateAsync(trimmed));
      setCopied(false);
      setName('');
    } catch {
      // surfaced below through create.error
    }
  };
  const copy = async () => {
    if (!token) return;
    await navigator.clipboard.writeText(token);
    setCopied(true);
  };

  return (
    <section className={styles.card}>
      <h2 className={styles.title}>Connections</h2>
      <p className={styles.lead}>
        Let an AI chat — Claude, or anything else that speaks MCP — answer from{' '}
        <em>your</em> Bosun: &ldquo;what can I craft from my Iron 970&rdquo;, &ldquo;what am I
        short of for the wishlist&rdquo;. See <NavLink to="/mcp">Ask your AI</NavLink> for what
        the server does without an account.
      </p>

      <ul className={styles.terms}>
        <li>
          <strong>What it can read:</strong> your Materials and Stash, wishlist, craft presets,
          which blueprints you marked as owned, fleet and loadouts, locker, and your craft,
          refinery, trade and transit history.
        </li>
        <li>
          <strong>What it cannot do:</strong> change anything. A connection is read-only by
          construction — it is not your sign-in and cannot be used as one.
        </li>
        <li>
          <strong>Where it goes:</strong> whatever the chat reads is sent to the AI provider you
          connect, under their terms. Bosun sends nothing unless your chat asks.
        </li>
        <li>
          <strong>Never included:</strong> your e-mail, sign-in identities, UEX key, share links,
          organisations, or the names of players you traded with.
        </li>
        <li>
          <strong>Cutting it off:</strong> revoke the connection below; it stops working at once.
        </li>
      </ul>

      <div className={styles.list}>
        {isLoading && <p className={styles.empty}>…</p>}
        {!isLoading && connections.length === 0 && <p className={styles.empty}>No connections yet.</p>}
        {connections.map((c) => (
          <div key={c.id} className={styles.row}>
            <span className={styles.name}>{c.name}</span>
            <span className={styles.meta}>made {day(c.created_at)}</span>
            <span className={styles.meta}>last used {day(c.last_used_at)}</span>
            {confirming === c.id ? (
              <span className={styles.confirm}>
                <button
                  type="button"
                  className={styles.dangerBtn}
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate(c.id, { onSettled: () => setConfirming(null) })}
                >
                  Revoke
                </button>
                <button type="button" className={styles.ghostBtn} onClick={() => setConfirming(null)}>
                  Keep
                </button>
              </span>
            ) : (
              <button type="button" className={styles.ghostBtn} onClick={() => setConfirming(c.id)}>
                Revoke…
              </button>
            )}
          </div>
        ))}
      </div>
      {revoke.error && <p className={styles.error}>{revoke.error.message}</p>}

      <form
        className={styles.newRow}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input
          className={styles.input}
          value={name}
          maxLength={60}
          placeholder="Name it — e.g. Claude on my laptop"
          aria-label="Connection name"
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" className={styles.primaryBtn} disabled={!name.trim() || full || create.isPending}>
          New connection
        </button>
      </form>
      {full && <p className={styles.hint}>Ten connections is the limit — revoke one to make another.</p>}
      {create.error && <p className={styles.error}>{create.error.message}</p>}

      {token && (
        <div className={styles.tokenBox} role="status">
          <p className={styles.tokenLead}>
            <strong>Copy this token now.</strong> Bosun keeps only a fingerprint of it and cannot
            show it again — if you lose it, revoke the connection and make a new one.
          </p>
          <div className={styles.tokenRow}>
            <code className={styles.token}>{token}</code>
            <button type="button" className={styles.primaryBtn} onClick={() => void copy()}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          <h3 className={styles.how}>Claude Code</h3>
          <pre className={styles.code}>
            <code>{`claude mcp add --transport http bosun ${MCP_URL} --header "Authorization: Bearer ${token}"`}</code>
          </pre>

          <h3 className={styles.how}>Claude (web and desktop app)</h3>
          <p className={styles.hint}>
            Settings → Plugins → Connectors → Find and add more plugins → Add custom connector.
            Server URL: <code>{MCP_URL}</code>. Sign-in method: <strong>API key</strong> — paste the
            token alone into the API key field and leave "Send as" on{' '}
            <strong>Authorization: Bearer</strong>. If Bosun is already added without a key, remove
            that connector and add it again this way.
          </p>

          <h3 className={styles.how}>Cursor and other clients</h3>
          <p className={styles.hint}>
            Anywhere a remote MCP server takes custom headers: the same URL and the same{' '}
            <code>Authorization: Bearer …</code> header.
          </p>

          <button type="button" className={styles.ghostBtn} onClick={() => setToken(null)}>
            I have copied it
          </button>
        </div>
      )}
    </section>
  );
}
