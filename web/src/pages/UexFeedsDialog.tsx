/**
 * UEX listings dialog (045): one row per line the lens exposes and,
 * per line, the UEX listing it feeds — title, what the number counts,
 * wanted → pushed and when, or why UEX refused — or the tie field
 * (paste a listing URL or id, or pick from the player's own live
 * listings). A tie whose listing disagrees with the line (item,
 * quality, unit) asks for a confirm, never refuses: the owner knows
 * their ad. Feeds whose line the lens no longer exposes stay listed
 * (sold out) until the owner stops them.
 *
 * v4: the row reads the SAME wanted list the reconciler pushes (place
 * split, floor), says when a listing is held under its floor, and
 * takes the listing's own minimum.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { usePreferences } from '@/app/settings';
import { useLensFeedWanted } from '@/app/useUexWanted';
import { rowsPayload } from '@/lib/api/lensShare';
import {
  lookupListing,
  ownListings,
  statusText,
  useAddFeed,
  useOwnListings,
  useRemoveFeed,
  useUexAccount,
  useUexFeeds,
  useUpdateFeed,
  type UexFeedRow,
} from '@/lib/api/uex';
import type { LensExposure } from '@/lib/lensExposure';
import { formatQty } from '@/lib/quantity';
import {
  MEASURE_LABEL,
  defaultMeasure,
  feedMismatch,
  feedStock,
  parseListingRef,
  type FeedMeasure,
  type FeedWanted,
  type UexListing,
} from '@/lib/uex';
import base from './WtsDialog.module.scss';
import styles from './UexFeedsDialog.module.scss';

const MEASURES: FeedMeasure[] = ['scu', 'boxes', 'pieces'];

const when = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '';

interface Line {
  key: string;
  subjectUuid: string;
  quality: number | null;
  unit: 'scu' | 'count';
  quantity: number;
  boxes?: { capacity: number; fill: number; count: number }[];
}

const lineKey = (subject: string, quality: number | null, unit: string) => `${subject}:${quality ?? 'x'}:${unit}`;

export function UexFeedsDialog({
  lensId,
  lensName,
  exposure,
  nameOf,
  uexItemIdOf,
  onClose,
  stash = false,
}: {
  lensId: number;
  lensName: string;
  /** 050: a stash lens — its matcher is the UEX STASH lens preference */
  stash?: boolean;
  /** what the SAVED lens exposes now */
  exposure: LensExposure;
  nameOf: (uuid: string) => string;
  /** the UEX item id behind a subject, when the price sync knows it */
  uexItemIdOf: (uuid: string) => number | null;
  onClose: () => void;
}) {
  const { data: account } = useUexAccount();
  const { data: feeds = [] } = useUexFeeds();
  const prefs = usePreferences();
  const addFeed = useAddFeed();
  const removeFeed = useRemoveFeed();
  const updateFeed = useUpdateFeed();
  // each shelf has its own UEX lens: materials, or gear (050)
  const uexPref = stash ? prefs.uexStashLensId : prefs.uexLensId;
  const isUexLens = uexPref === lensId;
  const { data: listings } = useOwnListings(isUexLens ? (account?.uex_username ?? null) : null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const lines = useMemo<Line[]>(() => {
    const rows = rowsPayload(exposure.exposed, exposure.trace).rows;
    return rows
      .map((r) => ({
        key: lineKey(r.subject_uuid, r.quality, r.unit),
        subjectUuid: r.subject_uuid,
        quality: r.quality,
        unit: r.unit,
        quantity: r.quantity,
        boxes: r.boxes,
      }))
      .sort((a, b) => nameOf(a.subjectUuid).localeCompare(nameOf(b.subjectUuid)) || (b.quality ?? -1) - (a.quality ?? -1));
  }, [exposure, nameOf]);

  const lensFeeds = useMemo(() => feeds.filter((f) => f.lens_id === lensId), [feeds, lensId]);
  const { wanted } = useLensFeedWanted(lensId, lensFeeds);
  const wantById = new Map((wanted ?? []).map((w) => [w.feed.id, w]));
  const feedByKey = new Map(lensFeeds.map((f) => [lineKey(f.subject_uuid, f.quality, f.unit), f]));
  const orphans = lensFeeds.filter((f) => !lines.some((l) => l.key === lineKey(f.subject_uuid, f.quality, f.unit)));
  const paused = !account || account.status !== 'ok';
  const err = addFeed.error ?? removeFeed.error ?? updateFeed.error;
  const fedIds = new Set(feeds.map((f) => f.listing_id));
  const unmatched = (listings ?? []).filter((l) => (l.operation ?? 'sell') === 'sell' && !fedIds.has(l.id));

  return (
    <div className={base.overlay} onClick={onClose}>
      <div className={`${base.dialog} ${styles.dialog}`} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <header className={base.head}>
          <h3 className={base.title}>UEX listings · {lensName}</h3>
          <button className={base.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>

        {paused && (
          <p className={styles.paused}>
            {!account ? (
              <>
                No UEX key on file — ties can be made, nothing is pushed until you add it in{' '}
                <Link to="/settings/integrations/uex">Settings → Integrations</Link>.
              </>
            ) : (
              <>
                Feeds are paused: {statusText(account.status)}. Fix it in{' '}
                <Link to="/settings/integrations/uex">Settings → Integrations</Link>.
              </>
            )}
          </p>
        )}

        {!isUexLens && (
          <p className={styles.hint}>
            {uexPref === null
              ? `No UEX ${stash ? 'stash ' : ''}lens is set`
              : `This is not the UEX ${stash ? 'stash ' : ''}lens`}{' '}
            — listings match themselves on the UEX {stash ? 'stash ' : ''}lens, chosen in{' '}
            <Link to="/settings/integrations/uex">Settings → Integrations</Link>. Hand ties work here.
          </p>
        )}

        {lines.length === 0 && orphans.length === 0 && (
          <p className={styles.hint}>the lens exposes nothing yet — save a rule that releases stock first</p>
        )}

        <ul className={styles.rows}>
          {lines.map((l) => {
            const feed = feedByKey.get(l.key) ?? null;
            return (
              <li key={l.key} className={styles.row}>
                <div className={styles.line}>
                  <span className={styles.name}>{nameOf(l.subjectUuid)}</span>
                  <span className={styles.quality}>{l.quality === null ? 'any quality' : `Q${l.quality}`}</span>
                  <span className={styles.qty}>
                    {formatQty(l.quantity)} {l.unit === 'scu' ? 'SCU' : 'pcs'}
                    {l.boxes && l.boxes.length > 0 && (
                      <span className={styles.boxes}> · {l.boxes.reduce((n, b) => n + b.count, 0)} boxes</span>
                    )}
                  </span>
                </div>
                {feed ? (
                  <FeedCell
                    feed={feed}
                    line={l}
                    want={wantById.get(feed.id)}
                    rounding={prefs.uexStockRounding}
                    valueFloor={prefs.uexMinListingAuec}
                    onMeasure={(measure) => updateFeed.mutate({ id: feed.id, patch: { measure } })}
                    onMin={(min_stock) => updateFeed.mutate({ id: feed.id, patch: { min_stock } })}
                    onStop={() => removeFeed.mutate(feed.id)}
                  />
                ) : (
                  <TieCell
                    line={l}
                    username={account?.uex_username ?? null}
                    uexItemId={uexItemIdOf(l.subjectUuid)}
                    stash={stash}
                    busy={addFeed.isPending}
                    onTie={(listing, measure) =>
                      addFeed.mutate({
                        lensId,
                        subjectUuid: l.subjectUuid,
                        quality: l.quality,
                        unit: l.unit,
                        listing,
                        measure,
                      })
                    }
                  />
                )}
              </li>
            );
          })}
          {orphans.map((f) => (
            <li key={`orphan-${f.id}`} className={`${styles.row} ${styles.orphan}`}>
              <div className={styles.line}>
                <span className={styles.name}>{nameOf(f.subject_uuid)}</span>
                <span className={styles.quality}>{f.quality === null ? 'any quality' : `Q${f.quality}`}</span>
                <span className={styles.qty}>no longer exposed</span>
              </div>
              <FeedCell
                feed={f}
                line={null}
                want={wantById.get(f.id)}
                rounding={prefs.uexStockRounding}
                valueFloor={prefs.uexMinListingAuec}
                onMeasure={(measure) => updateFeed.mutate({ id: f.id, patch: { measure } })}
                onMin={(min_stock) => updateFeed.mutate({ id: f.id, patch: { min_stock } })}
                onStop={() => removeFeed.mutate(f.id)}
              />
            </li>
          ))}
        </ul>

        {isUexLens && unmatched.length > 0 && (
          <p className={styles.hint}>
            no line for:{' '}
            {unmatched
              .map((l) => `${l.title}${l.quality !== null ? ` (Q${l.quality})` : ''}`)
              .join(' · ')}
          </p>
        )}

        <footer className={base.foot}>
          <span className={base.note}>
            {err ? (
              <span className={styles.err}>{(err as Error).message}</span>
            ) : (
              'the stock follows the lens while Bosun is open; title, price and description stay yours'
            )}
          </span>
        </footer>
      </div>
    </div>
  );
}

/** the owner's typed minimum → the row's value: an integer ≥ 0, or null (cleared / noise) */
const parseMin = (text: string): number | null => {
  const t = text.trim();
  if (t === '' || !/^\d+$/.test(t)) return null;
  return Number(t);
};

function FeedCell({
  feed,
  line,
  want,
  rounding,
  valueFloor,
  onMeasure,
  onMin,
  onStop,
}: {
  feed: UexFeedRow;
  line: Line | null;
  /** the reconciler's own answer for this feed (place split, floor);
   * undefined while its inputs load — the whole line then */
  want: FeedWanted | undefined;
  rounding: 'cut' | 'round';
  /** the account-wide value floor (aUEC); 0 = none */
  valueFloor: number;
  onMeasure: (m: FeedMeasure) => void;
  onMin: (m: number | null) => void;
  onStop: () => void;
}) {
  const [confirmStop, setConfirmStop] = useState(false);
  const [minText, setMinText] = useState(feed.min_stock === null ? '' : String(feed.min_stock));
  useEffect(() => setMinText(feed.min_stock === null ? '' : String(feed.min_stock)), [feed.min_stock]);
  const commitMin = () => {
    const next = parseMin(minText);
    if (next !== feed.min_stock) onMin(next);
    else setMinText(feed.min_stock === null ? '' : String(feed.min_stock));
  };
  const wantsNow = want
    ? want.wanted
    : line
      ? feedStock({ quantity: line.quantity, unit: line.unit }, line.boxes, feed.measure, rounding)
      : 0;
  const synced = feed.error === null && feed.pushed_stock !== null && feed.pushed_stock === feed.wanted_stock;
  return (
    <div className={styles.feed}>
      <div className={styles.listing}>
        <span className={styles.title} title={`listing #${feed.listing_id}`}>
          {feed.listing_title || `listing #${feed.listing_id}`}
        </span>
        {feed.auto && (
          <span className={styles.auto} title="tied by the UEX lens — untied by itself when the listing goes">
            auto
          </span>
        )}
        <select
          className={styles.measure}
          aria-label="what the number counts"
          value={feed.measure}
          onChange={(e) => onMeasure(e.target.value as FeedMeasure)}
        >
          {MEASURES.map((m) => (
            <option key={m} value={m}>
              {MEASURE_LABEL[m]}
            </option>
          ))}
        </select>
        <label
          className={styles.minLabel}
          title="this listing's own minimum, in what the number counts — under it the listing is held at sold out; empty = the account-wide value floor from Settings applies"
        >
          min
          <input
            className={styles.minInput}
            inputMode="numeric"
            aria-label="minimum stock"
            placeholder="–"
            value={minText}
            onChange={(e) => setMinText(e.target.value)}
            onBlur={commitMin}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitMin();
            }}
          />
          {MEASURE_LABEL[feed.measure]}
        </label>
        {feed.listing_expires && <span className={styles.meta}>expires {when(feed.listing_expires)}</span>}
      </div>
      {feed.location_note && (
        <span className={styles.meta} title={feed.listing_location ?? ''}>
          {feed.location_note}
        </span>
      )}
      <div className={styles.state}>
        {wantsNow === null ? (
          <span className={styles.err}>no box data behind this line — scan the shelf, or count SCU</span>
        ) : feed.error ? (
          <span className={styles.err}>
            UEX refused {feed.wanted_stock}: {statusText(feed.error)} · {when(feed.pushed_at)}
          </span>
        ) : synced ? (
          <span className={styles.okState}>
            {feed.pushed_stock === 0 ? 'sold out' : `${feed.pushed_stock} ${MEASURE_LABEL[feed.measure]}`} on UEX ·{' '}
            {when(feed.pushed_at)}
          </span>
        ) : (
          <span className={styles.pending}>
            wants {wantsNow} {MEASURE_LABEL[feed.measure]}
            {feed.pushed_stock !== null && ` · UEX has ${feed.pushed_stock}`}
          </span>
        )}
        {want?.held && (
          <span className={styles.held} title={`the stock would advertise ${want.raw} ${MEASURE_LABEL[feed.measure]}`}>
            held — {want.held}
          </span>
        )}
        {!want?.held && valueFloor > 0 && feed.min_stock === null && feed.listing_price === null && (
          <span className={styles.held} title="the price is read from the listing on the UEX lens; a hand tie takes it when made">
            no price on file — the value floor cannot judge this listing yet
          </span>
        )}
        {!confirmStop ? (
          <button className={styles.stop} onClick={() => setConfirmStop(true)}>
            stop feeding
          </button>
        ) : (
          <span className={styles.confirm}>
            <button className={styles.stopYes} onClick={onStop}>
              stop
            </button>
            <button className={styles.stop} onClick={() => setConfirmStop(false)}>
              keep
            </button>
          </span>
        )}
      </div>
    </div>
  );
}

function TieCell({
  line,
  username,
  uexItemId,
  stash,
  busy,
  onTie,
}: {
  line: Line;
  stash: boolean;
  username: string | null;
  uexItemId: number | null;
  busy: boolean;
  onTie: (listing: UexListing, measure: FeedMeasure) => void;
}) {
  const [text, setText] = useState('');
  const [looking, setLooking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [candidate, setCandidate] = useState<{ listing: UexListing; mismatch: string[] } | null>(null);
  const [own, setOwn] = useState<UexListing[] | null>(null);

  const consider = (listing: UexListing) => {
    const mismatch = feedMismatch({ quality: line.quality, unit: line.unit, uexItemId }, listing);
    if (mismatch.length === 0) onTie(listing, defaultMeasure(listing.unit, line.unit));
    else setCandidate({ listing, mismatch });
  };

  const look = async () => {
    const ref = parseListingRef(text);
    if (!ref) {
      setProblem('paste the listing’s URL or its id');
      return;
    }
    setLooking(true);
    setProblem(null);
    try {
      const listing = await lookupListing(ref);
      if (!listing) setProblem('UEX has no such listing');
      else consider(listing);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setLooking(false);
    }
  };

  const loadOwn = async () => {
    if (!username) return;
    setLooking(true);
    setProblem(null);
    try {
      setOwn(await ownListings(username));
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setLooking(false);
    }
  };

  if (candidate) {
    return (
      <div className={styles.feed}>
        <div className={styles.listing}>
          <span className={styles.title}>{candidate.listing.title}</span>
        </div>
        <ul className={styles.mismatch}>
          {candidate.mismatch.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
        {/* 050: no sets yet (051) — a set's ad rides one of its pieces */}
        {stash && candidate.mismatch.some((m) => m.includes('different item')) && (
          <p className={styles.hint}>
            Fine for a set listing: tied here, it follows this piece&apos;s count.
          </p>
        )}
        <div className={styles.state}>
          <button
            className={styles.tieBtn}
            disabled={busy}
            onClick={() => onTie(candidate.listing, defaultMeasure(candidate.listing.unit, line.unit))}
          >
            tie anyway
          </button>
          <button className={styles.stop} onClick={() => setCandidate(null)}>
            cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.feed}>
      <div className={styles.tie}>
        <input
          className={styles.tieInput}
          placeholder="listing URL or id"
          aria-label="listing URL or id"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setProblem(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void look();
          }}
        />
        <button className={styles.tieBtn} disabled={busy || looking || text.trim() === ''} onClick={() => void look()}>
          {looking ? '…' : 'feed'}
        </button>
        {username && own === null && (
          <button className={styles.stop} disabled={looking} onClick={() => void loadOwn()}>
            my listings…
          </button>
        )}
      </div>
      {own !== null && (
        <select
          className={styles.own}
          aria-label="your live listings"
          defaultValue=""
          onChange={(e) => {
            const l = own.find((x) => String(x.id) === e.target.value);
            if (l) consider(l);
          }}
        >
          <option value="" disabled>
            {own.length === 0 ? 'no live listings on UEX' : 'pick a listing…'}
          </option>
          {own.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
              {l.quality !== null ? ` · Q${l.quality}` : ''} · {l.in_stock} {l.unit ?? ''} · #{l.id}
            </option>
          ))}
        </select>
      )}
      {problem && <span className={styles.err}>{problem}</span>}
    </div>
  );
}
