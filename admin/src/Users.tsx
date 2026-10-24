import { useEffect, useState } from 'react';
import { api, fmtDate, type UserRow } from './api';

export function Users({ onOpen }: { onOpen: (id: string) => void }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = window.setTimeout(() => {
      api<UserRow[]>(`/api/users?q=${encodeURIComponent(q)}`).then(
        (r) => {
          setRows(r);
          setError('');
        },
        (e: Error) => setError(e.message),
      );
    }, 300);
    return () => window.clearTimeout(t);
  }, [q]);

  return (
    <section>
      <p>
        <input
          type="search"
          placeholder="handle or exact user id…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </p>
      {error && <p className="error">{error}</p>}
      {!rows ? (
        <p className="dim">loading…</p>
      ) : rows.length === 0 ? (
        <p className="dim">no users match</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>handle</th>
              <th>id</th>
              <th>signed up</th>
              <th>last login</th>
              <th>last activity</th>
              <th className="num-col">holdings</th>
              <th className="num-col">lens links</th>
              <th className="num-col">ship shares</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id} className="rowBtn" onClick={() => onOpen(u.id)}>
                <td>{u.handle}</td>
                <td className="mono">{u.id.slice(0, 8)}…</td>
                <td>{fmtDate(u.created_at)}</td>
                <td>{fmtDate(u.last_sign_in_at)}</td>
                <td>{fmtDate(u.last_activity)}</td>
                <td className="num-col">{u.holdings}</td>
                <td className="num-col">{u.lens_shares}</td>
                <td className="num-col">{u.ship_shares}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
