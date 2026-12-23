/**
 * Trade log (feature 008): the ledger — every deal with its facility,
 * peer, goods, and totals. Deleting offers a choice: record only, or
 * record + stock rollback (refused when the stock has since moved —
 * the inverse is exact or not at all).
 */
import { Fragment, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { BoxesStrip } from '@/components/EditHoldingsDialog/BoxGlyphs';
import { Segmented } from '@/components/Segmented/Segmented';
import { formatAuec } from '@/lib/auec';
import { useDeleteTrade, useTrades, type Trade } from '@/lib/api/trade';
import { donatedTotals, filterTradeLog, isBundleLine, peerAliases, tradeBalances, tradePatch } from '@/lib/trade';
import { formatQty } from '@/lib/quantity';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter } from '@/lib/fuzzy';
import type { ItemRow, LocationRow, MaterialRow } from '@/types/crafting';
import type { TradeLineRow } from '@/types/trade';
import { PendingActions } from '@/components/PendingActions/PendingActions';
import styles from './TradeLogView.module.scss';

const FACILITY_LABEL = { commodity: 'commodity kiosk', uex: 'UEX', discord: 'Discord', direct: 'hand to hand' } as const;
const FACILITIES = ['commodity', 'uex', 'discord'] as const;

export function TradeLogView({
  materialsByUuid,
  itemsByUuid,
  locationsByUuid,
}: {
  materialsByUuid: Map<string, MaterialRow>;
  itemsByUuid: Map<string, ItemRow>;
  locationsByUuid: Map<string, LocationRow>;
}) {
  const { data: trades = [], isPending } = useTrades();
  // screenshot mode: real handles swap for stable "Trader N" aliases
  const [anonymize, setAnonymize] = useState(false);
  const aliases = useMemo(() => peerAliases(trades), [trades]);
  const peerShown = (handle: string) =>
    anonymize ? (aliases.get(handle) ?? 'Trader ?') : handle;
  const del = useDeleteTrade();
  const [deleteFor, setDeleteFor] = useState<number | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const runDelete = (t: Trade, rollback: boolean) => {
    setDeleteError(null);
    del.mutate(
      { trade: t, rollback },
      { onError: (e) => setDeleteError((e as Error).message) },
    );
    setDeleteFor(null);
  };

  const lineName = (l: TradeLineRow): string =>
    l.material_uuid
      ? displayMaterialName(materialsByUuid.get(l.material_uuid)?.name ?? '(unknown)')
      : (itemsByUuid.get(l.item_uuid ?? '')?.name ?? '(unknown)');

  // ---- search form, URL-backed (?from=&to=&ch=&dir=&loc=&res=uuid,uuid): the
  // balance recomputes over the filtered slice — refresh/share safe
  const [searchParams, setSearchParams] = useSearchParams();
  const from = searchParams.get('from');
  const to = searchParams.get('to');
  const chParam = searchParams.get('ch');
  const facility = (FACILITIES as readonly string[]).includes(chParam ?? '')
    ? (chParam as (typeof FACILITIES)[number])
    : null;
  const dirParam = searchParams.get('dir');
  const direction = dirParam === 'buy' || dirParam === 'sell' || dirParam === 'donate' ? dirParam : null;
  const subjects = (searchParams.get('res') ?? '').split(',').filter(Boolean);
  const loc = searchParams.get('loc');
  const peer = searchParams.get('peer');
  const setParam = (key: string, value: string | null) => {
    const p = new URLSearchParams(searchParams);
    if (value) p.set(key, value);
    else p.delete(key);
    setSearchParams(p, { replace: true });
  };
  const anyFilter =
    from !== null ||
    to !== null ||
    facility !== null ||
    subjects.length > 0 ||
    loc !== null ||
    peer !== null;

  const [resQuery, setResQuery] = useState('');
  // offer only subjects that actually appear in the ledger
  const ledgerSubjects = useMemo(() => {
    const seen = new Map<string, string>();
    for (const t of trades) {
      for (const l of t.lines) {
        const uuid = l.material_uuid ?? l.item_uuid; // a bundle line has none (047)
        if (uuid && !seen.has(uuid)) seen.set(uuid, lineName(l));
      }
    }
    return [...seen.entries()].map(([uuid, name]) => ({ uuid, name }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trades, materialsByUuid, itemsByUuid]);
  const subjectName = (uuid: string) =>
    ledgerSubjects.find((s) => s.uuid === uuid)?.name ?? '(unknown)';
  const resHits = resQuery
    ? fuzzyFilter(
        resQuery,
        ledgerSubjects.filter((s) => !subjects.includes(s.uuid)),
        (s) => s.name,
        6,
      )
    : [];

  // only locations that actually appear in the ledger are offered
  const ledgerLocations = useMemo(() => {
    const seen = new Map<string, string>();
    for (const t of trades) {
      if (t.location_uuid && !seen.has(t.location_uuid)) {
        seen.set(t.location_uuid, locationsByUuid.get(t.location_uuid)?.name ?? '(unknown)');
      }
    }
    return [...seen.entries()]
      .map(([uuid, name]) => ({ uuid, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [trades, locationsByUuid]);

  const filtered = useMemo(
    () => filterTradeLog(trades, { from, to, facility, direction, subjects, location: loc, peer }),
    [trades, from, to, facility, direction, subjects, loc, peer],
  );
  const total = (t: Trade) => t.lines.reduce((acc, l) => acc + Number(l.amount ?? 0), 0);
  const balances = useMemo(() => tradeBalances(filtered), [filtered]);
  // 068: what was given away is its own line, never inside the balance
  const donated = useMemo(() => donatedTotals(filtered), [filtered]);
  // patch demarcation: separators render at every patch boundary in
  // the time-ordered flow, each carrying that patch's subtotal over
  // the filtered slice — but only when the log spans several patches
  const patchTotals = useMemo(
    () => new Map(balances.perPatch.map((p) => [p.patch, p.balance])),
    [balances],
  );
  const multiPatch = balances.perPatch.length > 1;
  const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${formatAuec(Math.abs(n))}`;

  return (
    <>
      <div className={styles.filters}>
      <span className={styles.filterLabel}>filter</span>
      <div className={styles.filterBar}>
        <select
          className={styles.channelSelect}
          value={facility ?? ''}
          onChange={(e) => setParam('ch', e.target.value || null)}
        >
          <option value="">all channels</option>
          {FACILITIES.map((f) => (
            <option key={f} value={f}>
              {FACILITY_LABEL[f]}
            </option>
          ))}
        </select>
        <Segmented
          options={[
            { value: 'buy', label: 'bought' },
            { value: 'sell', label: 'sold' },
            { value: 'donate', label: 'donated' },
          ]}
          value={direction}
          onChange={(d) => setParam('dir', d)}
          allowEmpty
          ariaLabel="direction"
        />
        <select
          className={styles.channelSelect}
          value={loc ?? ''}
          onChange={(e) => setParam('loc', e.target.value || null)}
        >
          <option value="">all locations</option>
          {ledgerLocations.map((l) => (
            <option key={l.uuid} value={l.uuid}>
              {l.name}
            </option>
          ))}
        </select>
        <input
          className={styles.dateInput}
          type="date"
          value={from ?? ''}
          onChange={(e) => setParam('from', e.target.value || null)}
        />
        <span className={styles.filterDash}>–</span>
        <input
          className={styles.dateInput}
          type="date"
          value={to ?? ''}
          onChange={(e) => setParam('to', e.target.value || null)}
        />
        {/* the other player's handle (067). Off in screenshot mode: a
            typed handle in the bar would undo what anonymize hides */}
        <input
          className={styles.peerInput}
          type="search"
          aria-label="trading partner's handle"
          placeholder={anonymize ? 'handle — off while anonymized' : 'handle…'}
          title="trades with a player whose handle contains this"
          value={anonymize ? '' : (peer ?? '')}
          disabled={anonymize}
          onChange={(e) => setParam('peer', e.target.value || null)}
        />
        <span className={styles.resPicker}>
          <Autocomplete
            placeholder="+ material or item…"
            query={resQuery}
            onQuery={setResQuery}
            hits={resHits}
            keyOf={(s) => s.uuid}
            onPick={(s) => {
              setParam('res', [...subjects, s.uuid].join(','));
              setResQuery('');
            }}
            renderHit={(s) => s.name}
          />
        </span>
        {anyFilter && (
          <button
            className={styles.clearBtn}
            onClick={() => setSearchParams({}, { replace: true })}
          >
            clear ✕
          </button>
        )}
      </div>
      {/* picked goods tokens on their own row, aligned with the inputs */}
      {subjects.length > 0 && (
      <div className={styles.chipRow}>
        {subjects.map((uuid) => (
          <button
            key={uuid}
            className={styles.resChip}
            title="remove from filter"
            onClick={() =>
              setParam('res', subjects.filter((s) => s !== uuid).join(',') || null)
            }
          >
            {subjectName(uuid)} ✕
          </button>
        ))}
      </div>
      )}
      </div>

    <section className={styles.panel}>
      <div className={styles.head}>
        <h3 className={styles.title}>Trade log</h3>
        <PendingActions variant="line" />
        <button
          className={anonymize ? styles.anonBtnOn : styles.anonBtn}
          title="hide trading partners' handles — screenshot-safe"
          aria-pressed={anonymize}
          onClick={() => {
            // a handle in the filter would show who is behind "Trader N"
            if (!anonymize && peer !== null) setParam('peer', null);
            setAnonymize((v) => !v);
          }}
        >
          🕶 anonymize
        </button>
        <span
          className={
            balances.total > 0
              ? styles.balancePlus
              : balances.total < 0
                ? styles.balanceMinus
                : styles.balanceZero
          }
          title="all trades tracked via Bosun: sells earn, buys spend; donations are not counted here"
        >
          {signed(balances.total)} aUEC
        </span>
      </div>
      {donated.count > 0 && (
        <p className={styles.donatedLine}>
          <span className={styles.donateTag}>donated</span>
          {donated.money > 0 && <span>{formatAuec(donated.money)} aUEC</span>}
          {donated.goods.map((g) => (
            <span key={g.key}>
              {subjectName(g.key)} {g.unit === 'scu' ? `${formatQty(g.quantity)} SCU` : `×${formatQty(g.quantity)}`}
            </span>
          ))}
        </p>
      )}
      {deleteError && <p className={styles.deleteErrorLine}>{deleteError}</p>}
      {isPending && <p className={styles.hint}>loading trades…</p>}
      {!isPending && trades.length === 0 && (
        <p className={styles.hint}>No trades recorded yet.</p>
      )}
      {!isPending && trades.length > 0 && filtered.length === 0 && (
        <p className={styles.hint}>nothing matches the filter</p>
      )}
      {filtered.map((t, i) => {
        const patch = tradePatch(t.recorded_build);
        const boundary =
          multiPatch && (i === 0 || patch !== tradePatch(filtered[i - 1].recorded_build));
        return (
        <Fragment key={t.id}>
        {boundary && (
          <div className={styles.patchSep}>
            <span className={styles.patchName}>{patch}</span>
            <span
              className={
                (patchTotals.get(patch) ?? 0) >= 0 ? styles.balancePlus : styles.balanceMinus
              }
            >
              {signed(patchTotals.get(patch) ?? 0)} aUEC
            </span>
          </div>
        )}
        <div className={styles.trade}>
          <div className={styles.tradeHead}>
            <span className={styles.date} title={new Date(t.traded_at).toLocaleString()}>
              {new Date(t.traded_at).toLocaleDateString()}
            </span>
            <span
              className={
                t.direction === 'sell' ? styles.sellTag : t.direction === 'donate' ? styles.donateTag : styles.buyTag
              }
            >
              {t.direction === 'sell' ? 'sold' : t.direction === 'donate' ? 'donated' : 'bought'}
            </span>
            <span className={styles.facility}>
              {FACILITY_LABEL[t.facility]}
              {t.peer_handle && <span className={styles.peer}>{peerShown(t.peer_handle)}</span>}
              {/* 058: the in-game name, when it says more than the handle */}
              {t.peer_ign && t.peer_ign !== t.peer_handle && (!anonymize || !t.peer_handle) && (
                <span className={styles.peer} title="in-game name">
                  {anonymize ? 'Trader ?' : `IGN ${t.peer_ign}`}
                </span>
              )}
            </span>
            {t.location_uuid && (
              <span className={styles.place}>
                {locationsByUuid.get(t.location_uuid)?.name ?? '(unknown)'}
              </span>
            )}
            {t.transit_id !== null && <span className={styles.place}>from transit</span>}
            {/* a gift of goods has no figure to show */}
            {(t.direction !== 'donate' || total(t) > 0) && (
              <span className={styles.total}>{formatAuec(total(t))} aUEC</span>
            )}
            {deleteFor === t.id ? (
              <span className={styles.deleteConfirm}>
                <span className={styles.deleteWarn}>Remove the record?</span>
                <button
                  className={styles.deleteBtn}
                  disabled={del.isPending}
                  title="ledger row only — stock stays as it is"
                  onClick={() => runDelete(t, false)}
                >
                  Record only
                </button>
                <button
                  className={styles.deleteBtn}
                  disabled={del.isPending}
                  title="also undo the stock effects — refuses if the stock has since moved; stock returns by quantity, so a holding's boxes go stale until the next scan"
                  onClick={() => runDelete(t, true)}
                >
                  + roll back stock
                </button>
                <button className={styles.cancel} onClick={() => setDeleteFor(null)}>
                  ✕
                </button>
              </span>
            ) : (
              <button
                className={styles.deleteTrigger}
                title="Remove this record (stock untouched)"
                onClick={() => setDeleteFor(t.id)}
              >
                Delete…
              </button>
            )}
          </div>
          <div className={styles.lines}>
            {t.lines.map((l) =>
              isBundleLine(l) ? (
                // 047: the lot's money on its own chip — the goods it
                // covers carry no price of their own
                <span
                  key={l.id}
                  className={styles.bundleChip}
                  title={
                    t.direction === 'donate'
                      ? 'the money given'
                      : "one price for the lot — the lines marked 'in bundle' settled together at this figure"
                  }
                >
                  {t.direction === 'donate'
                    ? 'money'
                    : l.set_name
                      ? `${Number(l.quantity) > 1 ? `${Number(l.quantity)} × ` : ''}${l.set_name} (set)`
                      : 'bundle'}
                  <span className={styles.amount}>{formatAuec(Number(l.amount))}</span>
                </span>
              ) : (
                <span key={l.id} className={styles.lineChip}>
                  {lineName(l)}
                  {l.quality !== null && <span className={styles.q}>q{l.quality}</span>}
                  <span className={styles.qty}>
                    {l.unit === 'scu' ? `${Number(l.quantity)} SCU` : `×${Number(l.quantity)}`}
                  </span>
                  {l.boxes.length > 0 && (
                    <span className={styles.lineBoxes}>
                      <BoxesStrip boxes={l.boxes} />
                    </span>
                  )}
                  {t.direction === 'donate' ? null : l.unit_price === null || l.amount === null ? (
                    <span className={styles.inBundle}>in bundle</span>
                  ) : (
                    <>
                      <span className={styles.unitPrice}>@{formatAuec(Number(l.unit_price))}</span>
                      <span className={styles.amount}>{formatAuec(Number(l.amount))}</span>
                    </>
                  )}
                </span>
              ),
            )}
          </div>
        </div>
        </Fragment>
        );
      })}
    </section>
    </>
  );
}
