/**
 * The Logbook section's five summaries (feature 059). Each is a chart
 * over a table of the same numbers. Ships and places are ranked by
 * COUNT — time aboard or at a place cannot be measured from what the
 * logbook holds (nothing marks the game closing).
 */
import { useMemo, useState, type ReactNode } from 'react';
import { NavLink } from 'react-router';
import { useGameVersion } from '@/app/gameVersion';
import { BalanceChart } from '@/components/Charts/BalanceChart';
import { PlaytimeChart } from '@/components/Charts/PlaytimeChart';
import { PieChart } from '@/components/Charts/PieChart';
import { Loading } from '@/components/Loading/Loading';
import { Segmented } from '@/components/Segmented/Segmented';
import { useItems, useMaterials } from '@/lib/api/crafting';
import { useBalanceBuckets, useBalanceDaily, usePlaceCounts, usePlaytimeDaily, useRefinedYields, useShipCounts } from '@/lib/api/insights';
import { useSavedTimeZone } from '@/lib/api/timezone';
import { useLogbookState, usePlaceNames } from '@/lib/api/logbook';
import { useTrades } from '@/lib/api/trade';
import { displayMaterialName } from '@/lib/elementCodes';
import {
  BUNDLE_KEY,
  SET_KEY_PREFIX,
  dayMs,
  durationWords,
  earners,
  playSummary,
  refinedTotals,
  shareWords,
  sinceOf,
  MONTH_DAYS,
  topSlices,
  type Slice,
} from '@/lib/insights';
import { LOGBOOK_DAYS, exactBalance, formatBalance, placeName } from '@/lib/logbook';
import { localDay, localStamp } from '@/lib/timezone';
import styles from './LogbookPage.module.scss';

const int = (n: number): string => Math.round(n).toLocaleString('en-US');
const qty = (n: number): string => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const day = (iso: string): string => iso.slice(0, 10);

type Period = 'month' | 'recent' | 'all';
const periodWords = (p: Period) =>
  p === 'all' ? 'yet' : `in the last ${p === 'month' ? MONTH_DAYS : LOGBOOK_DAYS} days`;
const PERIODS = [
  { value: 'month', label: `Last ${MONTH_DAYS} days` },
  { value: 'recent', label: `Last ${LOGBOOK_DAYS} days` },
  { value: 'all', label: 'All time' },
] as const;
// boardings and arrivals are counted from the logbook's own events,
// which the server keeps LOGBOOK_DAYS: there is no "all time" there
type Lookback = 'month' | 'recent';
const LOOKBACKS = [
  { value: 'month', label: `Last ${MONTH_DAYS} days` },
  { value: 'recent', label: `Last ${LOGBOOK_DAYS} days` },
] as const;
const lookbackDays = (s: Lookback) => (s === 'month' ? MONTH_DAYS : LOGBOOK_DAYS);

const SPANS = [
  { value: '7', label: '7 d' },
  { value: '30', label: '30 d' },
  { value: '90', label: '90 d' },
] as const;

/**
 * How long a Wealth candle is at each span, in hours of the player's
 * clock; null = a day (the player's day, 060). Finer on the short
 * spans, where a candle per day leaves the plot nearly empty.
 */
const CANDLE_HOURS: Record<(typeof SPANS)[number]['value'], number | null> = { '7': 1, '30': 6, '90': null };

/** The logbook was never sent anything: say where it starts. */
export function LogbookOff() {
  return (
    <p className={styles.notice}>
      <span className={styles.noticeTitle}>The logbook is not on.</span>
      This fills in from what the desktop app reads from the game&rsquo;s own log, once you agree to it
      there. <NavLink to="/settings/logbook">Settings → Logbook</NavLink> says what is sent;{' '}
      <NavLink to="/capture">the desktop app</NavLink> is where it starts.
    </p>
  );
}

function Card({ title, lead, action, children }: { title: string; lead: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={styles.card}>
      <div className={styles.head}>
        <h2 className={styles.section}>{title}</h2>
        {action}
      </div>
      <p className={styles.lead}>{lead}</p>
      {children}
    </section>
  );
}

/** Today in the player's saved zone, as the charts' UTC-midnight stamp. */
function useToday(): { zone: string | null; today: number } {
  const { data: zone = null } = useSavedTimeZone();
  return { zone, today: dayMs(localDay(zone)) };
}

/** Whose days these are — said once per tab that cuts by day. */
function DayNote({ zone }: { zone: string | null }) {
  return (
    <p className={styles.hint}>
      Days are yours{zone ? ` (${zone})` : ' — UTC until a time zone is saved'}: a session counts, whole, for
      the day it started, so a night that runs past midnight stays one day.{' '}
      <NavLink to="/settings/account">Settings → Account</NavLink> shows the zone.
    </p>
  );
}

// ---- 1. wealth ---------------------------------------------------------

export function WealthTab() {
  const { data: days, isPending, error } = useBalanceDaily();
  const { data: state, isPending: statePending } = useLogbookState();
  const newestFirst = useMemo(() => [...(days ?? [])].reverse(), [days]);
  const [span, setSpan] = useState<(typeof SPANS)[number]['value']>('90');
  const { zone, today } = useToday();
  const hours = CANDLE_HOURS[span];
  // while the finer candles are on their way the plot waits (a daily
  // chart flashing by first reads as a glitch); if they fail, the daily ones stand in
  const { data: buckets, isPending: bucketsPending } = useBalanceBuckets(hours, Number(span));
  const waiting = hours !== null && bucketsPending;
  const fine = hours !== null && buckets ? { hours, buckets, now: localStamp(zone) } : undefined;

  const body = () => {
    if (isPending || statePending) return <p className={styles.hint}>loading…</p>;
    if (error) return <p className={styles.error}>{error.message}</p>;
    if (!days || days.length === 0) {
      if (!state) return <LogbookOff />;
      return (
        <p className={styles.notice}>
          <span className={styles.noticeTitle}>The game&rsquo;s telemetry has not been read yet.</span>
          Your balance comes from the game&rsquo;s local telemetry stream, not from its log. The desktop
          app&rsquo;s Settings shows whether telemetry is on and can set it for you; the game has to be
          restarted afterwards. <NavLink to="/settings/logbook">Settings → Logbook</NavLink> has the rest.
        </p>
      );
    }
    const first = days[0];
    const last = days[days.length - 1];
    const change = last.closing - first.opening;
    const high = Math.max(...days.map((d) => d.high));
    const low = Math.min(...days.map((d) => d.low));
    return (
      <>
        <dl className={styles.tiles}>
          <div className={styles.tile}>
            <dt>Now</dt>
            <dd title={exactBalance(state?.balance ?? last.closing)}>{formatBalance(state?.balance ?? last.closing)}</dd>
          </div>
          <div className={styles.tile}>
            <dt>Since {first.day}</dt>
            <dd className={change > 0 ? styles.up : change < 0 ? styles.down : undefined} title={exactBalance(Math.abs(change))}>
              {change > 0 ? '▲ +' : change < 0 ? '▼ −' : ''}
              {formatBalance(Math.abs(change))}
            </dd>
          </div>
          <div className={styles.tile}>
            <dt>Highest</dt>
            <dd title={exactBalance(high)}>{formatBalance(high)}</dd>
          </div>
          <div className={styles.tile}>
            <dt>Lowest</dt>
            <dd title={exactBalance(low)}>{formatBalance(low)}</dd>
          </div>
        </dl>
        {waiting ? (
          <div className={styles.chartWait}>
            <Loading label="loading candles …" />
          </div>
        ) : (
          <BalanceChart days={days} span={Number(span)} today={today} fine={fine} />
        )}
        {days.some((d) => d.estimated) && (
          <p className={styles.hint}>
            <span className={styles.estDot} aria-hidden="true">
              ●
            </span>
            A dot under a candle marks an estimate. Before the first reading the balance is worked back from
            what your logbook saw move — purchases, commodity trades, aUEC sent and received. Mission
            payouts, fees and fines are not in the log, so it drifts the further back it goes.
          </p>
        )}
        {fine && (
          <p className={styles.hint}>
            On {span} days a candle is {fine.hours === 1 ? 'an hour' : `${fine.hours} hours`} of your clock, and a dashed
            stretch is time the balance did not move. The table stays by day.
          </p>
        )}
        <DayNote zone={zone} />
        {days.length < 3 && (
          <p className={styles.hint}>
            {days.length === 1 ? 'One day' : 'Two days'} of readings so far — a candle is added for every day
            you play.
          </p>
        )}
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Day</th>
              <th className={styles.num}>Opened</th>
              <th className={styles.num}>Low</th>
              <th className={styles.num}>High</th>
              <th className={styles.num}>Closed</th>
              <th className={styles.num}>Change</th>
            </tr>
          </thead>
          <tbody>
            {newestFirst.map((d) => {
              const delta = d.closing - d.opening;
              return (
                <tr key={d.day}>
                  <td>
                    {d.day}
                    {d.estimated && <span className={styles.estWord}>estimated</span>}
                  </td>
                  <td className={styles.num}>{int(d.opening)}</td>
                  <td className={styles.num}>{int(d.low)}</td>
                  <td className={styles.num}>{int(d.high)}</td>
                  <td className={styles.num}>{int(d.closing)}</td>
                  <td className={styles.num}>
                    {delta === 0 ? '—' : `${delta > 0 ? '+' : '−'}${int(Math.abs(delta))}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </>
    );
  };

  return (
    <Card
      title="Wealth monitor"
      action={<Segmented options={SPANS} value={span} onChange={(v) => v && setSpan(v)} ariaLabel="Days shown" />}
      lead={
        <>
          Your aUEC balance over the logbook&rsquo;s {LOGBOOK_DAYS} days: a candle per day you played —
          the body runs from the day&rsquo;s opening to its closing balance, the wick from its low to its high;
          hollow green ended higher, filled red ended lower. A dashed stretch is days you did not play. The 7- and
          30-day views draw finer candles: an hour and six hours. The balance is read from
          the game&rsquo;s telemetry, which old logs do not carry: the days before the first reading are
          estimated from what your logbook saw move, and marked with a dot.
        </>
      }
    >
      {body()}
    </Card>
  );
}

// ---- playtime (060) ----------------------------------------------------

export function PlaytimeTab() {
  const { data: days, isPending, error } = usePlaytimeDaily();
  const { data: state, isPending: statePending } = useLogbookState();
  const [span, setSpan] = useState<(typeof SPANS)[number]['value']>('30');
  const { zone, today } = useToday();
  const newestFirst = useMemo(() => [...(days ?? [])].reverse(), [days]);

  const body = () => {
    if (isPending || statePending) return <p className={styles.hint}>loading…</p>;
    if (error) return <p className={styles.error}>{error.message}</p>;
    if (!days || days.length === 0) {
      if (!state) return <LogbookOff />;
      return (
        <p className={styles.notice}>
          <span className={styles.noticeTitle}>No session recorded yet.</span>
          The desktop app notes when the game is started and closed from version 0.5.3 on. Update it, agree
          to the longer list it asks about, and use &ldquo;Import past sessions&rdquo; in its Settings to
          bring in the sessions of the last {LOGBOOK_DAYS} days.
        </p>
      );
    }
    const summaries = [7, 30, 90].map((s) => playSummary(days, s, today));
    const longest = summaries[2].longest;
    return (
      <>
        <dl className={styles.tiles}>
          {summaries.map((s) => (
            <div key={s.span} className={styles.tile}>
              <dt>Last {s.span} days</dt>
              <dd>{durationWords(s.seconds)}</dd>
            </div>
          ))}
          <div className={styles.tile}>
            <dt>Longest session</dt>
            <dd>{durationWords(longest)}</dd>
          </div>
        </dl>
        <PlaytimeChart days={days} span={Number(span)} today={today} />
        <DayNote zone={zone} />
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Period</th>
              <th className={styles.num}>Played</th>
              <th className={styles.num}>Sessions</th>
              <th className={styles.num}>Days played</th>
              <th className={styles.num}>Per day played</th>
              <th className={styles.num}>Longest session</th>
            </tr>
          </thead>
          <tbody>
            {summaries.map((s) => (
              <tr key={s.span}>
                <td>Last {s.span} days</td>
                <td className={styles.num}>{durationWords(s.seconds)}</td>
                <td className={styles.num}>{s.sessions}</td>
                <td className={styles.num}>
                  {s.daysPlayed} of {s.span}
                </td>
                <td className={styles.num}>{s.daysPlayed ? durationWords(s.seconds / s.daysPlayed) : '—'}</td>
                <td className={styles.num}>{s.longest ? durationWords(s.longest) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Day</th>
              <th className={styles.num}>Played</th>
              <th className={styles.num}>Sessions</th>
              <th className={styles.num}>Longest</th>
            </tr>
          </thead>
          <tbody>
            {newestFirst.map((d) => (
              <tr key={d.day}>
                <td>{d.day}</td>
                <td className={styles.num}>{durationWords(d.seconds)}</td>
                <td className={styles.num}>{d.sessions}</td>
                <td className={styles.num}>{durationWords(d.longest)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
  };

  return (
    <Card
      title="Playtime"
      action={<Segmented options={SPANS} value={span} onChange={(v) => v && setSpan(v)} ariaLabel="Days shown" />}
      lead={
        <>
          How long you were in the universe, a bar per day: from entering it to leaving it, or to the game
          closing. Time at the menu does not count; a game that crashed is counted up to the last thing
          the logbook saw. Sessions recorded by a desktop app older than 0.5.4 count from the game&rsquo;s
          start to its close until you import past sessions again.
        </>
      }
    >
      {body()}
    </Card>
  );
}

// ---- 2 & 3. ships and places --------------------------------------------

interface Ranked extends Slice {
  note?: string;
  lastAt: string;
}

function RankedCard({
  title,
  lead,
  rows,
  isPending,
  error,
  noun,
  countLabel,
  centerLabel,
  noteLabel,
  empty,
  action,
}: {
  title: string;
  lead: ReactNode;
  action?: ReactNode;
  rows: Ranked[] | undefined;
  isPending: boolean;
  error: Error | null;
  noun: string;
  countLabel: string;
  centerLabel: string;
  noteLabel?: string;
  empty: string;
}) {
  const { data: state, isPending: statePending } = useLogbookState();
  const total = (rows ?? []).reduce((sum, r) => sum + r.value, 0);
  return (
    <Card title={title} lead={lead} action={action}>
      {isPending || statePending ? (
        <p className={styles.hint}>loading…</p>
      ) : error ? (
        <p className={styles.error}>{error.message}</p>
      ) : !rows || rows.length === 0 ? (
        state ? (
          <p className={styles.hint}>{empty}</p>
        ) : (
          <LogbookOff />
        )
      ) : (
        <>
          <PieChart slices={topSlices(rows)} format={int} centerLabel={centerLabel} ariaLabel={`${title}: ${countLabel} per ${noun}`} />
          <table className={styles.table}>
            <thead>
              <tr>
                <th>#</th>
                <th>{noun[0].toUpperCase() + noun.slice(1)}</th>
                <th className={styles.num}>{countLabel}</th>
                <th className={styles.num}>Share</th>
                {noteLabel && <th className={styles.num}>{noteLabel}</th>}
                <th className={styles.num}>Last (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.key}>
                  <td className={styles.dim}>{i + 1}</td>
                  <td>{r.label}</td>
                  <td className={styles.num}>{int(r.value)}</td>
                  <td className={`${styles.num} ${styles.dim}`}>{shareWords(r.value, total)}</td>
                  {noteLabel && <td className={`${styles.num} ${styles.dim}`}>{r.note ?? ''}</td>}
                  <td className={`${styles.num} ${styles.dim}`}>{day(r.lastAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Card>
  );
}

export function ShipsTab() {
  const [span, setSpan] = useState<Lookback>('recent');
  const { data, isPending, error } = useShipCounts(span === 'month' ? MONTH_DAYS : null);
  const rows = data?.map((s): Ranked => ({
    key: s.ship,
    label: s.ship,
    value: s.boardings,
    note: s.borrowed > 0 ? int(s.borrowed) : '',
    lastAt: s.last_at,
  }));
  return (
    <RankedCard
      title="Most loved ship"
      lead={
        <>
          Ships by how many times you boarded them in the last {lookbackDays(span)} days. It counts boardings, not
          hours: the logbook cannot tell how long you stayed aboard. A ride in someone else&rsquo;s ship
          counts too.
        </>
      }
      rows={rows}
      isPending={isPending}
      error={error}
      noun="ship"
      countLabel="Boardings"
      centerLabel="boardings"
      noteLabel="Someone else’s"
      empty={`No ship boarded in the last ${lookbackDays(span)} days.`}
      action={<Segmented options={LOOKBACKS} value={span} onChange={(v) => v && setSpan(v)} ariaLabel="Period" />}
    />
  );
}

export function PlacesTab() {
  const [span, setSpan] = useState<Lookback>('recent');
  const { data, isPending, error } = usePlaceCounts(span === 'month' ? MONTH_DAYS : null);
  const { data: names = {} } = usePlaceNames();
  // two codes can share a name ("Unknown place"): rank by name
  const rows = useMemo(() => {
    if (!data) return undefined;
    const by = new Map<string, Ranked>();
    for (const p of data) {
      const label = placeName(p.code, names);
      const row = by.get(label) ?? { key: label, label, value: 0, lastAt: p.last_at };
      row.value += p.arrivals;
      if (p.last_at > row.lastAt) row.lastAt = p.last_at;
      by.set(label, row);
    }
    return [...by.values()].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  }, [data, names]);
  return (
    <RankedCard
      title="Home sweet home"
      lead={
        <>
          Places by how many times you arrived there in the last {lookbackDays(span)} days — stations, cities and
          jump points the game&rsquo;s log names. Arrivals, not hours.
        </>
      }
      rows={rows}
      isPending={isPending}
      error={error}
      noun="place"
      countLabel="Arrivals"
      centerLabel="arrivals"
      empty={`No arrival in the last ${lookbackDays(span)} days.`}
      action={<Segmented options={LOOKBACKS} value={span} onChange={(v) => v && setSpan(v)} ariaLabel="Period" />}
    />
  );
}

// ---- 4. ore ------------------------------------------------------------

export function OreTab() {
  const [period, setPeriod] = useState<Period>('recent');
  const { data: yields, isPending, error } = useRefinedYields();
  const { selected: version } = useGameVersion();
  const { data: materials = [] } = useMaterials(version?.id ?? null);
  const nameOf = useMemo(() => new Map(materials.map((m) => [m.uuid, displayMaterialName(m.name)])), [materials]);
  const rows = useMemo(() => refinedTotals(yields ?? [], sinceOf(period, LOGBOOK_DAYS)), [yields, period]);
  const total = rows.reduce((sum, r) => sum + r.scu, 0);
  const slices = rows.map((r): Slice => ({ key: r.materialUuid, label: nameOf.get(r.materialUuid) ?? '(unknown)', value: r.scu }));

  return (
    <Card
      title="Most mined ore"
      lead={
        <>
          Refined SCU per material, every quality together, from the refinery orders Bosun holds. It is what
          the refineries produced for you: ore sold raw never shows here.
        </>
      }
      action={<Segmented options={PERIODS} value={period} onChange={(v) => v && setPeriod(v)} ariaLabel="Period" />}
    >
      {isPending ? (
        <p className={styles.hint}>loading…</p>
      ) : error ? (
        <p className={styles.error}>{error.message}</p>
      ) : rows.length === 0 ? (
        <p className={styles.hint}>
          No refinery order {periodWords(period)} — orders arrive
          from the desktop app&rsquo;s refinery scan.
        </p>
      ) : (
        <>
          <PieChart slices={topSlices(slices)} format={qty} centerLabel="SCU refined" ariaLabel="Refined SCU per material" />
          <table className={styles.table}>
            <thead>
              <tr>
                <th>#</th>
                <th>Material</th>
                <th className={styles.num}>SCU</th>
                <th className={styles.num}>Share</th>
                <th className={styles.num}>Order lines</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.materialUuid}>
                  <td className={styles.dim}>{i + 1}</td>
                  <td>{nameOf.get(r.materialUuid) ?? '(unknown)'}</td>
                  <td className={styles.num}>{qty(r.scu)}</td>
                  <td className={`${styles.num} ${styles.dim}`}>{shareWords(r.scu, total)}</td>
                  <td className={`${styles.num} ${styles.dim}`}>{r.lines}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Card>
  );
}

// ---- 5. earners --------------------------------------------------------

export function EarnersTab() {
  const [period, setPeriod] = useState<Period>('recent');
  const { data: trades, isPending, error } = useTrades();
  const { selected: version } = useGameVersion();
  const { data: materials = [] } = useMaterials(version?.id ?? null);
  const { data: items = [] } = useItems(version?.id ?? null);
  const nameOf = useMemo(() => {
    const names = new Map<string, string>([[BUNDLE_KEY, 'Bundle prices']]);
    for (const m of materials) names.set(m.uuid, displayMaterialName(m.name));
    for (const i of items) if (!names.has(i.uuid)) names.set(i.uuid, i.name);
    return names;
  }, [materials, items]);
  const rows = useMemo(() => earners(trades ?? [], sinceOf(period, LOGBOOK_DAYS)), [trades, period]);
  const earned = rows.reduce((sum, r) => sum + r.earned, 0);
  // 070: a sold set goes by the name its sale recorded
  const labelOf = (key: string) =>
    key.startsWith(SET_KEY_PREFIX) ? `${key.slice(SET_KEY_PREFIX.length)} (set)` : (nameOf.get(key) ?? '(unknown)');
  const slices = rows.map((r): Slice => ({ key: r.key, label: labelOf(r.key), value: r.earned }));
  const amount = (n: number, unit: 'scu' | 'count', bundle: boolean) =>
    bundle || n === 0 ? '—' : `${qty(n)}${unit === 'scu' ? ' SCU' : ''}`;

  return (
    <Card
      title="Top earners"
      lead={
        <>
          aUEC earned per item from the sales in your trade log, with what buying the same item cost beside
          it. This is revenue, not profit — material you mined has no cost in the trade log.
        </>
      }
      action={<Segmented options={PERIODS} value={period} onChange={(v) => v && setPeriod(v)} ariaLabel="Period" />}
    >
      {isPending ? (
        <p className={styles.hint}>loading…</p>
      ) : error ? (
        <p className={styles.error}>{error.message}</p>
      ) : rows.length === 0 ? (
        <p className={styles.hint}>
          No trade {periodWords(period)} —{' '}
          <NavLink to="/trade/log">the trade log</NavLink> is where they are recorded.
        </p>
      ) : (
        <>
          {earned > 0 ? (
            <PieChart slices={topSlices(slices)} format={formatBalance} centerLabel="aUEC earned" ariaLabel="aUEC earned per item" />
          ) : (
            <p className={styles.hint}>Only purchases in this period — nothing earned to chart.</p>
          )}
          <table className={styles.table}>
            <thead>
              <tr>
                <th>#</th>
                <th>Item</th>
                <th className={styles.num}>Sold</th>
                <th className={styles.num}>Earned</th>
                <th className={styles.num}>Share</th>
                <th className={styles.num}>Bought</th>
                <th className={styles.num}>Spent</th>
                <th className={styles.num}>Net</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const net = r.earned - r.spent;
                return (
                  <tr key={r.key}>
                    <td className={styles.dim}>{i + 1}</td>
                    <td>{labelOf(r.key)}</td>
                    <td className={styles.num}>{amount(r.soldQty, r.unit, r.subject === 'bundle')}</td>
                    <td className={styles.num}>{r.earned ? int(r.earned) : '—'}</td>
                    <td className={`${styles.num} ${styles.dim}`}>{r.earned ? shareWords(r.earned, earned) : ''}</td>
                    <td className={styles.num}>{amount(r.boughtQty, r.unit, r.subject === 'bundle')}</td>
                    <td className={styles.num}>{r.spent ? int(r.spent) : '—'}</td>
                    <td className={styles.num}>{`${net < 0 ? '−' : ''}${int(Math.abs(net))}`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </Card>
  );
}
