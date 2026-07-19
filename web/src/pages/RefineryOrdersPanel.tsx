import { useEffect, useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import {
  useDiscardOrder,
  useTransferOrder,
  useTransferOrderToTransit,
  type RefineryOrder,
} from '@/lib/api/refinery';
import { displayMaterialName } from '@/lib/elementCodes';
import { fuzzyFilter, WORD_START_SCORE } from '@/lib/fuzzy';
import type { LocationRow, MaterialRow } from '@/types/crafting';
import styles from './RefineryOrdersPanel.module.scss';

function etaLabel(eta: string | null, now: number): string {
  if (!eta) return '—';
  const ms = new Date(eta).getTime() - now;
  if (ms <= 0) return 'ready';
  const totalMinutes = Math.round(ms / 60_000);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `~${h}h ${m}m` : `~${m}m`;
}

/** "captured 3h 20m ago" — how fresh the pushed report is. */
function capturedLabel(capturedAt: string, now: number): string {
  const min = Math.max(0, Math.round((now - new Date(capturedAt).getTime()) / 60_000));
  if (min < 1) return 'captured just now';
  if (min < 60) return `captured ${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `captured ${h}h ${min % 60}m ago`;
  return `captured ${Math.floor(h / 24)}d ${h % 24}h ago`;
}

/**
 * Captured refinery work orders (feature 005) — separate state tied to
 * the refinery's location until the user explicitly transfers yields
 * into a chosen storage location.
 */
export function RefineryOrdersPanel({
  orders,
  locationsByUuid,
  storageLocations,
  materialsByUuid,
  recordedBuild,
}: {
  orders: RefineryOrder[];
  locationsByUuid: Map<string, LocationRow>;
  storageLocations: LocationRow[];
  materialsByUuid: Map<string, MaterialRow>;
  recordedBuild: string;
}) {
  // live clock: countdowns tick and "ready" flips without a reload
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const transfer = useTransferOrder();
  const toTransit = useTransferOrderToTransit();
  const discard = useDiscardOrder();
  const [transferFor, setTransferFor] = useState<number | null>(null);
  const [discardFor, setDiscardFor] = useState<number | null>(null);
  const [destQuery, setDestQuery] = useState('');
  const [destUuid, setDestUuid] = useState<string | null>(null);
  // destination kind: straight into holdings at a storage location, or
  // into a new transit (feature 007) — then means + carrier apply
  const [mode, setMode] = useState<'storage' | 'transit'>('storage');
  const [means, setMeans] = useState<'personal' | 'ship'>('ship');
  const [carrier, setCarrier] = useState('');

  if (orders.length === 0) return null;

  const destHits = destUuid
    ? []
    : fuzzyFilter(destQuery, storageLocations, (l) => l.name, 8, WORD_START_SCORE);

  return (
    <section className={styles.panel}>
      <h3 className={styles.title}>Refinery orders</h3>
      {orders.map((o) => {
        const station = locationsByUuid.get(o.location_uuid)?.name ?? '(unknown station)';
        const ready = o.eta !== null && new Date(o.eta).getTime() <= now;
        return (
          <div key={o.id} className={styles.order}>
            <div className={styles.orderHead}>
              <span className={styles.station}>{station}</span>
              <span className={styles.orderNo}>order {o.order_number}</span>
              <span className={ready ? styles.etaReady : styles.eta}>
                {etaLabel(o.eta, now)}
              </span>
              <span className={styles.captured} title={new Date(o.captured_at).toLocaleString()}>
                {capturedLabel(o.captured_at, now)}
              </span>
              {discardFor === o.id ? (
                <span className={styles.discardConfirm}>
                  <span className={styles.discardWarn}>
                    Delete this captured order? Holdings are untouched.
                  </span>
                  <button
                    className={styles.discardBtn}
                    disabled={discard.isPending}
                    onClick={() => {
                      discard.mutate(o.id);
                      setDiscardFor(null);
                    }}
                  >
                    Discard
                  </button>
                  <button className={styles.cancel} onClick={() => setDiscardFor(null)}>
                    ✕
                  </button>
                </span>
              ) : transferFor === o.id ? (
                <span className={styles.destPicker}>
                  <span className={styles.modeSeg}>
                    {(['storage', 'transit'] as const).map((m) => (
                      <button
                        key={m}
                        className={mode === m ? styles.segActive : styles.seg}
                        onClick={() => setMode(m)}
                      >
                        {m === 'storage' ? 'to storage' : 'to transit'}
                      </button>
                    ))}
                  </span>
                  {mode === 'transit' && (
                    <>
                      <span className={styles.modeSeg}>
                        {(['personal', 'ship'] as const).map((m) => (
                          <button
                            key={m}
                            className={means === m ? styles.segActive : styles.seg}
                            onClick={() => setMeans(m)}
                          >
                            {m}
                          </button>
                        ))}
                      </span>
                      <input
                        className={styles.carrierInput}
                        placeholder={means === 'ship' ? 'which ship?' : 'carrier…'}
                        value={carrier}
                        onChange={(e) => setCarrier(e.target.value)}
                      />
                    </>
                  )}
                  {destUuid ? (
                    <button
                      className={styles.destPicked}
                      onClick={() => {
                        setDestUuid(null);
                        setDestQuery('');
                      }}
                    >
                      {locationsByUuid.get(destUuid)?.name} ✕
                    </button>
                  ) : (
                    <Autocomplete
                      placeholder={mode === 'storage' ? 'Transfer to…' : 'Bound for…'}
                      query={destQuery}
                      onQuery={setDestQuery}
                      hits={destHits}
                      keyOf={(l) => l.uuid}
                      onPick={(l) => setDestUuid(l.uuid)}
                      renderHit={(l) => l.name}
                    />
                  )}
                  <button
                    className={styles.confirm}
                    disabled={destUuid === null || transfer.isPending || toTransit.isPending}
                    onClick={() => {
                      if (destUuid === null) return;
                      if (mode === 'storage') {
                        transfer.mutate({
                          order: o,
                          destinationUuid: destUuid,
                          recordedBuild,
                        });
                      } else {
                        toTransit.mutate({
                          order: o,
                          means,
                          carrier: carrier.trim(),
                          destinationUuid: destUuid,
                          recordedBuild,
                        });
                      }
                      setTransferFor(null);
                      setDestUuid(null);
                      setDestQuery('');
                      setCarrier('');
                    }}
                  >
                    Confirm
                  </button>
                  <button className={styles.cancel} onClick={() => setTransferFor(null)}>
                    ✕
                  </button>
                </span>
              ) : (
                <>
                  <button
                    className={styles.transferBtn}
                    onClick={() => {
                      setTransferFor(o.id);
                      setDiscardFor(null);
                      // station itself is the natural default destination
                      setDestUuid(
                        storageLocations.some((l) => l.uuid === o.location_uuid)
                          ? o.location_uuid
                          : null,
                      );
                    }}
                  >
                    Transfer…
                  </button>
                  <button
                    className={styles.discardTrigger}
                    title="Delete this captured order (holdings untouched)"
                    onClick={() => {
                      setDiscardFor(o.id);
                      setTransferFor(null);
                    }}
                  >
                    Discard…
                  </button>
                </>
              )}
            </div>
            <div className={styles.yields}>
              {o.yields.map((y) => {
                const material = materialsByUuid.get(y.material_uuid);
                return (
                  <span key={`${y.material_uuid}-${y.quality}`} className={styles.yieldChip}>
                    {material ? displayMaterialName(material.name) : '(unknown)'}
                    <span className={styles.q}>q{y.quality}</span>
                    <span className={styles.qty}>{(y.yield_cscu / 100).toFixed(2)} SCU</span>
                  </span>
                );
              })}
              {o.yields.length === 0 && (
                <span className={styles.empty}>no readable yield rows — recapture</span>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
