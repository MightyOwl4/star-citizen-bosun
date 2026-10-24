import { useEffect, useState } from 'react';
import { api, type Overview as OverviewData } from './api';

export function Overview() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    void api<OverviewData>('/api/overview').then(setData, (e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="dim">loading…</p>;

  const t = data.totals;
  const tiles: Array<[string, number]> = [
    ['users', t.users],
    ['holdings rows', t.holdings],
    ['lenses', t.lenses],
    ['lens share links', t.lens_shares],
    ['· live', t.lens_shares_live],
    ['· one-off', t.lens_shares_one_off],
    ['· burned', t.lens_shares_burned],
    ['ship shares', t.ship_shares],
    ['· revoked', t.ship_shares_revoked],
  ];

  return (
    <section>
      <div className="tiles">
        {tiles.map(([label, num]) => (
          <div key={label} className="tile">
            <div className="num">{num}</div>
            <div className="label">{label}</div>
          </div>
        ))}
      </div>

      <div className="cols">
        <div>
          <h3>Signups — last 30 days</h3>
          {data.signups.length === 0 ? (
            <p className="dim">none</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>day</th>
                  <th className="num-col">new users</th>
                </tr>
              </thead>
              <tbody>
                {data.signups.map((s) => (
                  <tr key={s.day}>
                    <td>{s.day.slice(0, 10)}</td>
                    <td className="num-col">{s.n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div>
          <h3>Holdings activity — last 14 days</h3>
          {data.activity.length === 0 ? (
            <p className="dim">none</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>day</th>
                  <th className="num-col">changes</th>
                  <th className="num-col">active users</th>
                </tr>
              </thead>
              <tbody>
                {data.activity.map((a) => (
                  <tr key={a.day}>
                    <td>{a.day.slice(0, 10)}</td>
                    <td className="num-col">{a.changes}</td>
                    <td className="num-col">{a.users}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
}
