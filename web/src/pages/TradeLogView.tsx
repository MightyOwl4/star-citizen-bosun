/**
 * Trade log (feature 008): the ledger — every deal with its facility,
 * peer, goods, and totals. Deleting removes only the record; stock is
 * never rolled back (the escape hatch for mis-entries).
 */
import { useMemo, useState } from 'react';
import { formatAuec } from '@/lib/auec';
import { useDeleteTrade, useTrades, type Trade } from '@/lib/api/trade';
import { tradeBalances } from '@/lib/trade';
import { displayMaterialName } from '@/lib/elementCodes';
import type { ItemRow, LocationRow, MaterialRow } from '@/types/crafting';
import type { TradeLineRow } from '@/types/trade';
import styles from './TradeLogView.module.scss';

const FACILITY_LABEL = { commodity: 'commodity kiosk', uex: 'UEX', discord: 'Discord' } as const;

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
  const del = useDeleteTrade();
  const [deleteFor, setDeleteFor] = useState<number | null>(null);

  const lineName = (l: TradeLineRow): string =>
    l.material_uuid
      ? displayMaterialName(materialsByUuid.get(l.material_uuid)?.name ?? '(unknown)')
      : (itemsByUuid.get(l.item_uuid ?? '')?.name ?? '(unknown)');

  const total = (t: Trade) => t.lines.reduce((acc, l) => acc + Number(l.amount), 0);
  const balances = useMemo(() => tradeBalances(trades), [trades]);
  const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${formatAuec(Math.abs(n))}`;

  return (
    <section className={styles.panel}>
      <div className={styles.head}>
        <h3 className={styles.title}>Trade log</h3>
        <span
          className={
            balances.total > 0
              ? styles.balancePlus
              : balances.total < 0
                ? styles.balanceMinus
                : styles.balanceZero
          }
          title="all trades tracked via Bosun: sells earn, buys spend"
        >
          {signed(balances.total)} aUEC
        </span>
      </div>
      {balances.perBuild.length > 1 && (
        <div className={styles.perBuild}>
          {balances.perBuild.map((b) => (
            <span key={b.build} className={styles.buildChip}>
              <span className={styles.buildName}>{b.build}</span>
              <span className={b.balance >= 0 ? styles.balancePlus : styles.balanceMinus}>
                {signed(b.balance)}
              </span>
            </span>
          ))}
        </div>
      )}
      {isPending && <p className={styles.hint}>loading trades…</p>}
      {!isPending && trades.length === 0 && (
        <p className={styles.hint}>No trades recorded yet.</p>
      )}
      {trades.map((t) => (
        <div key={t.id} className={styles.trade}>
          <div className={styles.tradeHead}>
            <span className={styles.date} title={new Date(t.traded_at).toLocaleString()}>
              {new Date(t.traded_at).toLocaleDateString()}
            </span>
            <span className={t.direction === 'sell' ? styles.sellTag : styles.buyTag}>
              {t.direction === 'sell' ? 'sold' : 'bought'}
            </span>
            <span className={styles.facility}>
              {FACILITY_LABEL[t.facility]}
              {t.peer_handle && <span className={styles.peer}>{t.peer_handle}</span>}
            </span>
            {t.location_uuid && (
              <span className={styles.place}>
                {locationsByUuid.get(t.location_uuid)?.name ?? '(unknown)'}
              </span>
            )}
            {t.transit_id !== null && <span className={styles.place}>from transit</span>}
            <span className={styles.total}>{formatAuec(total(t))} aUEC</span>
            {deleteFor === t.id ? (
              <span className={styles.deleteConfirm}>
                <span className={styles.deleteWarn}>
                  Remove the record? Stock is not rolled back.
                </span>
                <button
                  className={styles.deleteBtn}
                  disabled={del.isPending}
                  onClick={() => {
                    del.mutate(t.id);
                    setDeleteFor(null);
                  }}
                >
                  Delete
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
            {t.lines.map((l) => (
              <span key={l.id} className={styles.lineChip}>
                {lineName(l)}
                {l.quality !== null && <span className={styles.q}>q{l.quality}</span>}
                <span className={styles.qty}>
                  {l.unit === 'scu' ? `${Number(l.quantity)} SCU` : `×${Number(l.quantity)}`}
                </span>
                <span className={styles.unitPrice}>@{formatAuec(Number(l.unit_price))}</span>
                <span className={styles.amount}>{formatAuec(Number(l.amount))}</span>
              </span>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
