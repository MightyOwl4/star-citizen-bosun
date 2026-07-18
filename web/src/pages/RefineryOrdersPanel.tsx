import { useState } from 'react';
import { Autocomplete } from '@/components/Autocomplete/Autocomplete';
import { ElementTile } from '@/components/ElementTile/ElementTile';
import { useDiscardOrder, useTransferOrder, type RefineryOrder } from '@/lib/api/refinery';
import { displayMaterialName, elementCodeFor } from '@/lib/elementCodes';
import { fuzzyFilter } from '@/lib/fuzzy';
import { resolveScanSignature } from '@/lib/scanSignatures';
import type { LocationRow, MaterialRow } from '@/types/crafting';
import styles from './RefineryOrdersPanel.module.scss';

function etaLabel(eta: string | null): string {
  if (!eta) return '—';
  const ms = new Date(eta).getTime() - Date.now();
  if (ms <= 0) return 'ready';
  const totalMinutes = Math.round(ms / 60_000);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `~${h}h ${m}m` : `~${m}m`;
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
  const transfer = useTransferOrder();
  const discard = useDiscardOrder();
  const [transferFor, setTransferFor] = useState<number | null>(null);
  const [discardFor, setDiscardFor] = useState<number | null>(null);
  const [destQuery, setDestQuery] = useState('');
  const [destUuid, setDestUuid] = useState<string | null>(null);

  if (orders.length === 0) return null;

  const destHits = destUuid
    ? []
    : fuzzyFilter(destQuery, storageLocations, (l) => l.name, 8);

  return (
    <section className={styles.panel}>
      <h3 className={styles.title}>Refinery orders</h3>
      {orders.map((o) => {
        const station = locationsByUuid.get(o.location_uuid)?.name ?? '(unknown station)';
        const ready = o.eta !== null && new Date(o.eta).getTime() <= Date.now();
        return (
          <div key={o.id} className={styles.order}>
            <div className={styles.orderHead}>
              <span className={styles.station}>{station}</span>
              <span className={styles.orderNo}>order {o.order_number}</span>
              <span className={ready ? styles.etaReady : styles.eta}>
                {etaLabel(o.eta)}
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
                  {destUuid ? (
                    <button className={styles.destPicked} onClick={() => setDestUuid(null)}>
                      {locationsByUuid.get(destUuid)?.name} ✕
                    </button>
                  ) : (
                    <Autocomplete
                      placeholder="Transfer to…"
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
                    disabled={destUuid === null || transfer.isPending}
                    onClick={() => {
                      if (destUuid === null) return;
                      transfer.mutate({
                        order: o,
                        destinationUuid: destUuid,
                        recordedBuild,
                      });
                      setTransferFor(null);
                      setDestUuid(null);
                      setDestQuery('');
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
                const code = material ? elementCodeFor(material.name) : null;
                return (
                  <span key={`${y.material_uuid}-${y.quality}`} className={styles.yieldChip}>
                    {code && material && (
                      <ElementTile
                        code={code}
                        signature={resolveScanSignature(material)}
                        size="2.2em"
                        fontSize="0.7rem"
                      />
                    )}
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
