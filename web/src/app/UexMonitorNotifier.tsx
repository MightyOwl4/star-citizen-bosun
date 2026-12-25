/**
 * The UEX monitor's voice on the website (072): a count on the Trade
 * menu entry and tab, one notice line under the header, and — when the
 * player switched it on in this browser — one browser notification.
 * All of it reads the player's own hits; the tab marks them seen and
 * everything here goes quiet.
 *
 * One notice for any number of hits: a check that found a dozen
 * listings says so once.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useUexHits, useUexWatches } from '@/lib/api/uexWatches';
import { foldHits, timeLeft, watchSummary, type WatchHit } from '@/lib/uexWatch';
import { raiseBrowserNotice } from '@/lib/uexMonitorNotify';
import badge from './OrgNoticeBadge.module.scss';
import styles from './UexMonitorNotifier.module.scss';

const MONITOR = '/trade/monitor';

function useUnseenHits(): { unseen: WatchHit[]; nameOf: (watchId: number) => string } {
  const { data: watches = [] } = useUexWatches();
  const now = Date.now();
  const running = watches.some((w) => timeLeft(w.expires_at, now).active);
  // a player without a watch has no hits to ask for
  const { data: hits = [] } = useUexHits(running, watches.length > 0);
  const unseen = useMemo(() => hits.filter((h) => h.seen_at === null), [hits]);
  const nameOf = (id: number) => {
    const w = watches.find((x) => x.id === id);
    // the good's name needs the catalog, which this corner does not load: a named watch says its name
    return w ? (w.name ?? watchSummary(w, null)) : 'a watch';
  };
  return { unseen, nameOf };
}

/** the number of hits not yet looked at, beside "Trade" and on the tab */
export function UexMonitorBadge() {
  const { unseen } = useUnseenHits();
  if (unseen.length === 0) return null;
  return (
    <span className={badge.badge} title={`${unseen.length} new on your UEX watches`}>
      {unseen.length}
    </span>
  );
}

export function UexMonitorNotifier() {
  const { unseen, nameOf } = useUnseenHits();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const onTab = pathname === MONITOR;
  const notice = foldHits(unseen, nameOf);

  // the browser notification: once per hit, and only for what arrives
  // while the page is open — what was waiting at load is the line's job
  const announced = useRef<Set<number> | null>(null);
  useEffect(() => {
    if (announced.current === null) {
      announced.current = new Set(unseen.map((h) => h.id));
      return;
    }
    const arrived = unseen.filter((h) => !announced.current!.has(h.id));
    if (arrived.length === 0) return;
    for (const h of arrived) announced.current.add(h.id);
    const n = foldHits(arrived, nameOf);
    if (n) raiseBrowserNotice(n.title, n.body, () => void navigate(MONITOR));
    // unseen drives this; nameOf and navigate ride along
  }, [unseen]);

  // on the tab itself the list says it, and marks it seen
  if (!notice || onTab) return null;
  return (
    <div className={styles.banner} role="status">
      <span className={styles.icon} aria-hidden="true">
        ◉
      </span>
      <span className={styles.text}>
        {notice.title}: <span className={styles.mono}>{notice.body}</span>
      </span>
      <Link className={styles.link} to={MONITOR}>
        Show →
      </Link>
    </div>
  );
}
