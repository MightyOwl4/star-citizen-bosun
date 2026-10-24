import { useEffect, useState } from 'react';
import { api, type Meta } from './api';
import { Overview } from './Overview';
import { UserPage } from './UserDetail';
import { Users } from './Users';

type View = { tab: 'overview' } | { tab: 'users' } | { tab: 'user'; id: string };

export function App() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [view, setView] = useState<View>({ tab: 'overview' });

  useEffect(() => {
    void api<Meta>('/api/meta').then(setMeta, () => setMeta(null));
  }, []);

  return (
    <div className="app">
      <div className="banner">
        <strong>Bosun admin</strong>
        <span className="db">
          {meta ? `${meta.host} / ${meta.db}${meta.hasAuth ? '' : ' (no auth.users)'}` : 'connecting…'}
        </span>
        <span className="db">local tool — every action here hits the database directly</span>
      </div>

      <nav className="tabs">
        <button
          className={`tab${view.tab === 'overview' ? ' on' : ''}`}
          onClick={() => setView({ tab: 'overview' })}
        >
          Overview
        </button>
        <button
          className={`tab${view.tab !== 'overview' ? ' on' : ''}`}
          onClick={() => setView({ tab: 'users' })}
        >
          Users
        </button>
      </nav>

      {view.tab === 'overview' && <Overview />}
      {view.tab === 'users' && <Users onOpen={(id) => setView({ tab: 'user', id })} />}
      {view.tab === 'user' && (
        <UserPage id={view.id} onBack={() => setView({ tab: 'users' })} />
      )}
    </div>
  );
}

/** two-step destructive button: first click arms it, second fires */
export function ConfirmBtn({
  label,
  armedLabel,
  onFire,
}: {
  label: string;
  armedLabel: string;
  onFire: () => void;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);
  return (
    <button
      className={`act danger${armed ? ' armed' : ''}`}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onFire();
        } else {
          setArmed(true);
        }
      }}
    >
      {armed ? armedLabel : label}
    </button>
  );
}
