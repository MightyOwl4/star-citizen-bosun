import { useCallback, useEffect, useState } from 'react';
import { api, fmtDate, seg, type UserDetail } from './api';
import { ConfirmBtn } from './App';

const SITE = 'https://sc-bosun.space';

export function UserPage({ id, onBack }: { id: string; onBack: () => void }) {
  const [data, setData] = useState<UserDetail | null>(null);
  const [error, setError] = useState('');
  const [confirmHandle, setConfirmHandle] = useState('');
  const [gone, setGone] = useState(false);

  const reload = useCallback(() => {
    api<UserDetail>(`/api/users/${seg(id)}`).then(
      (d) => {
        setData(d);
        setError('');
      },
      (e: Error) => setError(e.message),
    );
  }, [id]);
  useEffect(() => reload(), [reload]);

  const act = (p: Promise<unknown>) =>
    p.then(reload, (e: Error) => setError(e.message));

  if (gone) {
    return (
      <section>
        <button className="back" onClick={onBack}>
          ← users
        </button>
        <p>Account deleted.</p>
      </section>
    );
  }
  if (error && !data) return <p className="error">{error}</p>;
  if (!data) return <p className="dim">loading…</p>;

  const { user, counts, lensShares, shipShares } = data;
  const countTiles: Array<[string, number]> = [
    ['holdings', counts.holdings],
    ['lenses', counts.lenses],
    ['wishlist', counts.wishlist],
    ['trades', counts.trades],
    ['refinery orders', counts.refinery_orders],
    ['transits', counts.transits],
    ['ships', counts.ships],
    ['locker kits', counts.locker_kits],
    ['crafts', counts.crafts],
    ['changes, 14d', counts.changes_14d],
  ];

  return (
    <section>
      <button className="back" onClick={onBack}>
        ← users
      </button>
      <div className="userHead">
        <h2>{user.handle}</h2>
        <span className="mono">{user.id}</span>
      </div>
      <p className="dim">
        signed up {fmtDate(user.created_at)} · last login {fmtDate(user.last_sign_in_at)} · last
        activity {fmtDate(counts.last_activity)}
      </p>
      {error && <p className="error">{error}</p>}

      <div className="tiles">
        {countTiles.map(([label, num]) => (
          <div key={label} className="tile">
            <div className="num">{num}</div>
            <div className="label">{label}</div>
          </div>
        ))}
      </div>

      <h3>Lens share links</h3>
      {lensShares.length === 0 ? (
        <p className="dim">none</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>name</th>
              <th>lens</th>
              <th>mode</th>
              <th>link</th>
              <th>note to visitors</th>
              <th>created</th>
              <th>snapshot</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lensShares.map((s) => (
              <tr key={s.id}>
                <td>
                  {s.name}
                  {s.discord_name && <div className="dim">@{s.discord_name}</div>}
                </td>
                <td className="dim">{s.lens_name ?? '—'}</td>
                <td>
                  <span className={`badge${s.live ? ' live' : ''}`}>
                    {s.live ? 'live' : 'snapshot'}
                  </span>
                  {s.one_off && <span className="badge oneoff">1×</span>}
                  {s.consumed_at && <span className="badge dead">burned</span>}
                </td>
                <td>
                  <a href={`${SITE}/l/${seg(s.slug)}`} target="_blank" rel="noreferrer" className="mono">
                    /l/{s.slug}
                  </a>
                </td>
                <td>{s.description ? <div className="note">{s.description}</div> : '—'}</td>
                <td>{fmtDate(s.created_at)}</td>
                <td>{fmtDate(s.snapshot_at)}</td>
                <td>
                  <ConfirmBtn
                    label="kill"
                    armedLabel="really delete?"
                    onFire={() =>
                      void act(api(`/api/lens-shares/${seg(s.slug)}`, { method: 'DELETE' }))
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3>Ship shares</h3>
      {shipShares.length === 0 ? (
        <p className="dim">none</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>ship</th>
              <th>link</th>
              <th>created</th>
              <th>snapshot</th>
              <th>status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shipShares.map((s) => (
              <tr key={s.slug}>
                <td>{s.ship_name ?? '—'}</td>
                <td>
                  <a href={`${SITE}/s/${seg(s.slug)}`} target="_blank" rel="noreferrer" className="mono">
                    /s/{s.slug}
                  </a>
                </td>
                <td>{fmtDate(s.created_at)}</td>
                <td>{fmtDate(s.snapshot_at)}</td>
                <td>
                  {s.revoked_at ? (
                    <span className="badge dead">revoked</span>
                  ) : (
                    <span className="badge live">active</span>
                  )}
                </td>
                <td>
                  {!s.revoked_at && (
                    <ConfirmBtn
                      label="revoke"
                      armedLabel="really revoke?"
                      onFire={() =>
                        void act(api(`/api/ship-shares/${seg(s.slug)}/revoke`, { method: 'POST' }))
                      }
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="dangerZone">
        <ConfirmBtn
          label="kill all shares"
          armedLabel="really kill every share?"
          onFire={() => void act(api(`/api/users/${seg(id)}/shares`, { method: 'DELETE' }))}
        />
        <span className="hint">deletes every lens link, revokes every ship share</span>
        <span style={{ flex: 1 }} />
        <input
          type="text"
          placeholder={`type "${user.handle}" to arm account deletion`}
          value={confirmHandle}
          onChange={(e) => setConfirmHandle(e.target.value)}
        />
        {confirmHandle === user.handle && (
          <ConfirmBtn
            label="delete account"
            armedLabel="really delete the account?"
            onFire={() =>
              void api(`/api/users/${seg(id)}?confirm=${encodeURIComponent(confirmHandle)}`, {
                method: 'DELETE',
              }).then(
                () => setGone(true),
                (e: Error) => setError(e.message),
              )
            }
          />
        )}
      </div>
    </section>
  );
}
